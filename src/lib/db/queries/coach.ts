// Typed query helpers for coach_sessions (= "threads") + coach_messages.
//
// As of the multi_thread_coach migration, a user can have N coach
// threads. Soft-delete via deletedAt; nightly cron hard-purges.
// Durable memory facts moved to src/lib/db/queries/coachMemory.ts —
// they're keyed by userId, not threadId, so a fresh thread still sees
// the coach's accumulated knowledge of the user.

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { coachMessages, coachSessions } from "@/lib/db/schema";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

export type CoachSessionRow = typeof coachSessions.$inferSelect;
export type CoachMessageRow = typeof coachMessages.$inferSelect;
export type CoachRole = "user" | "assistant" | "system";

// ─── Thread CRUD ───────────────────────────────────────────────────────

/**
 * Create a new coach thread for the user. Title starts null; the
 * fire-and-forget titler in src/lib/coach/threadTitler.ts fills it
 * after the first user message.
 */
export async function createCoachThread(userId: string): Promise<CoachSessionRow> {
  const [row] = await db
    .insert(coachSessions)
    .values({ userId })
    .returning();
  if (!row) throw new Error("createCoachThread: insert returned no row");
  return row;
}

/** Summary shape for the drawer. Heavier reads (turn counts, etc.)
 *  are deferred to the active-thread page load. */
export interface CoachThreadSummary {
  id: string;
  title: string | null;
  startedAt: Date;
  /** ISO of the most recent message in this thread, used for the
   *  drawer's date-grouping (Today / Yesterday / This week / Earlier).
   *  Null when the thread is empty (just-created, no message yet). */
  lastMessageAt: Date | null;
  /** First ~120 chars of the most recent message — preview line under
   *  the title in the drawer. Null when empty. */
  preview: string | null;
}

/**
 * List the user's non-deleted threads, newest first. The "newest"
 * order uses GREATEST(coach_sessions.started_at, last_message.ended_at)
 * so threads bubble up when they receive a new message.
 */
export async function listCoachThreads(userId: string): Promise<CoachThreadSummary[]> {
  // Subquery: latest message timestamp per session. We type the
  // column as `string` because Postgres returns aggregate timestamps
  // from MAX() as ISO-ish strings through `pg`'s default codec —
  // Drizzle won't coerce them through the `timestamp` mapper because
  // it doesn't know they came from a real timestamp column. Cast to
  // a Date in JS-land below.
  const lastMsg = db.$with("last_msg").as(
    db
      .select({
        sessionId: coachMessages.sessionId,
        endedAt: sql<string>`MAX(${coachMessages.endedAt})`.as("ended_at"),
      })
      .from(coachMessages)
      .groupBy(coachMessages.sessionId),
  );

  const rows = await db
    .with(lastMsg)
    .select({
      id: coachSessions.id,
      title: coachSessions.title,
      startedAt: coachSessions.startedAt,
      lastMessageAt: lastMsg.endedAt,
    })
    .from(coachSessions)
    .leftJoin(lastMsg, eq(lastMsg.sessionId, coachSessions.id))
    .where(and(
      eq(coachSessions.userId, userId),
      isNull(coachSessions.deletedAt),
    ))
    .orderBy(desc(sql`COALESCE(${lastMsg.endedAt}, ${coachSessions.startedAt})`));

  if (rows.length === 0) return [];

  // Pull the most recent message preview per thread in one go. We
  // pick a "user" role row when available (more representative of
  // what the conversation is about than the assistant's reply).
  // Cheap: bounded by len(rows) which is bounded by user thread count.
  const previews = new Map<string, string>();
  await Promise.all(rows.map(async (r) => {
    const [m] = await db
      .select({ content: coachMessages.content, role: coachMessages.role })
      .from(coachMessages)
      .where(and(
        eq(coachMessages.sessionId, r.id),
        sql`${coachMessages.role} <> 'system'`,
      ))
      .orderBy(desc(coachMessages.position))
      .limit(1);
    if (m) previews.set(r.id, m.content.replace(/\s+/g, " ").trim().slice(0, 120));
  }));

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    startedAt: r.startedAt,
    // r.lastMessageAt is a string when populated (see subquery cast)
    // or null when the thread has no messages yet. Normalize to a
    // real Date so callers can format it without runtime checks.
    lastMessageAt: r.lastMessageAt ? new Date(r.lastMessageAt) : null,
    preview: previews.get(r.id) ?? null,
  }));
}

/**
 * Fetch a single thread, scoped to the user. Returns null if the
 * thread doesn't exist, belongs to a different user, or has been
 * soft-deleted. Routes use this to gate access.
 */
export async function getCoachThread(
  userId: string,
  threadId: string,
): Promise<CoachSessionRow | null> {
  const [row] = await db
    .select()
    .from(coachSessions)
    .where(and(
      eq(coachSessions.id, threadId),
      eq(coachSessions.userId, userId),
      isNull(coachSessions.deletedAt),
    ))
    .limit(1);
  return row ?? null;
}

/**
 * Most recent non-deleted thread for the user. Used by /app/coach
 * (no threadId) to redirect into the active conversation. Returns
 * null when the user has zero non-deleted threads — caller handles
 * the "create one on the fly" case.
 */
export async function getMostRecentCoachThread(userId: string): Promise<CoachSessionRow | null> {
  const [row] = await db
    .select()
    .from(coachSessions)
    .where(and(
      eq(coachSessions.userId, userId),
      isNull(coachSessions.deletedAt),
    ))
    .orderBy(desc(coachSessions.startedAt))
    .limit(1);
  return row ?? null;
}

/**
 * Update a thread's title. Caller validates ownership via getCoachThread
 * first (we don't want a missing-row UPDATE to silently no-op when the
 * caller passed someone else's id). Trimmed; max 80 chars.
 */
export async function renameCoachThread(
  userId: string,
  threadId: string,
  title: string,
): Promise<void> {
  const trimmed = title.trim().slice(0, 80);
  if (!trimmed) return;
  await db
    .update(coachSessions)
    .set({ title: trimmed })
    .where(and(
      eq(coachSessions.id, threadId),
      eq(coachSessions.userId, userId),
      isNull(coachSessions.deletedAt),
    ));
}

/**
 * Soft-delete a thread. Sets deletedAt; the row stays in the DB so a
 * mistaken delete is still recoverable until the nightly purge cron
 * runs (24h grace).
 */
export async function softDeleteCoachThread(
  userId: string,
  threadId: string,
): Promise<void> {
  await db
    .update(coachSessions)
    .set({ deletedAt: new Date() })
    .where(and(
      eq(coachSessions.id, threadId),
      eq(coachSessions.userId, userId),
    ));
}

// ─── Message CRUD ──────────────────────────────────────────────────────

interface AppendArgs {
  sessionId: string;
  role: CoachRole;
  content: string;
  toolCalls?: CoachToolCall[];
  startedAt?: Date;
  endedAt?: Date;
}

/**
 * Append a turn to coach_messages. Computes the next position from a
 * count() so concurrent appends never collide on the unique index
 * (the index will reject any race; we surface the duplicate-key error
 * as a 409 in the route handler).
 */
export async function appendCoachMessage(args: AppendArgs): Promise<CoachMessageRow> {
  const { sessionId, role, content, toolCalls, startedAt, endedAt } = args;
  const now = new Date();
  // Read current max position. The unique index on (sessionId, position)
  // protects us against races; we don't need a transaction here because
  // the worst case is a duplicate-key error the caller can retry.
  const [{ next }] = await db
    .select({ next: sql<number>`COALESCE(MAX(${coachMessages.position}), -1) + 1` })
    .from(coachMessages)
    .where(eq(coachMessages.sessionId, sessionId));
  const [row] = await db
    .insert(coachMessages)
    .values({
      sessionId,
      role,
      content,
      toolCalls: toolCalls ?? null,
      startedAt: startedAt ?? now,
      endedAt: endedAt ?? now,
      position: next,
    })
    .returning();
  if (!row) throw new Error("appendCoachMessage: insert returned no row");
  return row;
}

/**
 * Pull the last `limit` turns of a coach session in chronological
 * order. Used to feed the sliding-window into the chat handler.
 */
export async function listRecentCoachTurns(
  sessionId: string,
  limit: number,
): Promise<CoachMessageRow[]> {
  const rows = await db
    .select()
    .from(coachMessages)
    .where(eq(coachMessages.sessionId, sessionId))
    .orderBy(desc(coachMessages.position))
    .limit(limit);
  // Re-sort ascending so the model sees the conversation in time order.
  return rows.reverse();
}

/**
 * Total number of turns in a coach session.
 */
export async function countCoachTurns(sessionId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(coachMessages)
    .where(eq(coachMessages.sessionId, sessionId));
  return row?.n ?? 0;
}

/**
 * Pull the OLDER half of a coach session for the memory-note
 * summarizer. Returns turns whose position < cutoff in chronological
 * order. Mirrors the practice-side `getMessagesBeforePosition` helper.
 */
export async function getCoachMessagesBeforePosition(
  sessionId: string,
  cutoff: number,
): Promise<CoachMessageRow[]> {
  return await db
    .select()
    .from(coachMessages)
    .where(and(
      eq(coachMessages.sessionId, sessionId),
      sql`${coachMessages.position} < ${cutoff}`,
    ))
    .orderBy(asc(coachMessages.position));
}

/**
 * Persist the cached memory note + the position up to which it covers.
 */
export async function setCoachMemoryNote(
  sessionId: string,
  memoryNote: string,
  untilPosition: number,
): Promise<void> {
  await db
    .update(coachSessions)
    .set({ memoryNote, memoryNoteUntilPosition: untilPosition })
    .where(eq(coachSessions.id, sessionId));
}

/**
 * Update a single existing coach_message row's tool_calls payload.
 */
export async function updateCoachMessageToolCalls(
  messageId: string,
  toolCalls: CoachToolCall[],
): Promise<void> {
  await db
    .update(coachMessages)
    .set({ toolCalls })
    .where(eq(coachMessages.id, messageId));
}

/**
 * Lookup a single coach_message by id, scoped to a userId by joining
 * through coach_sessions. Defends against a malformed client passing
 * another user's messageId to /api/coach/action.
 */
export async function getCoachMessageForUser(
  userId: string,
  messageId: string,
): Promise<CoachMessageRow | null> {
  const [row] = await db
    .select({
      id: coachMessages.id,
      sessionId: coachMessages.sessionId,
      role: coachMessages.role,
      content: coachMessages.content,
      toolCalls: coachMessages.toolCalls,
      startedAt: coachMessages.startedAt,
      endedAt: coachMessages.endedAt,
      position: coachMessages.position,
    })
    .from(coachMessages)
    .innerJoin(coachSessions, eq(coachSessions.id, coachMessages.sessionId))
    .where(and(
      eq(coachMessages.id, messageId),
      eq(coachSessions.userId, userId),
    ))
    .limit(1);
  return row ?? null;
}

/**
 * Hook called by Inngest jobs (post-session analyze, exercise complete)
 * when user-data changes meaningfully. Touches every non-deleted thread
 * for the user — we don't know which one they'll open next; on the
 * next chat turn the route reads sessionRow.lastDataRefreshAt to decide
 * whether to re-fetch its lean signals.
 */
export async function touchLastDataRefreshAt(userId: string): Promise<void> {
  try {
    await db
      .update(coachSessions)
      .set({ lastDataRefreshAt: new Date() })
      .where(and(
        eq(coachSessions.userId, userId),
        isNull(coachSessions.deletedAt),
      ));
  } catch (err) {
    console.warn("[coach] touchLastDataRefreshAt failed (non-fatal):", err);
  }
}

/**
 * True if this user has ever exchanged a message with the coach in
 * any of their threads. Used by the Home dashboard's coach intro
 * nudge to suppress itself for returning coach users.
 */
export async function userHasCoachActivity(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(coachMessages)
    .innerJoin(coachSessions, eq(coachSessions.id, coachMessages.sessionId))
    .where(eq(coachSessions.userId, userId))
    .limit(1);
  return (row?.n ?? 0) > 0;
}
