// Typed query helpers for messages.
//
// All writes are wrapped in tiny helpers so we never leak the position-math
// (next position = max(position) + 1) into callers. Reads always order by
// position, never createdAt - clocks lie, position doesn't.
//
// SECURITY: every helper that touches a session takes `userId` and filters
// through practiceSessions.userId. Even if a caller forgets to verify
// ownership upstream, a foreign sessionId returns no rows. Defense in depth
// against a future regression that drops the upstream check.

import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { messages, practiceSessions } from "@/lib/db/schema";

export interface MessageRow {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  startedAt: Date;
  endedAt: Date;
  position: number;
}

/**
 * Subquery: ids of practiceSessions owned by `userId` whose id matches
 * `sessionId`. Used in WHERE clauses below so a foreign sessionId yields
 * zero rows even if no upstream ownership check ran.
 */
function ownedSessionIds(userId: string, sessionId: string) {
  return db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));
}

/**
 * Append a message at the next position. Atomic: uses Postgres MAX in a
 * subquery so two concurrent inserts can't collide on (sessionId, position).
 * The unique constraint on (sessionId, position) is the safety net.
 *
 * Requires `userId` and verifies session ownership before the insert. If the
 * session doesn't belong to this user, throws.
 */
export async function appendMessage(args: {
  userId: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  startedAt: Date;
  endedAt: Date;
}): Promise<MessageRow> {
  const { userId, sessionId, role, content, startedAt, endedAt } = args;
  if (!(await userOwnsSession(userId, sessionId))) {
    throw new Error("session not owned by user");
  }

  // Compute next position in the same insert via a subquery. Avoids a
  // separate SELECT MAX → race window.
  const [row] = await db
    .insert(messages)
    .values({
      sessionId,
      role,
      content,
      startedAt,
      endedAt,
      position: sql`COALESCE((SELECT MAX(${messages.position}) + 1 FROM ${messages} WHERE ${messages.sessionId} = ${sessionId}), 0)`,
    })
    .returning();
  return row as MessageRow;
}

/** All messages in a session, oldest first. Used by analyze + report views.
 *  Returns [] if the session doesn't belong to this user. */
export async function listMessages(userId: string, sessionId: string): Promise<MessageRow[]> {
  return (await db
    .select()
    .from(messages)
    .where(and(eq(messages.sessionId, sessionId), inArray(messages.sessionId, ownedSessionIds(userId, sessionId))))
    .orderBy(asc(messages.position))) as MessageRow[];
}

/**
 * Last N messages, oldest-first within the window. Used by /api/chat when
 * building the sliding window for the next turn. Returns [] if the session
 * doesn't belong to this user.
 *
 * Postgres doesn't have a native "select last N ordered ascending" - we do
 * `ORDER BY position DESC LIMIT N` then reverse on the client.
 */
export async function getRecentTurns(userId: string, sessionId: string, n: number): Promise<MessageRow[]> {
  const rows = (await db
    .select()
    .from(messages)
    .where(and(eq(messages.sessionId, sessionId), inArray(messages.sessionId, ownedSessionIds(userId, sessionId))))
    .orderBy(desc(messages.position))
    .limit(n)) as MessageRow[];
  return rows.reverse();
}

/** All messages with position < cutoff. Used by the memory-note builder
 *  to summarize the older half of the conversation. Returns [] if the
 *  session doesn't belong to this user. */
export async function getMessagesBefore(userId: string, sessionId: string, position: number): Promise<MessageRow[]> {
  return (await db
    .select()
    .from(messages)
    .where(and(
      eq(messages.sessionId, sessionId),
      sql`${messages.position} < ${position}`,
      inArray(messages.sessionId, ownedSessionIds(userId, sessionId)),
    ))
    .orderBy(asc(messages.position))) as MessageRow[];
}

/** Highest position currently in this session. Returns -1 if empty OR if
 *  the session doesn't belong to this user. */
export async function getMaxPosition(userId: string, sessionId: string): Promise<number> {
  const [row] = await db
    .select({ max: sql<number>`COALESCE(MAX(${messages.position}), -1)::int` })
    .from(messages)
    .where(and(eq(messages.sessionId, sessionId), inArray(messages.sessionId, ownedSessionIds(userId, sessionId))));
  return row?.max ?? -1;
}

/** Verify the session belongs to this user - caller must check before any
 *  message read/write. Returns true if the session exists and is owned. */
export async function userOwnsSession(userId: string, sessionId: string): Promise<boolean> {
  const rows = await db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

void gt; // keep import for future windowed queries
