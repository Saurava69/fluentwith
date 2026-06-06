// Score an exercise attempt.
//
// Deterministic for fill_blank / vocab_swap (compare to `correct`).
// LLM-scored for rewrite / scenario_prompt - Haiku-when-available, Sonnet
// fallback via pickCheapModel. The LLM judges receive a learner-context block
// (level, native language, goal) so they grade in calibration.
//
// Returns: {isCorrect, feedback}. isCorrect is null for free-text-only types
// where the model gives a critique without a binary verdict.

import { z } from "zod";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";
import type {
  ExercisePayload,
  FillBlankPayload,
  RewritePayload,
  ScenarioPromptPayload,
  VocabSwapPayload,
} from "@/lib/db/schema/exercises";
import { formatUserContextBlock, getUserContext } from "./userContext";

export interface ScoreResult {
  isCorrect: boolean | null;
  feedback: string;
}

export async function scoreAttempt(args: {
  type: "fill_blank" | "rewrite" | "minimal_pair" | "scenario_prompt" | "shadowing" | "vocab_swap";
  payload: ExercisePayload;
  response: unknown;
  /** User running the attempt - used to load context for the LLM judges.
   *  Optional so deterministic scorers don't pay the DB-roundtrip cost. */
  userId?: string;
}): Promise<ScoreResult> {
  switch (args.type) {
    case "fill_blank":
      return scoreFillBlank(args.payload as FillBlankPayload, args.response);
    case "vocab_swap":
      return scoreVocabSwap(args.payload as VocabSwapPayload, args.response);
    case "rewrite":
      return await scoreRewrite(args.payload as RewritePayload, args.response, args.userId);
    case "scenario_prompt":
      return await scoreScenario(args.payload as ScenarioPromptPayload, args.response, args.userId);
    default:
      return { isCorrect: null, feedback: "Manual review required for this exercise type." };
  }
}

// ─── Deterministic scorers ────────────────────────────────────────────────

function scoreFillBlank(payload: FillBlankPayload, response: unknown): ScoreResult {
  const ResponseShape = z.object({ answers: z.array(z.string()) });
  const parsed = ResponseShape.safeParse(response);
  if (!parsed.success) return { isCorrect: false, feedback: "Couldn't read your answers - please try again." };

  const items = payload.items;
  const answers = parsed.data.answers;
  if (answers.length !== items.length) {
    return { isCorrect: false, feedback: `Expected ${items.length} answers, got ${answers.length}.` };
  }

  let correct = 0;
  const wrongs: string[] = [];
  for (let i = 0; i < items.length; i++) {
    if (answers[i].trim().toLowerCase() === items[i].correct.toLowerCase()) {
      correct++;
    } else {
      wrongs.push(`#${i + 1} should be "${items[i].correct}" (you said "${answers[i]}")`);
    }
  }
  const allRight = correct === items.length;
  return {
    isCorrect: allRight,
    feedback: allRight
      ? `All ${items.length} correct. 🎯`
      : `${correct}/${items.length} correct. ${wrongs.slice(0, 3).join("; ")}`,
  };
}

function scoreVocabSwap(payload: VocabSwapPayload, response: unknown): ScoreResult {
  const ResponseShape = z.object({ answers: z.array(z.string()) });
  const parsed = ResponseShape.safeParse(response);
  if (!parsed.success) return { isCorrect: false, feedback: "Couldn't read your answers - please try again." };

  const items = payload.items;
  const answers = parsed.data.answers;
  if (answers.length !== items.length) {
    return { isCorrect: false, feedback: `Expected ${items.length} answers, got ${answers.length}.` };
  }

  let correct = 0;
  const wrongs: string[] = [];
  for (let i = 0; i < items.length; i++) {
    if (answers[i].trim().toLowerCase() === items[i].correct.toLowerCase()) {
      correct++;
    } else {
      wrongs.push(`#${i + 1}: best fit is "${items[i].correct}"`);
    }
  }
  const allRight = correct === items.length;
  return {
    isCorrect: allRight,
    feedback: allRight ? `All ${items.length} natural choices. 🎯` : `${correct}/${items.length} correct. ${wrongs.slice(0, 3).join("; ")}`,
  };
}

// ─── LLM scorers ──────────────────────────────────────────────────────────

const REWRITE_SYSTEM = `You are scoring a single rewrite exercise. The learner had to rewrite a sentence applying a specific rule. Compare their rewrite to reference exemplars.

Respond with JSON: {"isCorrect": boolean, "feedback": "<one or two sentences>"}.

isCorrect = true if the rewrite applies the target rule and is grammatical, even if it phrases things differently from the exemplars. Calibrate scoring to the learner's level: a beginner gets credit for applying the rule even with minor unrelated errors; advanced learners are graded for idiomatic naturalness too.`;

async function scoreRewrite(payload: RewritePayload, response: unknown, userId?: string): Promise<ScoreResult> {
  const ResponseShape = z.object({ rewrite: z.string().min(1) });
  const parsed = ResponseShape.safeParse(response);
  if (!parsed.success) return { isCorrect: false, feedback: "Couldn't read your rewrite." };

  const userContent = `Source: "${payload.source}"\nHint: "${payload.hint}"\nReference exemplars:\n${payload.exemplars.map((e) => `- ${e}`).join("\n")}\n\nLearner's rewrite: "${parsed.data.rewrite}"`;
  return await callJudge(REWRITE_SYSTEM, userContent, userId);
}

const SCENARIO_SYSTEM = `You are scoring a spoken-response exercise. The learner answered a scenario prompt. Critique fluency, structure, and naturalness - be specific but encouraging. Calibrate to the learner's level: beginners get credit for completing the task; advanced learners are pushed on register, structure, and idiomatic usage.

Respond with JSON: {"isCorrect": null, "feedback": "<2-3 sentences naming what worked + the single biggest thing to improve>"}.

Set isCorrect to null - there's no binary right answer for spoken practice.`;

async function scoreScenario(
  payload: ScenarioPromptPayload,
  response: unknown,
  userId?: string,
): Promise<ScoreResult> {
  const ResponseShape = z.object({ transcript: z.string().min(1) });
  const parsed = ResponseShape.safeParse(response);
  if (!parsed.success) return { isCorrect: null, feedback: "Couldn't read your response transcript." };

  const userContent = `Prompt: "${payload.prompt}"\n${payload.framework ? `Framework: ${payload.framework}\n` : ""}\nLearner's response (transcribed): "${parsed.data.transcript}"`;
  return await callJudge(SCENARIO_SYSTEM, userContent, userId);
}

async function callJudge(system: string, userContent: string, userId?: string): Promise<ScoreResult> {
  // Augment the system prompt with learner context so judges grade with
  // calibration. If userId isn't passed (or the user has no profile yet),
  // we just use the base prompt.
  let augmentedSystem = system;
  if (userId) {
    try {
      const ctx = await getUserContext(userId);
      const block = formatUserContextBlock(ctx);
      if (block) augmentedSystem = `${system}\n${block}`;
    } catch {
      // Context loading is best-effort. A failure here shouldn't block scoring.
    }
  }

  const model = await pickCheapModel();
  const raw = await callAI([{ role: "user", content: userContent }], augmentedSystem, {
    maxTokens: 400,
    model,
  });

  const ResultSchema = z.object({
    isCorrect: z.boolean().nullable(),
    feedback: z.string(),
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return { isCorrect: null, feedback: raw.slice(0, 400) };
    parsed = JSON.parse(match[0]);
  }
  const validated = ResultSchema.safeParse(parsed);
  if (!validated.success) return { isCorrect: null, feedback: raw.slice(0, 400) };
  return validated.data;
}
