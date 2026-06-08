// /api/coach/chat — runs one coach conversation turn through the
// LangGraph ReAct agent.
//
// Protocol:
//   Body: { threadId, message, startedAtMs?, endedAtMs? }
//
// Response: SSE stream with these events:
//   event: token     - data: { text }                    (prose tokens streamed by the model)
//   event: status    - data: { tool, label }             (a tool just started executing)
//   event: action    - data: { messageId, toolCall }     (a tool finished; render the card)
//   event: system    - data: { text }                    (get_data system-message injection)
//   event: done      - data: { text }                    (final assistant text — fence-stripped)
//   event: error     - data: { message }                 (stream error)
//
// The agent may run several iterations: model → maybe tool calls →
// tool results → model → … until it emits a prose-only reply. Each
// tool execution surfaces both `status` (immediate) and `action`
// (after the side-effect completes) so the UI can show a status pill
// and mount the card as the data lands.
//
// Persistence:
//   1. User turn appended on entry.
//   2. After the agent stops, the FULL final assistant text is
//      persisted as one assistant message. Tool calls are flattened
//      onto that row's tool_calls jsonb so a refresh re-renders the
//      same set of cards.
//   3. Fire-and-forget: durable-fact extractor + thread titler.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { getProfileSnapshot } from "@/lib/db/queries/profile";
import {
  getCoachThread,
  appendCoachMessage,
  listRecentCoachTurns,
  countCoachTurns,
  updateCoachMessageToolCalls,
} from "@/lib/db/queries/coach";
import { getUserCoachFacts } from "@/lib/db/queries/coachMemory";
import { gatherUserSignals } from "@/lib/coach/signals";
import { buildCoachSystemPrompt } from "@/lib/prompts/coach";
import {
  getOrBuildCoachMemoryNote,
  SLIDING_WINDOW,
} from "@/lib/coach/memoryNote";
import { extractAndPersistFacts } from "@/lib/coach/factExtractor";
import { maybeTitleCoachThread } from "@/lib/coach/threadTitler";
import { runCoachAgent } from "@/lib/coach/coachAgent";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  threadId: z.string().uuid(),
  message: z.string().max(4000),
  startedAtMs: z.number().int().optional(),
  endedAtMs: z.number().int().optional(),
});

/** User-facing label for each tool's status pill. The agent emits
 *  the tool's machine name; this is what renders in the UI. */
const STATUS_LABELS: Record<string, string> = {
  create_quiz: "Putting together a quiz…",
  save_flashcard: "Saving a flashcard…",
  save_flashcards: "Saving flashcards…",
  schedule_drill: "Queuing a drill…",
  set_goal: "Preparing the goal change…",
  summarize_progress: "Summarizing your progress…",
  get_data: "Looking up your saved data…",
};

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // Dedicated rate-limit bucket — coach has its own preset (30/min/user).
  const rl = await rateLimit("coach", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let body: unknown;
  try { body = await req.json(); } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }
  const { threadId, message, startedAtMs, endedAtMs } = parsed.data;

  // Resolve the thread + ownership check.
  const sessionRow = await getCoachThread(userId, threadId);
  if (!sessionRow) {
    return Response.json({ error: "thread-not-found" }, { status: 404 });
  }
  const sessionId = sessionRow.id;

  const trimmed = message.trim();
  if (trimmed) {
    await appendCoachMessage({
      sessionId,
      role: "user",
      content: trimmed,
      startedAt: startedAtMs ? new Date(startedAtMs) : new Date(),
      endedAt: endedAtMs ? new Date(endedAtMs) : new Date(),
    });
  }

  // Pull all the per-turn context (window, signals, memory, profile,
  // user row, durable facts).
  const [windowRows, profileSnapshot, signals, totalTurns, userRow, memoryFacts] = await Promise.all([
    listRecentCoachTurns(sessionId, SLIDING_WINDOW),
    getProfileSnapshot(userId),
    gatherUserSignals(userId),
    countCoachTurns(sessionId),
    db
      .select({
        defaultDifficulty: users.defaultDifficulty,
        primaryGoal: users.primaryGoal,
        nativeLanguage: users.nativeLanguage,
        name: users.name,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((rs) => rs[0] ?? null),
    getUserCoachFacts(userId),
  ]);

  const memoryNote = await getOrBuildCoachMemoryNote({
    sessionId,
    totalTurns,
    cachedNote: sessionRow.memoryNote,
    cachedUntilPosition: sessionRow.memoryNoteUntilPosition,
  });

  const difficulty = userRow?.defaultDifficulty ?? "intermediate";
  const firstName = userRow?.name ? userRow.name.split(/\s+/)[0] || null : null;

  const system = buildCoachSystemPrompt({
    brief: profileSnapshot?.brief ?? null,
    memoryNote,
    signals,
    difficulty,
    memoryFacts: memoryFacts.length > 0 ? memoryFacts : null,
    primaryGoal: userRow?.primaryGoal ?? null,
    nativeLanguage: userRow?.nativeLanguage ?? null,
    firstName,
  });

  // Map coach_messages → provider conversation. "system" rows are
  // get_data injections from PRIOR turns; we re-flatten them into
  // user-role [SYSTEM] notes so the model sees the data context.
  const messages = windowRows.map((m) => {
    if (m.role === "system") {
      return { role: "user" as const, content: `[SYSTEM]\n${m.content}` };
    }
    return { role: m.role as "user" | "assistant", content: m.content };
  });

  const assistantStartedAt = new Date();

  // Build the SSE response. The agent streams prose + tool lifecycle
  // through hook callbacks; we forward each to the matching SSE event.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      // Accumulate every tool call the agent makes during this turn.
      // We persist all of them on the assistant message row at the
      // end so a page reload re-renders the same set of cards under
      // the same assistant message.
      const toolCalls: CoachToolCall[] = [];
      // Track follow-up system messages (from get_data) so we persist
      // them after the agent loop finishes.
      const followUpSystemMessages: string[] = [];

      let finalText = "";
      try {
        const result = await runCoachAgent({
          userId,
          systemPrompt: system,
          messages,
          hooks: {
            onToken: (text) => {
              send("token", { text });
            },
            onToolStart: (toolName) => {
              send("status", {
                tool: toolName,
                label: STATUS_LABELS[toolName] ?? "Working on it…",
              });
            },
            onToolEnd: async (toolCall, followUpSystemMessage) => {
              toolCalls.push(toolCall);
              if (followUpSystemMessage) {
                followUpSystemMessages.push(followUpSystemMessage);
              }
              // Note: messageId is a placeholder until we persist the
              // assistant turn below. The client treats messageId as
              // an opaque correlation id; it's only used by set_goal
              // (which routes through /api/coach/action and re-reads
              // the persisted toolCalls from coach_messages by the
              // FINAL message id). We send a stub here so the card
              // mounts immediately, then patch the messageId via the
              // final `done` event payload below.
              send("action", {
                messageId: null,
                toolCall,
              });
            },
          },
        });
        finalText = result.finalText;
      } catch (e) {
        send("error", { message: e instanceof Error ? e.message : String(e) });
        controller.close();
        return;
      }

      // Persist the assistant turn. content = the final visible text
      // (action fences already stripped by the adapter). toolCalls
      // is the flat array of every tool call the agent made.
      let assistantMessageId: string | null = null;
      if (finalText || toolCalls.length > 0) {
        try {
          const row = await appendCoachMessage({
            sessionId,
            role: "assistant",
            content: finalText,
            toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            startedAt: assistantStartedAt,
            endedAt: new Date(),
          });
          assistantMessageId = row.id;
        } catch (e) {
          console.error("[coach/chat] failed to persist assistant turn:", e);
        }
      }

      // followUpSystemMessages: in the legacy non-agent path these
      // were appended as coach_messages system rows so the NEXT user
      // turn re-fed the data into the model's context. With the
      // LangChain agent, the data has already been seen (and acted on)
      // in this same turn via the tool's return value — persisting
      // again would just duplicate it in the next turn's window.
      // We deliberately drop them on the floor here. The `system`
      // SSE event can still be wired into the UI later for surfacing
      // "Coach looked at your saved items" lines if we want.
      void followUpSystemMessages;

      // Final done event with the persisted message id so the client
      // can correlate set_goal cards to the right messageId for
      // confirmation routing.
      send("done", { text: finalText, messageId: assistantMessageId });

      // Fire-and-forget post-turn hooks (durable-fact extraction +
      // thread titler).
      if (assistantMessageId) {
        const userPersisted = trimmed.length > 0 ? 1 : 0;
        const latestPosition = totalTurns + userPersisted;
        void extractAndPersistFacts({
          userId,
          sessionId,
          latestPosition,
        }).catch((e) => {
          console.warn("[coach/chat] fact extractor crashed:", e);
        });
        void maybeTitleCoachThread({ userId, threadId: sessionId }).catch((e) => {
          console.warn("[coach/chat] titler crashed:", e);
        });
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
