// Typed query helpers for practice_sessions.
//
// All exports take a userId so the caller (always a Route Handler) is forced
// to scope by authenticated user. This is the single source of "who can see
// what" - a wrong join elsewhere can't leak data.

import { and, desc, eq, lt, ne, sql } from "drizzle-orm";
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

/** Lightweight projection of `getSession` for routes that only need to
 *  verify ownership + read mode/status fields. Skips the heavy JSONB
 *  columns (`telemetry`, `memoryNote`, `focusWords`). Use this for
 *  ownership/status checks; use `getSession` only when the caller
 *  actually reads `telemetry`, `memoryNote`, `memoryNoteUntilPosition`,
 *  or `focusWords`. */
export async function getSessionHead(
  userId: string,
  sessionId: string,
): Promise<Pick<SessionRow, "id" | "userId" | "mode" | "difficulty" | "startedAt" | "endedAt" | "durationSec" | "analysisStatus"> | null> {
  const [row] = await db
    .select({
      id: practiceSessions.id,
      userId: practiceSessions.userId,
      mode: practiceSessions.mode,
      difficulty: practiceSessions.difficulty,
      startedAt: practiceSessions.startedAt,
      endedAt: practiceSessions.endedAt,
      durationSec: practiceSessions.durationSec,
      analysisStatus: practiceSessions.analysisStatus,
    })
    .from(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
    .limit(1);
  return row ?? null;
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
  opts: { limit?: number; cursor?: Date | null; fields?: "full" | "summary" } = {},
): Promise<SessionListItem[]> {
  // Cursor pagination on `started_at DESC`. The cursor is the
  // `startedAt` of the LAST row of the previous page; the next
  // page is `WHERE started_at < cursor`. Using `lt` (strict) is
  // safe because `practice_sessions.started_at` has microsecond
  // precision via `defaultNow()` and is essentially never tied
  // between two rows for the same user. The `(user_id, started_at)`
  // composite index covers both the predicate and the ordering, so
  // each page is a clean index range scan.
  //
  // `fields`:
  //   "full"    — returns the complete AnalysisReport / ReadingReport
  //               JSONB on each row. Used by the coach when it needs
  //               improvements + vocabUpgrades to build flashcards.
  //   "summary" — returns just `{ scores }` for each report (the only
  //               field the History page actually reads). Materially
  //               cheaper: a row's serialized AnalysisReport can be
  //               4–8 KB; the scores-only projection is ~80 bytes.
  //               Default for new callers; existing coach call site
  //               passes "full" explicitly.
  const { limit = 20, cursor = null, fields = "summary" } = opts;

  // We project the JSONB column subset using `report -> 'scores'`
  // when `fields === "summary"`, which Postgres resolves with a
  // sub-second scalar extract. The full-row select returns the
  // entire report blob and lets the coach action read every field.
  const reportExpr = fields === "summary"
    ? sql<AnalysisReport | null>`CASE WHEN ${analysisReports.report} IS NULL THEN NULL ELSE jsonb_build_object('scores', ${analysisReports.report}->'scores') END`
    : analysisReports.report;
  const readingReportExpr = fields === "summary"
    ? sql<ReadingReport | null>`CASE WHEN ${readingAttempts.report} IS NULL THEN NULL ELSE jsonb_build_object('scores', ${readingAttempts.report}->'scores') END`
    : readingAttempts.report;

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
      report: reportExpr,
      readingReport: readingReportExpr,
    })
    .from(practiceSessions)
    .leftJoin(analysisReports, eq(practiceSessions.id, analysisReports.sessionId))
    .leftJoin(readingAttempts, eq(practiceSessions.id, readingAttempts.sessionId))
    // Exclude video sessions from history for now. Video has its own
    // shape (captions snapshot, replay flow) and the history list is
    // tuned for chat + reading. Hide them at the query level so the
    // sparkline, mode chips, and stats above the list all stay
    // consistent with the rendered rows. When video gets a proper
    // history surface, remove this filter from here AND from
    // getUserSessionStats (kept in sync).
    .where(and(
      eq(practiceSessions.userId, userId),
      ne(practiceSessions.mode, "video"),
      cursor ? lt(practiceSessions.startedAt, cursor) : undefined,
    ))
    .orderBy(desc(practiceSessions.startedAt))
    .limit(limit);

  return rows as SessionListItem[];
}

/**
 * Aggregate stats for the History page hero — total session count,
 * total minutes spent, and number of distinct modes tried. Computed
 * in SQL across the full (non-video) history so the values are
 * stable regardless of how many rows the paginated list has loaded.
 *
 * Mirrors `listSessions`'s scope: video sessions are excluded because
 * they currently don't appear in History (see PR comment in
 * `listSessions` above). When video joins History, drop the video
 * filter from both places at once.
 */
export async function getUserSessionStats(userId: string): Promise<{
  sessions: number;
  totalSec: number;
  modesUsed: number;
}> {
  const [row] = await db
    .select({
      sessions: sql<number>`COUNT(*)::int`,
      // COALESCE so a brand-new user with no sessions returns 0, not null.
      totalSec: sql<number>`COALESCE(SUM(${practiceSessions.durationSec}), 0)::int`,
      modesUsed: sql<number>`COUNT(DISTINCT ${practiceSessions.mode})::int`,
    })
    .from(practiceSessions)
    .where(and(
      eq(practiceSessions.userId, userId),
      ne(practiceSessions.mode, "video"),
    ));
  return {
    sessions: row?.sessions ?? 0,
    totalSec: row?.totalSec ?? 0,
    modesUsed: row?.modesUsed ?? 0,
  };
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
 *
 * Implementation: pushes the count + distinct-modes aggregate into a
 * single SQL expression instead of fetching every row and filtering in
 * JS. The previous version scanned the full per-user session set on
 * every /app load and every coach turn (via gatherUserSignals) — a
 * power user with hundreds of sessions paid the cost on every page.
 * The new version is O(1) result rows regardless of session count;
 * the indexed (user_id, started_at) covers the predicate.
 */
export async function getUserJourneyState(userId: string): Promise<{
  endedSessionCount: number;
  /** Set of modes the user has completed at least one session in. Used to
   *  pick the "try this mode next" suggestion. */
  modesCompleted: ModeId[];
}> {
  // COALESCE on the array_agg so an empty result (no ended sessions)
  // returns [] rather than [null]. We cast `mode` to text inside the
  // aggregate because practiceSessions.mode is a Postgres enum and
  // ARRAY[]::text[] won't unify with mode[]; coercing each element to
  // text gives a clean text[] both branches of the COALESCE agree on.
  // The ::int cast on the count is because pg's COUNT returns bigint,
  // which the node-postgres driver hands back as a string — keeping
  // it a number keeps the call sites simple.
  const [row] = await db
    .select({
      endedCount: sql<number>`COUNT(*) FILTER (WHERE ${practiceSessions.endedAt} IS NOT NULL)::int`,
      modes: sql<ModeId[]>`COALESCE(ARRAY_AGG(DISTINCT ${practiceSessions.mode}::text) FILTER (WHERE ${practiceSessions.endedAt} IS NOT NULL), ARRAY[]::text[])`,
    })
    .from(practiceSessions)
    .where(eq(practiceSessions.userId, userId));

  return {
    endedSessionCount: row?.endedCount ?? 0,
    modesCompleted: row?.modes ?? [],
  };
}
