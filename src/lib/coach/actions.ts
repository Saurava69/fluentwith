// Coach action protocol — parsing + dispatching the model's tool calls.
//
// The model emits a single ```action JSON block at the end of its
// reply when it wants to take an action. We parse, validate against
// a discriminated Zod schema, and dispatch to the right handler.
//
// SAP AI Core does not expose Claude's native function-calling, so
// we implement structured-output via prompt + extraction + Zod, the
// same pattern proven in src/lib/analyze/runAnalyze.ts.

import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { addSavedItem } from "@/lib/db/queries/savedItems";
import { listSavedItems, listDueForReview, listSavedHeadwordsForClip } from "@/lib/db/queries/savedItems";
import { listSessions } from "@/lib/db/queries/sessions";
import { listActiveMistakes } from "@/lib/db/queries/mistakes";
import { listQueuedExercisesWithFallback } from "@/lib/db/queries/exercises";
import { insertExercise } from "@/lib/db/queries/exercises";
import { getProfileSnapshot } from "@/lib/db/queries/profile";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";
import { callAI } from "@/lib/aicore/provider";
import { pickCoachChatModel } from "@/lib/aicore/modelSelect";
import { tryExtractTaggedJson } from "@/lib/utils/jsonExtract";
import { lookupWord } from "@/lib/vocab/dictionary";
import { generateExerciseFor } from "@/lib/personalization/generateExercise";
import { RULE_KEY_INDEX } from "@/lib/personalization/ruleKeys";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

// ─── Action schemas ─────────────────────────────────────────────────────────
//
// One discriminated union over `action`. Param shapes are tight - if
// the model hallucinates a bad value (e.g. count=999), Zod rejects it
// and the action is silently dropped. Cheaper than a repair pass.

const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);
const ExerciseTypeSchema = z.enum([
  "fill_blank",
  "rewrite",
  "minimal_pair",
  "scenario_prompt",
  "shadowing",
  "vocab_swap",
]);

// Re-export for the LangChain tool definitions in
// src/lib/coach/langchainTools.ts — same shape, no parallel
// definition.
export { DifficultySchema, ExerciseTypeSchema };

/** Mistake categories — must match the mistake_category Postgres enum
 *  in src/lib/db/schema/enums.ts. The coach occasionally tries to
 *  pass practice-mode names ("interview", "casual") here, which would
 *  blow up at insert time with `invalid input value for enum`. We
 *  reject those upstream via this Zod check. If the model passes an
 *  invalid value, the schema fails parse and the schedule_drill
 *  handler treats `category` as undefined — falls back to picking
 *  from the user's top active rule. */
export const MistakeCategorySchema = z.enum([
  "grammar",
  "tense",
  "preposition",
  "article",
  "subject_verb",
  "word_choice",
  "collocation",
  "awkward_phrasing",
  "filler",
  "hedge",
  "pronunciation",
  "register",
  "fluency",
]);
export type MistakeCategory = z.infer<typeof MistakeCategorySchema>;

export const CoachActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_quiz"),
    params: z.object({
      topic: z.string().trim().min(1).max(80),
      count: z.number().int().min(3).max(5),
      difficulty: DifficultySchema.optional(),
    }),
  }),
  z.object({
    action: z.literal("save_flashcard"),
    params: z.object({
      word: z.string().trim().min(1).max(60),
      definition: z.string().trim().min(1).max(400),
      example: z.string().trim().max(300).optional(),
    }),
  }),
  z.object({
    action: z.literal("save_flashcards"),
    params: z.object({
      // Up to 10 cards per call. The handler dedupes against the
      // user's existing coach-saved words and reports skipped entries
      // back so the model can mention them in its next reply.
      cards: z.array(
        z.object({
          word: z.string().trim().min(1).max(60),
          definition: z.string().trim().min(1).max(400),
          example: z.string().trim().max(300).optional(),
        }),
      ).min(1).max(10),
    }),
  }),
  z.object({
    action: z.literal("schedule_drill"),
    params: z.object({
      type: ExerciseTypeSchema,
      ruleKey: z.string().trim().max(80).optional(),
      // Strict enum match — the model sometimes hallucinates practice
      // mode names ("interview") into the category slot; that would
      // break the insert because target_category is the
      // mistake_category Postgres enum. Anything not in the enum is
      // rejected at parse time and the handler falls back to the
      // user's top active rule.
      category: MistakeCategorySchema.optional(),
    }),
  }),
  z.object({
    action: z.literal("set_goal"),
    params: z.object({
      goal: z.string().trim().min(1).max(240),
    }),
  }),
  z.object({
    action: z.literal("summarize_progress"),
    params: z.object({
      range: z.enum(["this_week", "this_month", "all"]),
    }),
  }),
  z.object({
    action: z.literal("get_data"),
    params: z.object({
      what: z.enum(["mistakes", "saved_items", "sessions", "exercises"]),
      limit: z.number().int().min(1).max(20).optional(),
    }),
  }),
]);

export type CoachAction = z.infer<typeof CoachActionSchema>;

// ─── Parse ──────────────────────────────────────────────────────────────────

interface ParseResult {
  action: CoachAction | null;
  /** When non-null, caller can log this. Doesn't surface to user. */
  reason: "ok" | "no-block" | "invalid-shape" | "schema-error";
  preview: string;
}

/** Extract a coach action from the model's reply. Looks for a fenced
 *  ```action block; if absent, returns no-block (the reply is a plain
 *  chat turn, no action). */
export function parseAction(rawReply: string): ParseResult {
  const extracted = tryExtractTaggedJson(rawReply, "action");
  const preview = extracted.preview;
  if (extracted.reason === "no-object") {
    return { action: null, reason: "no-block", preview };
  }
  if (extracted.reason !== "ok" || extracted.object === null) {
    return { action: null, reason: "invalid-shape", preview };
  }
  const parsed = CoachActionSchema.safeParse(extracted.object);
  if (!parsed.success) {
    return { action: null, reason: "schema-error", preview };
  }
  return { action: parsed.data, reason: "ok", preview };
}

/** Strip the ```action fenced block from a reply so the user never
 *  sees the raw JSON. The action card UI handles the visual surface
 *  separately. */
export function stripActionFence(rawReply: string): string {
  return rawReply
    .replace(/```action\s*[\s\S]*?```\s*$/i, "")
    .replace(/```action\s*[\s\S]*?```/i, "")
    .trimEnd();
}

// ─── Action results ─────────────────────────────────────────────────────────

export interface ActionResult {
  /** Mirrors the input action plus a `result` payload. Persisted on
   *  the message row so a page reload re-renders the same card. */
  toolCall: CoachToolCall;
  /** Optional extra system-message text to inject as the next user
   *  turn. Used by `get_data` to surface fetched data to the model
   *  for the next reply. */
  followUpSystemMessage?: string;
}

// ─── Per-action handlers ────────────────────────────────────────────────────

/**
 * Generate a multi-choice quiz on a topic. No DB writes - the quiz is
 * served back to the client and rendered in a QuizCard. The user's
 * answers post back as a regular user turn so the coach reacts.
 *
 * Multi-choice ONLY works for topics with objectively-correct answers
 * (vocabulary, grammar rules, prepositions, idioms, collocations).
 * Open-ended topics (interview answers, "describe yourself", essay
 * prompts) cannot be expressed as multi-choice. We refuse those at
 * the prompt level — the model is told to return a structured "topic
 * not suitable" object that the action handler converts into a
 * helpful redirect.
 */
async function handleCreateQuiz(
  params: Extract<CoachAction, { action: "create_quiz" }>["params"],
): Promise<ActionResult> {
  const { topic, count, difficulty = "intermediate" } = params;

  // Worked example of a CONCRETE quiz item — the previous version
  // showed `["A","B","C","D"]` and the model copied it verbatim,
  // producing quizzes with literal "A"/"B"/"C"/"D" options. The
  // example below demonstrates real answer-text shape so the model
  // can pattern-match correctly.
  const QUIZ_SYSTEM = `You generate short English-learning quizzes for non-native speakers.

You may ONLY generate quizzes for topics with OBJECTIVELY-CORRECT answers — vocabulary, grammar, prepositions, idioms, collocations, false friends, register. You CANNOT generate a multi-choice quiz on open-ended topics like:
- interview questions ("what is your greatest strength?")
- self-introduction prompts
- essay topics
- creative writing
- "tell me about a time when…" behavioral questions
…because those have no single correct multi-choice answer.

If the user's topic is open-ended, return EXACTLY this JSON instead and nothing else:
{"unsuitable": true, "reason": "<one short sentence explaining why this topic needs speaking practice instead, and suggesting /app/practice/interview or similar>"}

Otherwise, return ONLY a JSON object with this exact shape (note: each option is the ACTUAL answer text, never just A/B/C/D):

{
  "questions": [
    {
      "prompt": "Choose the correct preposition: She's good ___ explaining complex topics.",
      "options": ["at", "in", "for", "with"],
      "correctIndex": 0,
      "explanation": "We say 'good at + activity' — at marks the skill domain."
    },
    {
      "prompt": "Which word means 'lasting only a short time'?",
      "options": ["fleeting", "tangible", "perennial", "verbose"],
      "correctIndex": 0,
      "explanation": "Fleeting means brief or transient. The others describe permanence, physicality, or wordiness."
    }
  ]
}

Rules:
- ${count} questions, 4 options each, exactly one correct.
- Each option must be the actual answer text (a word, phrase, or sentence). NEVER just letters.
- Calibrate prompts and vocabulary to the ${difficulty} level.
- Topic: "${topic}"
- Prompts: one sentence each.
- Explanations: one sentence, learner-friendly, says WHY the right answer is right.`;

  const QuizSchema = z.object({
    questions: z.array(z.object({
      prompt: z.string().min(1).max(240),
      options: z.array(z.string().min(1).max(120)).length(4),
      correctIndex: z.number().int().min(0).max(3),
      explanation: z.string().min(1).max(240),
    })).min(3).max(5),
  });

  // Schema for the "topic not suitable for multi-choice" sentinel.
  const UnsuitableSchema = z.object({
    unsuitable: z.literal(true),
    reason: z.string().min(1).max(400),
  });

  const model = await pickCoachChatModel();
  let raw = "";
  try {
    raw = await callAI(
      [{ role: "user", content: `Generate the quiz now.` }],
      QUIZ_SYSTEM,
      { maxTokens: 600, model },
    );
  } catch {
    return failure("create_quiz", params, "LLM call failed.");
  }

  const { tryExtractJson } = await import("@/lib/utils/jsonExtract");
  const parsed = tryExtractJson(raw);
  if (parsed.reason !== "ok") {
    return failure("create_quiz", params, "Couldn't parse quiz JSON.");
  }

  // First branch: model determined the topic isn't suitable for
  // multi-choice. Surface this as a soft "redirect" result the
  // QuizCard can render as a helpful card with the right CTA, NOT
  // as a malformed quiz.
  const unsuitable = UnsuitableSchema.safeParse(parsed.object);
  if (unsuitable.success) {
    return {
      toolCall: {
        action: "create_quiz",
        params,
        result: {
          unsuitable: true,
          reason: unsuitable.data.reason,
        },
      },
    };
  }

  const valid = QuizSchema.safeParse(parsed.object);
  if (!valid.success) {
    return failure("create_quiz", params, "Quiz shape didn't match schema.");
  }

  // Belt-and-suspenders defense: even if the model returned the
  // right shape, refuse a quiz where every option is a single
  // character (the bug we just saw). The model occasionally
  // hallucinates options like "A", "B", "C", "D" or "True", "False",
  // "Maybe", "?" which slip past the Zod min(1) check. If >50% of
  // options across all questions look like placeholder labels,
  // treat the whole quiz as unusable.
  const allOptions = valid.data.questions.flatMap((q) => q.options);
  const placeholderCount = allOptions.filter((o) => /^[A-D]$|^[a-d]$|^Option [1-4]$|^[1-4]$/.test(o.trim())).length;
  if (placeholderCount > allOptions.length / 2) {
    return {
      toolCall: {
        action: "create_quiz",
        params,
        result: {
          unsuitable: true,
          reason: `"${topic}" doesn't really work as a multiple-choice quiz — there isn't a single correct answer. Try interview practice mode instead at /app/practice/interview, where you can answer in your own words and get feedback.`,
        },
      },
    };
  }

  return {
    toolCall: {
      action: "create_quiz",
      params,
      result: { quiz: valid.data, generatedAt: new Date().toISOString() },
    },
  };
}

/**
 * Save a word as a flashcard. Reuses the extension save path (same
 * sentinel clipId pattern) so saved-list filtering can group coach
 * saves into their own bucket later.
 */
async function handleSaveFlashcard(
  userId: string,
  params: Extract<CoachAction, { action: "save_flashcard" }>["params"],
): Promise<ActionResult> {
  const { word, definition, example } = params;

  // Try the Free Dictionary first for a richer definition snapshot.
  // If it misses, fall back to the model-provided definition. Mirrors
  // the extension's path.
  let partOfSpeech: string | undefined;
  let ipa: string | undefined;
  let finalDefinition = definition;
  const examples = example ? [example] : [];
  try {
    const dict = await lookupWord(word);
    if (dict) {
      partOfSpeech = dict.partOfSpeech;
      ipa = dict.ipa;
      // Prefer the dictionary definition when present (better than
      // whatever the chat model invented).
      if (dict.definition) finalDefinition = dict.definition;
      if (dict.examples && dict.examples.length > 0) {
        examples.push(...dict.examples.slice(0, 2 - examples.length));
      }
    }
  } catch {
    // Dictionary miss is fine; we have the model's definition.
  }

  try {
    const row = await addSavedItem(userId, {
      kind: "word",
      headword: word.toLowerCase(),
      surface: word.slice(0, 120),
      // Sentinel clipId distinguishes coach-sourced saves from
      // video-mode and extension saves. Same convention as the
      // extension uses "ext:<sha1>".
      clipId: `coach:${userId}`,
      videoExternalId: "coach",
      cueIndex: 0,
      cueText: example || word,
      cueStartMs: 0,
      cueEndMs: 0,
      definitionSnapshot: {
        kind: "word",
        headword: word.toLowerCase(),
        definition: finalDefinition.slice(0, 800),
        examples: examples.slice(0, 5).map((e) => e.slice(0, 300)),
        ...(partOfSpeech ? { partOfSpeech: partOfSpeech.slice(0, 40) } : {}),
        ...(ipa ? { ipa: ipa.slice(0, 80) } : {}),
      },
    });
    return {
      toolCall: {
        action: "save_flashcard",
        params,
        result: {
          savedItemId: row.id,
          word,
          definition: finalDefinition,
          example: examples[0],
          partOfSpeech,
          ipa,
        },
      },
    };
  } catch (err) {
    console.error("[coach] save_flashcard failed:", err);
    return failure("save_flashcard", params, "Couldn't save the flashcard.");
  }
}

/**
 * Bulk save (up to 10) flashcards in one call. Solves the
 * "create 5 more" UX where the singular action could only fire once
 * per assistant turn — leaving 4 cards on the floor.
 *
 * Per-card pipeline mirrors handleSaveFlashcard:
 *   - dedupe against the user's existing coach-saved words (case-
 *     insensitive headword match) so the model can't double-save
 *     "frantic" twice in the same conversation.
 *   - dictionary lookup for richer definition / IPA / part-of-speech.
 *   - addSavedItem (idempotent — UPSERT on the unique index).
 *
 * The result payload reports back which cards saved and which were
 * skipped (already saved). The card UI lists them inline so the user
 * sees the dedupe.
 */
async function handleSaveFlashcards(
  userId: string,
  params: Extract<CoachAction, { action: "save_flashcards" }>["params"],
): Promise<ActionResult> {
  // Pre-fetch the headwords already saved via the coach pipeline so we
  // can short-circuit duplicates without a wasted dictionary call. We
  // use the headword-only projection because the dedupe path doesn't
  // need cue text, definition snapshots, or SRS state — the full-row
  // listSavedForClip would ship multi-KB JSONB blobs we'd just discard.
  let existingHeadwords = new Set<string>();
  try {
    const headwords = await listSavedHeadwordsForClip(userId, `coach:${userId}`);
    existingHeadwords = new Set(headwords.map((h) => h.toLowerCase()));
  } catch {
    // Defense in depth: if this read fails the addSavedItem upsert
    // still won't create a duplicate row, we just won't be able to
    // tell the user we skipped it. Acceptable.
  }

  type Saved = {
    word: string;
    definition: string;
    example?: string;
    partOfSpeech?: string;
    ipa?: string;
  };
  const saved: Saved[] = [];
  const skipped: { word: string; reason: "already-saved" | "error" }[] = [];

  // Dedupe within the request itself, too — the model occasionally
  // emits the same word twice ("frantic" + "frantic" with a longer
  // definition). Track lowercase headwords seen in THIS batch.
  const seenInBatch = new Set<string>();

  for (const card of params.cards) {
    const headword = card.word.trim().toLowerCase();
    if (!headword) continue;
    if (seenInBatch.has(headword) || existingHeadwords.has(headword)) {
      skipped.push({ word: card.word, reason: "already-saved" });
      continue;
    }
    seenInBatch.add(headword);

    let partOfSpeech: string | undefined;
    let ipa: string | undefined;
    let finalDefinition = card.definition;
    const examples = card.example ? [card.example] : [];
    try {
      const dict = await lookupWord(card.word);
      if (dict) {
        partOfSpeech = dict.partOfSpeech;
        ipa = dict.ipa;
        if (dict.definition) finalDefinition = dict.definition;
        if (dict.examples && dict.examples.length > 0) {
          examples.push(...dict.examples.slice(0, 2 - examples.length));
        }
      }
    } catch {
      // Dictionary miss — keep the model's definition.
    }

    try {
      await addSavedItem(userId, {
        kind: "word",
        headword,
        surface: card.word.slice(0, 120),
        clipId: `coach:${userId}`,
        videoExternalId: "coach",
        cueIndex: 0,
        cueText: card.example || card.word,
        cueStartMs: 0,
        cueEndMs: 0,
        definitionSnapshot: {
          kind: "word",
          headword,
          definition: finalDefinition.slice(0, 800),
          examples: examples.slice(0, 5).map((e) => e.slice(0, 300)),
          ...(partOfSpeech ? { partOfSpeech: partOfSpeech.slice(0, 40) } : {}),
          ...(ipa ? { ipa: ipa.slice(0, 80) } : {}),
        },
      });
      saved.push({
        word: card.word,
        definition: finalDefinition,
        example: examples[0],
        partOfSpeech,
        ipa,
      });
    } catch (err) {
      console.error("[coach] save_flashcards: per-card save failed:", err);
      skipped.push({ word: card.word, reason: "error" });
    }
  }

  return {
    toolCall: {
      action: "save_flashcards",
      params,
      result: { saved, skipped },
    },
  };
}

/**
 * Generate and queue a personalized drill. We call generateExerciseFor()
 * synchronously so the drill row lands in the queue with REAL content
 * (3-8 fill-blank items, a real rewrite source, etc.) — not a {items: []}
 * placeholder. The drill page can then render and score it without
 * waiting for an Inngest job.
 *
 * If no ruleKey is provided, we target the user's most-frequent active
 * pattern via aggregateActiveByRule. If even that's empty (brand-new
 * user with no logged mistakes), we surface the case to the toolCall
 * result so the UI can render a friendly "play a few sessions first"
 * message instead of a useless drill.
 */
async function handleScheduleDrill(
  userId: string,
  params: Extract<CoachAction, { action: "schedule_drill" }>["params"],
): Promise<ActionResult> {
  let { ruleKey } = params;
  // params.category is already validated as MistakeCategory | undefined
  // by the discriminated-union Zod schema. We narrow into a typed
  // local so the insert below doesn't need a cast.
  let category: MistakeCategory | undefined = params.category;
  // Real example spans pulled from the user's mistake history. The
  // generator uses up to 5; one is enough but more is better.
  let examples: string[] = [];

  // If ruleKey wasn't given, target the user's most-frequent active
  // pattern. Falsy ruleKey or a malformed one (the model occasionally
  // emits things like "awkward_phrasing.literal_translation" with a
  // dot, or just guesses a key that isn't in the canonical RULE_KEYS
  // list) — both end up here.
  const isCanonicalRuleKey = ruleKey ? Object.prototype.hasOwnProperty.call(RULE_KEY_INDEX, ruleKey) : false;
  if (!ruleKey || !isCanonicalRuleKey) {
    const top = await aggregateActiveByRule(userId, 30);
    if (top.length > 0) {
      ruleKey = top[0]!.ruleKey;
      const candidate = MistakeCategorySchema.safeParse(top[0]!.category);
      if (candidate.success) category = candidate.data;
      examples = [top[0]!.example].filter(Boolean);
    }
  }

  // Still no ruleKey means the user has no active mistakes logged.
  // Don't queue an empty drill — surface the situation explicitly so
  // the UI can show a "do a session first" card.
  if (!ruleKey) {
    return {
      toolCall: {
        action: "schedule_drill",
        params: { ...params, ruleKey: undefined, category },
        result: {
          empty: true,
          reason: "No active mistakes to drill yet — finish a practice session first so the system can spot patterns to target.",
        },
      },
    };
  }

  // If the model emitted a category but no examples, try to look up
  // recent example spans for THIS specific ruleKey. Fall back to the
  // canonical example from the rule taxonomy if we have one.
  if (examples.length === 0) {
    const top = await aggregateActiveByRule(userId, 30);
    const match = top.find((r) => r.ruleKey === ruleKey);
    if (match?.example) {
      examples.push(match.example);
    } else {
      const taxon = RULE_KEY_INDEX[ruleKey];
      if (taxon?.example.said) examples.push(taxon.example.said);
    }
  }

  // Generate the actual drill content via the same helper the Inngest
  // job uses. ~one Sonnet call per drill (it uses pickCheapModel which
  // falls back to Sonnet on this Haiku-less tenant — fine for a rare
  // user-initiated action). The returned shape matches the existing
  // ExercisePayload union, so the drill page renders it natively.
  let generated;
  try {
    generated = await generateExerciseFor({
      ruleKey,
      category: category ?? RULE_KEY_INDEX[ruleKey]?.category ?? "grammar",
      examples,
      difficulty: "intermediate",
    });
  } catch (err) {
    console.error("[coach] generateExerciseFor failed:", err);
    return failure("schedule_drill", params, "Couldn't build the drill content.");
  }

  // The generator picks the best exercise type for the rule (e.g.
  // fill_blank for prepositions, rewrite for tense). We honor the
  // generator's choice over the model's `params.type` because the
  // taxonomy knows which type teaches each rule best. The model's
  // `type` is treated as a hint, not a constraint.
  try {
    const { id } = await insertExercise({
      userId,
      type: generated.type,
      targetRuleKeys: [ruleKey],
      targetCategory: category ?? null,
      // Use the model-generated prompt verbatim — it's a real
      // human-readable instruction ("Choose the right preposition for
      // each sentence."), not a code-formatted ruleKey string.
      prompt: generated.prompt,
      payload: generated.payload as never,
      difficulty: generated.difficulty,
      status: "queued",
    });
    return {
      toolCall: {
        action: "schedule_drill",
        params: { ...params, ruleKey, category },
        result: {
          exerciseId: id,
          ruleKey,
          ruleDescription: RULE_KEY_INDEX[ruleKey]?.description ?? null,
          generatedType: generated.type,
        },
      },
    };
  } catch (err) {
    console.error("[coach] schedule_drill insert failed:", err);
    return failure("schedule_drill", params, "Couldn't queue the drill.");
  }
}

/**
 * Update users.primaryGoal. REQUIRES user confirmation: the action
 * card surfaces old vs new + a Confirm button. The actual UPDATE
 * fires from /api/coach/action only when the client posts back with
 * confirm=true. So this handler returns the OLD value alongside the
 * proposed new one, and marks confirmRequired=true.
 */
async function handleSetGoal(
  userId: string,
  params: Extract<CoachAction, { action: "set_goal" }>["params"],
): Promise<ActionResult> {
  const [row] = await db
    .select({ primaryGoal: users.primaryGoal })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return {
    toolCall: {
      action: "set_goal",
      params,
      confirmRequired: true,
      result: {
        oldGoal: row?.primaryGoal ?? null,
        newGoal: params.goal,
      },
    },
  };
}

/**
 * Confirm-and-execute path for set_goal. Called by /api/coach/action
 * when the user clicks Confirm on a GoalUpdateCard.
 */
export async function executeSetGoalConfirmed(
  userId: string,
  goal: string,
): Promise<{ ok: true; oldGoal: string | null }> {
  const [row] = await db
    .select({ primaryGoal: users.primaryGoal })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  await db
    .update(users)
    .set({ primaryGoal: goal.slice(0, 240) })
    .where(eq(users.id, userId));
  return { ok: true, oldGoal: row?.primaryGoal ?? null };
}

/**
 * Generate a short narrative paragraph summarizing recent progress.
 * Reads the user's profile snapshot + journey state + due reviews +
 * top mistakes; passes them as context to the cheapest model.
 */
async function handleSummarizeProgress(
  userId: string,
  params: Extract<CoachAction, { action: "summarize_progress" }>["params"],
): Promise<ActionResult> {
  const [profile, due, ruleAgg] = await Promise.all([
    getProfileSnapshot(userId),
    listDueForReview(userId, 0).then(() => 0).catch(() => 0), // count via wrapper
    aggregateActiveByRule(userId, 30),
  ]);

  const ctx = [
    `Range: ${params.range}.`,
    profile?.brief ? `Profile: ${profile.brief}` : null,
    profile?.estimatedLevel ? `Estimated level: ${profile.estimatedLevel}.` : null,
    ruleAgg.length > 0
      ? `Top patterns: ${ruleAgg.slice(0, 3).map((r) => `${r.category}/${r.ruleKey} (${r.count})`).join(", ")}.`
      : "No recent mistake patterns logged.",
    `Due reviews: ${due}.`,
  ].filter(Boolean).join("\n");

  const PROMPT = `Write a SHORT (3-4 sentences) narrative summary of \
this learner's progress over the ${params.range.replace("_", " ")}. \
Be specific (cite their patterns and progress). Encouraging but \
specific — no platitudes. Plain text, no preamble, no lists.`;

  const model = await pickCoachChatModel();
  let raw = "";
  try {
    raw = await callAI(
      [{ role: "user", content: ctx }],
      PROMPT,
      { maxTokens: 200, model },
    );
  } catch {
    return failure("summarize_progress", params, "Couldn't summarize.");
  }
  const text = raw.trim().slice(0, 800);
  if (!text) return failure("summarize_progress", params, "Empty summary.");

  return {
    toolCall: {
      action: "summarize_progress",
      params,
      result: {
        text,
        // Surfaced in the card's stat row.
        topPatterns: ruleAgg.slice(0, 3).map((r) => ({
          ruleKey: r.ruleKey,
          category: r.category,
          count: r.count,
        })),
      },
    },
  };
}

/**
 * Fetch a slice of the user's data for the model. The data is
 * returned as text the chat handler injects as a system message
 * into the next turn's window so the coach can reference it.
 */
async function handleGetData(
  userId: string,
  params: Extract<CoachAction, { action: "get_data" }>["params"],
): Promise<ActionResult> {
  const limit = params.limit ?? 10;
  let dataText = "";
  switch (params.what) {
    case "mistakes": {
      const rows = await listActiveMistakes(userId, limit);
      dataText = rows.length === 0
        ? "No active mistakes recorded."
        : rows.map((r, i) => `${i + 1}. [${r.category}/${r.ruleKey}] "${r.span}" → "${r.correction}" — ${r.explanation}`).join("\n");
      break;
    }
    case "saved_items": {
      // Pull rich snapshot data so the coach can build flashcards
      // directly without re-asking. definitionSnapshot carries
      // definition + examples + part-of-speech + IPA when present.
      const rows = await listSavedItems(userId, { limit });
      if (rows.length === 0) {
        dataText = "No saved items yet.";
      } else {
        dataText = rows
          .map((r, i) => {
            const snap = r.definitionSnapshot as
              | { definition?: string; examples?: string[]; partOfSpeech?: string; ipa?: string }
              | null
              | undefined;
            const def = snap?.definition ?? "";
            const example = snap?.examples?.[0] ?? r.cueText ?? "";
            const meta = [snap?.partOfSpeech, snap?.ipa].filter(Boolean).join(" ");
            const lines = [`${i + 1}. ${r.surface}${meta ? ` (${meta})` : ""}`];
            if (def) lines.push(`   def: ${def}`);
            if (example) lines.push(`   ex: "${example.slice(0, 200)}"`);
            return lines.join("\n");
          })
          .join("\n");
      }
      break;
    }
    case "sessions": {
      // Recent practice sessions with their analysis reports flattened
      // into compact text the agent can reason about. The big
      // win for "create flashcards from today's session" is
      // vocabUpgrades — each is a {said, upgrade, whenToUse, register}
      // tuple that maps cleanly to a flashcard.
      // Note: listSessions used to take an `includeOpen` flag, but it
      // was a no-op (a Drizzle-quirk comment in the old query body
      // confirmed it never filtered by endedAt). Dropped from the
      // signature; this call retains identical behaviour.
      // We pass `fields: "full"` because the flashcard generation
      // below reads improvements + vocabUpgrades from the report —
      // the default "summary" projection only ships scores.
      const rows = await listSessions(userId, { limit, fields: "full" });
      if (rows.length === 0) {
        dataText = "No practice sessions yet.";
      } else {
        const todayStr = new Date().toISOString().slice(0, 10);
        dataText = rows
          .map((r, i) => {
            const dateStr = r.startedAt.toISOString().slice(0, 10);
            const dayLabel = dateStr === todayStr ? "TODAY" : dateStr;
            const head = `${i + 1}. [${dayLabel}] ${r.mode} (${r.difficulty})${
              r.durationSec ? ` ${Math.round(r.durationSec / 60)}min` : ""
            }`;
            const lines: string[] = [head];
            if (r.report) {
              const rep = r.report;
              if (rep.improvements?.length) {
                lines.push(`   improvements: ${rep.improvements.join(" | ")}`);
              }
              if (rep.vocabUpgrades?.length) {
                lines.push(`   vocab upgrades:`);
                for (const v of rep.vocabUpgrades) {
                  lines.push(`     - "${v.said}" → "${v.upgrade}" (${v.register}; ${v.whenToUse})`);
                }
              }
            } else {
              lines.push(`   (analysis not yet available)`);
            }
            return lines.join("\n");
          })
          .join("\n");
      }
      break;
    }
    case "exercises": {
      const rows = await listQueuedExercisesWithFallback(userId, limit);
      dataText = rows.length === 0
        ? "No drills queued."
        : rows.map((r, i) => `${i + 1}. ${r.type} — ${r.prompt}`).join("\n");
      break;
    }
  }
  return {
    toolCall: {
      action: "get_data",
      params,
      // result.text is what the agent loop reads back as the tool
      // result. We also keep `count` for any UI that wants a quick
      // tally (none today). Note: with the LangChain agent, the tool
      // result IS the dataText — the followUpSystemMessage path is
      // a legacy fallback for non-agent callers; in agent mode the
      // route doesn't inject it (would double-up the data).
      result: { what: params.what, text: dataText, count: dataText.split("\n").length },
    },
    followUpSystemMessage: `[get_data result for ${params.what}]\n${dataText}`,
  };
}

// ─── Failure helper ─────────────────────────────────────────────────────────

function failure(action: string, params: unknown, reason: string): ActionResult {
  return {
    toolCall: {
      action,
      params: params as Record<string, unknown>,
      result: { error: reason },
    },
  };
}

// ─── Dispatch ───────────────────────────────────────────────────────────────

export async function executeAction(
  userId: string,
  action: CoachAction,
): Promise<ActionResult> {
  switch (action.action) {
    case "create_quiz":
      return handleCreateQuiz(action.params);
    case "save_flashcard":
      return handleSaveFlashcard(userId, action.params);
    case "save_flashcards":
      return handleSaveFlashcards(userId, action.params);
    case "schedule_drill":
      return handleScheduleDrill(userId, action.params);
    case "set_goal":
      return handleSetGoal(userId, action.params);
    case "summarize_progress":
      return handleSummarizeProgress(userId, action.params);
    case "get_data":
      return handleGetData(userId, action.params);
  }
}
