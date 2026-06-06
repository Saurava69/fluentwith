// Generate one targeted exercise for a recurring mistake pattern.
//
// Called by the Inngest job. Takes the ruleKey + a few example user spans,
// asks Haiku-when-available (Sonnet otherwise) for a structured exercise.
// Validates with Zod before returning.

import { z } from "zod";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";
import { RULE_KEY_INDEX } from "./ruleKeys";
import type { UserContext } from "./userContext";

// Subset of exercise types we generate today. Shadowing/minimal_pair require
// audio - skipped until we wire TTS pre-rendering.
export const ExerciseGenSchema = z.object({
  type: z.enum(["fill_blank", "rewrite", "scenario_prompt", "vocab_swap"]),
  prompt: z.string().min(5).max(280),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  payload: z.union([
    z.object({
      items: z.array(
        z.object({
          sentence: z.string(),
          correct: z.string(),
          options: z.array(z.string()).min(2).max(5),
        }),
      ).min(3).max(8),
    }),
    z.object({
      source: z.string(),
      hint: z.string(),
      exemplars: z.array(z.string()).min(1).max(3),
    }),
    z.object({
      prompt: z.string(),
      framework: z.enum(["STAR", "PREP", "free"]).optional(),
      minSeconds: z.number().int().positive().optional(),
      maxSeconds: z.number().int().positive().optional(),
    }),
    z.object({
      items: z.array(
        z.object({
          source: z.string(),
          awkwardSpan: z.string(),
          betterOptions: z.array(z.string()).min(2).max(5),
          correct: z.string(),
        }),
      ).min(3).max(6),
    }),
  ]),
});

export type GeneratedExercise = z.infer<typeof ExerciseGenSchema>;

const SYSTEM_PROMPT = `You design English-practice exercises. Each exercise targets ONE recurring mistake the learner makes.

Pick the exercise type that best teaches the rule:
- fill_blank: 4-6 short sentences, learner picks the correct word from 3-4 options. Best for grammar / preposition / article rules.
- rewrite: a single sentence the learner must rewrite using a target structure. Best for tense, awkward phrasing.
- scenario_prompt: a real-world prompt the learner answers aloud (60-120s). Best for fluency / register issues.
- vocab_swap: 3-5 sentences with an awkward span the learner replaces with a more natural alternative. Best for word choice / collocation / awkward phrasing.

Pick difficulty based on the rule and the user's level (default intermediate if unsure).

Respond with EXACTLY ONE JSON object matching this schema (no prose, no fences):

{
  "type": "fill_blank" | "rewrite" | "scenario_prompt" | "vocab_swap",
  "prompt": "<one-line instruction shown to the learner>",
  "difficulty": "beginner" | "intermediate" | "advanced",
  "payload": <type-specific>
}

Payloads:
- fill_blank: { "items": [{"sentence": "She ___ to school.", "correct": "goes", "options": ["go","goes","went","gone"]}, ...] }
- rewrite:    { "source": "<sentence>", "hint": "<what to apply>", "exemplars": ["<good answer>", ...] }
- scenario_prompt: { "prompt": "<scenario>", "framework": "STAR" | "PREP" | "free", "minSeconds": 60, "maxSeconds": 120 }
- vocab_swap: { "items": [{"source": "I have a doubt.", "awkwardSpan": "doubt", "betterOptions": ["question","concern","query"], "correct": "question"}, ...] }`;

export async function generateExerciseFor(args: {
  ruleKey: string;
  category: string;
  examples: string[];
  difficulty: "beginner" | "intermediate" | "advanced";
  /** Optional learner context for tailoring. When omitted (e.g. brand-new
   *  user with no profile snapshot), the prompt falls back to category-only
   *  generation. */
  userContext?: UserContext | null;
}): Promise<GeneratedExercise> {
  const taxon = RULE_KEY_INDEX[args.ruleKey];
  const description = taxon?.description ?? args.ruleKey;
  const exemplar = taxon?.example ?? null;

  // Compose a learner-tailoring block if we have any signal.
  const ctx = args.userContext ?? null;
  const tailoring: string[] = [];
  if (ctx?.estimatedLevel) tailoring.push(`- CEFR level: ${ctx.estimatedLevel}`);
  if (ctx?.nativeLanguage) {
    tailoring.push(
      `- Native language: ${ctx.nativeLanguage} (consider L1-interference patterns this speaker may have)`,
    );
  }
  if (ctx?.primaryGoal) {
    tailoring.push(
      `- Stated goal: ${ctx.primaryGoal} (pick scenarios + register that fit this goal)`,
    );
  }
  const tailoringBlock = tailoring.length
    ? `\n\nABOUT THIS LEARNER (use to tailor examples + register; do not quote back):\n${tailoring.join("\n")}`
    : "";

  const userContent =
    `Generate ONE exercise targeting this recurring rule:\n\n` +
    `Rule: ${args.ruleKey} (category: ${args.category})\n` +
    `What it is: ${description}\n` +
    (exemplar ? `Canonical example: "${exemplar.said}" → "${exemplar.correction}"\n` : "") +
    `\nWhat the learner actually said in recent sessions:\n` +
    args.examples.slice(0, 5).map((e, i) => `${i + 1}. "${e}"`).join("\n") +
    `\n\nLearner's typical difficulty: ${args.difficulty}` +
    tailoringBlock +
    `\n\nReturn the JSON object only.`;

  const model = await pickCheapModel();

  const raw = await callAI(
    [{ role: "user", content: userContent }],
    SYSTEM_PROMPT,
    { maxTokens: 1500, model },
  );

  // Robust JSON extraction.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) throw new Error(`generateExerciseFor: no JSON in response: ${raw.slice(0, 200)}`);
    parsed = JSON.parse(match[0]);
  }

  const validated = ExerciseGenSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error(`generateExerciseFor: invalid response shape: ${validated.error.message}`);
  }
  return validated.data;
}
