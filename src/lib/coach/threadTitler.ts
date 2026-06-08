// Fire-and-forget thread titler.
//
// After a thread's first user→assistant exchange, we generate a 3-6
// word title summarizing what the conversation is about. The title
// shows up in the threads drawer; the user can rename anytime via
// the kebab menu.
//
// Cost shape: ~25 output tokens per call on Sonnet 4.6. Runs once
// per thread (we no-op if the thread already has a title), in
// parallel with the fact extractor — they write to different tables
// so no race.

import { callAI } from "@/lib/aicore/provider";
import { pickCoachChatModel } from "@/lib/aicore/modelSelect";
import {
  listRecentCoachTurns,
  renameCoachThread,
  getCoachThread,
} from "@/lib/db/queries/coach";

const SYSTEM_PROMPT = `You title a chat thread between a user and their English coach. Read the first exchange (user message + coach reply) and produce a 3-6 word title that captures the topic.

Rules:
- 3 to 6 words. No more.
- Title case ("Preposition Drills", not "preposition drills").
- No quotes, no period, no emoji.
- Be specific over generic ("IELTS Speaking Prep" beats "English Practice").
- If the user just said hi or asked something open-ended, fall back to "New Conversation".

Output ONLY the title text on a single line. Nothing else.`;

interface TitleArgs {
  userId: string;
  threadId: string;
}

/**
 * Generate + persist a title for the thread, but only if it doesn't
 * have one yet. Safe to call after every assistant turn — the no-op
 * branch is cheap (one DB read).
 *
 * Never throws. Errors logged + dropped because the chat reply has
 * already been streamed; a missing title is purely cosmetic.
 */
export async function maybeTitleCoachThread(args: TitleArgs): Promise<void> {
  const { userId, threadId } = args;

  // No-op if a title already exists. The drawer falls back to the
  // first message preview when title is null, so the user still
  // sees something useful in the meantime.
  let thread;
  try {
    thread = await getCoachThread(userId, threadId);
  } catch (err) {
    console.warn("[coach titler] failed to read thread:", err);
    return;
  }
  if (!thread) return;
  if (thread.title && thread.title.trim() && thread.title !== "New chat") return;

  // Pull the first ~4 turns. Usually that's user + coach + maybe a
  // follow-up. We need enough for the model to know what the topic is
  // but not so much that we waste tokens on a long thread.
  let turns;
  try {
    turns = await listRecentCoachTurns(threadId, 4);
  } catch (err) {
    console.warn("[coach titler] failed to read turns:", err);
    return;
  }
  const visible = turns.filter((t) => t.role !== "system");
  if (visible.length < 1) return;

  const transcript = visible
    .map((t) => `${t.role === "user" ? "User" : "Coach"}: ${t.content.replace(/\s+/g, " ").trim().slice(0, 600)}`)
    .join("\n");

  let raw = "";
  try {
    const model = await pickCoachChatModel();
    raw = await callAI(
      [{ role: "user", content: transcript }],
      SYSTEM_PROMPT,
      { maxTokens: 25, model },
    );
  } catch (err) {
    console.warn("[coach titler] LLM call failed:", err);
    return;
  }

  // Parse: take the first line, trim, strip outer quotes, cap at 80.
  const candidate = raw
    .split("\n")[0]
    ?.trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/[.!?,;:]+$/g, "")
    .slice(0, 80);
  if (!candidate || candidate.length < 2) return;

  try {
    await renameCoachThread(userId, threadId, candidate);
  } catch (err) {
    console.warn("[coach titler] persist failed:", err);
  }
}
