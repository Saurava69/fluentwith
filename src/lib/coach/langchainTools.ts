// LangChain tool definitions for the coach agent.
//
// Wraps each existing coach action handler (in src/lib/coach/actions.ts)
// as a DynamicStructuredTool so createReactAgent can dispatch it.
// Reuses the same Zod param schemas from CoachActionSchema and the
// same executeAction dispatcher — there's no parallel implementation
// of the side effects, just a thin LangChain-shaped surface.
//
// Why a separate file: actions.ts already exports the parser,
// dispatcher, and validation schemas; bolting LangChain types onto
// it would tangle two responsibilities. This file is the bridge —
// it imports the schemas, builds StructuredTools, and emits a
// per-tool side-channel callback for the chat route to surface
// action cards to the SSE stream as tools complete.

import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

import {
  DifficultySchema,
  MistakeCategorySchema,
  ExerciseTypeSchema,
  executeAction,
  type CoachAction,
} from "./actions";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

/** Side-channel callbacks. The chat route subscribes to these so it
 *  can surface action results to the client SSE stream as cards mount
 *  + post follow-up system messages for get_data injections. */
export interface CoachToolHooks {
  /** Fired the moment a tool starts executing. The route uses this
   *  for the streaming UI's status pill ("Looking up your saved
   *  words…"). Map of tool name → user-facing label. */
  onToolStart?: (toolName: string) => void;
  /** Fired after a tool finishes. Carries the exact toolCall payload
   *  that would have been persisted on the message row in the
   *  pre-agent codepath — the route forwards this verbatim to the
   *  client so the existing card components render unchanged. */
  onToolEnd?: (toolCall: CoachToolCall, followUpSystemMessage?: string) => Promise<void> | void;
}

/**
 * Build the tool kit for one user. Tools are user-bound so the
 * underlying handlers can authenticate without each tool accepting
 * userId in its params (which would risk the model trying to forge
 * one).
 */
export function buildCoachTools(
  userId: string,
  hooks: CoachToolHooks = {},
): DynamicStructuredTool[] {
  return [
    new DynamicStructuredTool({
      name: "create_quiz",
      description:
        "Generate a 3-5 question multiple-choice quiz on a closed-form topic " +
        "(grammar, prepositions, idioms, collocations, register, vocabulary). " +
        "DO NOT use for open-ended speaking topics like interview answers or essays — " +
        "those have no objectively correct answer. Suggest /app/practice/<mode> in prose instead.",
      schema: z.object({
        topic: z.string().trim().min(1).max(80),
        count: z.number().int().min(3).max(5),
        difficulty: DifficultySchema.optional(),
      }),
      func: async (input) => runTool(userId, { action: "create_quiz", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "save_flashcard",
      description:
        "Save ONE word as a flashcard. For multiple words in one request use save_flashcards instead.",
      schema: z.object({
        word: z.string().trim().min(1).max(60),
        definition: z.string().trim().min(1).max(400),
        example: z.string().trim().max(300).optional(),
      }),
      func: async (input) => runTool(userId, { action: "save_flashcard", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "save_flashcards",
      description:
        "Save up to 10 flashcards in one call. Use this whenever the user asks for more than one. " +
        "The server dedupes against the user's existing coach-saved words automatically.",
      schema: z.object({
        cards: z.array(
          z.object({
            word: z.string().trim().min(1).max(60),
            definition: z.string().trim().min(1).max(400),
            example: z.string().trim().max(300).optional(),
          }),
        ).min(1).max(10),
      }),
      func: async (input) => runTool(userId, { action: "save_flashcards", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "schedule_drill",
      description:
        "Queue a personalized drill targeting one of the user's mistake patterns. " +
        "Optional ruleKey (specific rule) or category (linguistic mistake category, NOT a practice-mode name). " +
        "If neither is given, the system picks the user's top active rule.",
      schema: z.object({
        type: ExerciseTypeSchema,
        ruleKey: z.string().trim().max(80).optional(),
        category: MistakeCategorySchema.optional(),
      }),
      func: async (input) => runTool(userId, { action: "schedule_drill", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "set_goal",
      description:
        "Update the user's primary learning goal. The UI shows old vs new and asks the user to confirm " +
        "before the change is applied. Don't promise the goal is set; the user has to click confirm.",
      schema: z.object({
        goal: z.string().trim().min(1).max(240),
      }),
      func: async (input) => runTool(userId, { action: "set_goal", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "summarize_progress",
      description:
        "Generate a short narrative summary of the user's progress over a time range. " +
        "Read-only — no DB writes. Returns a paragraph the coach should weave into its reply.",
      schema: z.object({
        range: z.enum(["this_week", "this_month", "all"]),
      }),
      func: async (input) => runTool(userId, { action: "summarize_progress", params: input }, hooks),
    }),
    new DynamicStructuredTool({
      name: "get_data",
      description:
        "Fetch a slice of the user's data when you need specifics you don't already have in context " +
        "(recent mistakes, saved words, sessions, queued exercises). Use this BEFORE making " +
        "recommendations that depend on specifics. The result will be returned to you so you can " +
        "decide what to do next.",
      schema: z.object({
        what: z.enum(["mistakes", "saved_items", "sessions", "exercises"]),
        limit: z.number().int().min(1).max(20).optional(),
      }),
      func: async (input) => runTool(userId, { action: "get_data", params: input }, hooks),
    }),
  ];
}

/** Common dispatch shim — calls the existing executeAction, surfaces
 *  the toolCall payload via the hooks, and returns a string the agent
 *  loop can put into its scratchpad as a ToolMessage. We stringify
 *  the result so the model sees structured but compact data; raw
 *  JSON is fine here because we control both sides. */
async function runTool(
  userId: string,
  action: CoachAction,
  hooks: CoachToolHooks,
): Promise<string> {
  hooks.onToolStart?.(action.action);
  let result;
  try {
    result = await executeAction(userId, action);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return JSON.stringify({ error: msg });
  }
  if (hooks.onToolEnd) {
    await hooks.onToolEnd(result.toolCall, result.followUpSystemMessage);
  }
  // What the model sees as the tool result. Keep it lean — the card
  // is what the user sees; this is just enough for the agent to
  // decide what to do next.
  const summary = summarizeForAgent(result.toolCall);
  return summary;
}

/**
 * Render a tool result for the agent's scratchpad. We don't need to
 * dump the full UI-shaped result back; we just need enough for the
 * model to know what happened so it can plan the next step (or stop).
 */
function summarizeForAgent(tc: CoachToolCall): string {
  const r = (tc.result ?? {}) as Record<string, unknown>;
  switch (tc.action) {
    case "create_quiz":
      if (r.unsuitable) return `quiz unsuitable: ${String(r.reason ?? "open-ended topic")}`;
      const quiz = r.quiz as { questions?: unknown[] } | undefined;
      return `quiz generated: ${quiz?.questions?.length ?? 0} questions`;
    case "save_flashcard":
      return `saved flashcard: ${String(r.word ?? "unknown")}`;
    case "save_flashcards": {
      const saved = (r.saved as unknown[] | undefined) ?? [];
      const skipped = (r.skipped as unknown[] | undefined) ?? [];
      const savedWords = saved.map((s) => (s as { word: string }).word);
      const skippedWords = skipped.map((s) => (s as { word: string }).word);
      return `saved ${saved.length} flashcards: [${savedWords.join(", ")}]${
        skipped.length > 0 ? `; skipped ${skipped.length} duplicates: [${skippedWords.join(", ")}]` : ""
      }`;
    }
    case "schedule_drill":
      if (r.empty) return `no drill queued: ${String(r.reason ?? "no active rules")}`;
      return `drill queued: ${String(r.generatedType ?? tc.params.type)} on rule ${String(r.ruleKey ?? "unknown")}`;
    case "set_goal":
      return `goal change requires user confirmation. Current goal: ${String(r.oldGoal ?? "(none)")}`;
    case "summarize_progress":
      return String(r.text ?? "(no summary)");
    case "get_data":
      // The agent reads the full dataText directly so it can build
      // flashcards / quizzes / answers from the actual data. Cap at
      // 6KB as a safety net — a 50-session pull with full vocab
      // upgrades could otherwise balloon the next iteration's input.
      // 6KB ≈ 1500 tokens, comfortable inside Sonnet's window.
      return String(r.text ?? JSON.stringify(r)).slice(0, 6000);
    default:
      return JSON.stringify(r).slice(0, 800);
  }
}
