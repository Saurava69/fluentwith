// /api/chat - runs one conversation turn.
//
// PHASE 2 (current):
//   Body: { sessionId, message, startedAtMs?, endedAtMs? }
//   Server:
//     1. auth() → enforce ownership of sessionId
//     2. Insert user message row (if non-empty) with the next position
//     3. Read sliding window of last 20 messages from DB
//     4. If session has ≥ 15 turns, build/refresh memory note via Haiku
//     5. Build system prompt = persona + difficulty + memory note
//     6. Stream Claude reply via streamAIToReadableStream
//     7. After the stream completes, append the assistant message row
//
//   The post-stream insert lives in a callback we hand the stream wrapper -
//   it fires once when the SSE "done" event lands. If the stream errors
//   midway, the user message is already in the DB, so a retry just continues.

import { NextRequest } from "next/server";
import { ChatRequestSchema } from "@/lib/schemas/chat";
import { buildModeSystemPrompt } from "@/lib/prompts/modes";
import { streamAIToReadableStream } from "@/lib/aicore/stream";
import { pickChatModel } from "@/lib/aicore/modelSelect";
import { auth } from "@/lib/auth";
import { getSession } from "@/lib/db/queries/sessions";
import { appendMessage, getRecentTurns } from "@/lib/db/queries/messages";
import { getOrBuildMemoryNote, SLIDING_WINDOW } from "@/lib/personalization/memoryNote";
import { getProfileSnapshot } from "@/lib/db/queries/profile";
import { getRequestIp, rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // Rate limit before doing any work.
  const rl = await rateLimit("chat", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }
  const { sessionId, message, startedAtMs, endedAtMs } = parsed.data;

  // 1. Verify ownership.
  const sessionRow = await getSession(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "session not found" }, { status: 404 });
  }
  if (sessionRow.endedAt) {
    return Response.json({ error: "session already ended" }, { status: 409 });
  }

  // 2. Persist the user turn (if any) BEFORE the model call.
  const trimmed = message.trim();
  if (trimmed) {
    const startedAt = startedAtMs ? new Date(startedAtMs) : new Date();
    const endedAt = endedAtMs ? new Date(endedAtMs) : new Date();
    await appendMessage({
      userId,
      sessionId,
      role: "user",
      content: trimmed,
      startedAt,
      endedAt,
    });
  }

  // 3. Pull the sliding window + (lazily) memory note + profile snapshot.
  const [window, profileSnapshot] = await Promise.all([
    getRecentTurns(userId, sessionId, SLIDING_WINDOW),
    getProfileSnapshot(userId),
  ]);

  // The session's first assistant turn (the opener) is now persisted
  // by /api/sessions/[id]/opener BEFORE the user's first reply lands
  // here, so the window is guaranteed non-empty for chat-mode sessions.
  // The previous synthetic "Let's begin." path is gone.
  const messages = window.map((m) => ({ role: m.role, content: m.content }));

  const totalTurns = window.length === SLIDING_WINDOW ? SLIDING_WINDOW + 1 : window.length;
  const memoryNote = await getOrBuildMemoryNote({
    userId,
    sessionId,
    totalTurns,
    cachedNote: sessionRow.memoryNote,
    cachedUntilPosition: sessionRow.memoryNoteUntilPosition,
  });

  // 4. System prompt = persona + difficulty + (optional) memory + brief
  //    + (optional) focus words.
  let system = buildModeSystemPrompt(sessionRow.mode, sessionRow.difficulty);
  if (profileSnapshot?.brief) {
    system += `\n\nABOUT THIS LEARNER (read silently; never quote back):\n${profileSnapshot.brief}`;
  }
  if (memoryNote) {
    system += `\n\nEARLIER IN THIS CONVERSATION (do not bring up unless relevant):\n${memoryNote}`;
  }
  if (sessionRow.focusWords && sessionRow.focusWords.length > 0) {
    // Set when the user started this session from the Word-of-the-Day
    // card. We instruct the model to weave these words into its
    // questions/responses naturally — NOT to define them outright,
    // since defining short-circuits the practice value. The
    // deterministic opener already named them in the very first turn,
    // so the user knows what's coming.
    const list = sessionRow.focusWords.map((w) => `"${w}"`).join(", ");
    system += `\n\nLEARNING FOCUS for this session: the user wants to practice using ${list}. ` +
      `Steer your questions so they have natural openings to use these words. Don't define them; ` +
      `create the opportunity to use them. It's fine to use the words yourself in passing too.`;
  }

  // 5. Pick model + stream. Persist the assistant turn when streaming completes.
  const model = await pickChatModel(sessionRow.mode);
  const assistantStartedAt = new Date();

  const stream = streamAIToReadableStream(messages, system, {
    maxTokens: 350,
    model,
    onComplete: async (fullText) => {
      const text = fullText.trim();
      if (!text) return;
      try {
        await appendMessage({
          userId,
          sessionId,
          role: "assistant",
          content: text,
          startedAt: assistantStartedAt,
          endedAt: new Date(),
        });
      } catch (e) {
        console.error("[/api/chat] failed to persist assistant turn", e);
      }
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
