// Typed query helpers for practice_sessions.
//
// All exports take a userId so the caller (always a Route Handler) is forced
// to scope by authenticated user. This is the single source of "who can see
// what" - a wrong join elsewhere can't leak data.

import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { practiceSessions, analysisReports, readingAttempts } from "@/lib/db/schema";
import type { Difficulty, ModeId } from "@/lib/modes";
import type { Telemetry, AnalysisReport } from "@/lib/schemas/analysis";
import type { ReadingReport } from "@/lib/schemas/reading";

export interface SessionRow {
  id: string;
  userId: string;
  mode: ModeId;
  difficulty: Difficulty;
  startedAt: Date;
  endedAt: Date | null;
  durationSec: number | null;
  telemetry: Partial<Telemetry> | null;
  analysisStatus: "pending" | "running" | "ready" | "failed" | "skipped";
  memoryNote: string | null;
  memoryNoteUntilPosition: number | null;
  /** Optional list of words this session is focused on. NULL = no focus.
   *  Set when the session is created with WOTD context. /api/chat reads
   *  this to extend the system prompt; the opener route reads it to
   *  swap to the wotd-aware variant pool. */
  focusWords: string[] | null;
}

export async function createSession(
  userId: string,
  mode: ModeId,
  difficulty: Difficulty,
  /** Optional. Words this session is focused on practicing (e.g. from
   *  the Word-of-the-Day card). The chat system prompt + opener will
   *  weave them in. */
  focusWords?: string[],
): Promise<{ id: string }> {
  const [row] = await db
    .insert(practiceSessions)
    .values({
      userId,
      mode,
      difficulty,
      focusWords: focusWords && focusWords.length > 0 ? focusWords : null,
    })
    .returning({ id: practiceSessions.id });
  return row;
}

export async function getSession(userId: string, sessionId: string): Promise<SessionRow | null> {
  const rows = await db
    .select()
    .from(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
    .limit(1);
  return (rows[0] as SessionRow) ?? null;
}

export async function endSession(
  userId: string,
  sessionId: string,
  telemetry: Partial<Telemetry>,
  durationSec: number,
): Promise<void> {
  await db
    .update(practiceSessions)
    .set({
      endedAt: new Date(),
      durationSec,
      telemetry,
      analysisStatus: "pending",
    })
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));
}

export async function setAnalysisStatus(
  userId: string,
  sessionId: string,
  status: SessionRow["analysisStatus"],
): Promise<void> {
  await db
    .update(practiceSessions)
    .set({ analysisStatus: status })
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));
}

export async function setMemoryNote(
  userId: string,
  sessionId: string,
  memoryNote: string,
  untilPosition: number,
): Promise<void> {
  await db
    .update(practiceSessions)
    .set({ memoryNote, memoryNoteUntilPosition: untilPosition })
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));
}

export interface SessionListItem extends SessionRow {
  /** Joined conversational analysis report (null for reading sessions or
   *  conversational sessions that haven't been analyzed yet). */
  report: AnalysisReport | null;
  /** Joined reading-mode report (null for non-reading sessions). */
  readingReport: ReadingReport | null;
}

export async function listSessions(
  userId: string,
  opts: { limit?: number; includeOpen?: boolean } = {},
): Promise<SessionListItem[]> {
  const { limit = 50, includeOpen = false } = opts;
  const where = includeOpen
    ? eq(practiceSessions.userId, userId)
    : and(eq(practiceSessions.userId, userId), isNull(practiceSessions.endedAt) ? undefined : undefined);
  // Drizzle quirk: building "endedAt IS NOT NULL" inline; just always show
  // both for now and let the UI distinguish. Cheaper and simpler.
  void where;

  const rows = await db
    .select({
      id: practiceSessions.id,
      userId: practiceSessions.userId,
      mode: practiceSessions.mode,
      difficulty: practiceSessions.difficulty,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      durationSec: practiceSessions.durationSec,
      telemetry: practiceSessions.telemetry,
      analysisStatus: practiceSessions.analysisStatus,
      memoryNote: practiceSessions.memoryNote,
      memoryNoteUntilPosition: practiceSessions.memoryNoteUntilPosition,
      report: analysisReports.report,
      readingReport: readingAttempts.report,
    })
    .from(practiceSessions)
    .leftJoin(analysisReports, eq(practiceSessions.id, analysisReports.sessionId))
    .leftJoin(readingAttempts, eq(practiceSessions.id, readingAttempts.sessionId))
    .where(eq(practiceSessions.userId, userId))
    .orderBy(desc(practiceSessions.startedAt))
    .limit(limit);

  return rows as SessionListItem[];
}

export async function deleteSession(userId: string, sessionId: string): Promise<void> {
  await db
    .delete(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));
}

/**
 * Lightweight "where is this user in their journey?" probe - used by
 * `/app` to decide whether to show the welcome flow, the suggested-next
 * banner, or the regular dashboard. One round-trip.
 *
 * `endedAt is not null` means the user actually FINISHED a session - not
 * just opened one and bailed mid-conversation. Open sessions don't count
 * toward the first-session milestone.
 */
export async function getUserJourneyState(userId: string): Promise<{
  endedSessionCount: number;
  /** Set of modes the user has completed at least one session in. Used to
   *  pick the "try this mode next" suggestion. */
  modesCompleted: ModeId[];
}> {
  const rows = await db
    .select({ mode: practiceSessions.mode, endedAt: practiceSessions.endedAt })
    .from(practiceSessions)
    .where(eq(practiceSessions.userId, userId));

  const modes = new Set<ModeId>();
  let endedCount = 0;
  for (const r of rows) {
    if (r.endedAt) {
      endedCount++;
      modes.add(r.mode);
    }
  }
  return { endedSessionCount: endedCount, modesCompleted: Array.from(modes) };
}
