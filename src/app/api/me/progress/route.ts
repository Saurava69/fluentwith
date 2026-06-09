// GET /api/me/progress
//
// Single endpoint feeding the rebuilt /app/progress page. Bundles
// everything in one request so the page renders without N waterfalls:
//
//   - streak: current + longest consecutive days of activity
//   - cadence: per-day activity bitmap for the last 30 days
//   - byMode: session count per mode (last 30d) for the practice mix bar
//   - scoreTrend: overall score per session for the last 14 ENDED sessions
//                 (mixes conversational + reading reports - same shape)
//   - fixedRules: ruleKeys recently moved to status='fixed' (drill closeouts)
//
// All queries scoped by authenticated userId. Cache-Control inherits
// the /api/me/* private/no-store rule from next.config.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { db } from "@/lib/db/client";
import { analysisReports, exerciseAttempts, mistakes, practiceSessions, readingAttempts } from "@/lib/db/schema";
import { and, desc, eq, gte, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 3600_000;

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("read_user", { userId });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  const now = new Date();
  const since60 = new Date(now.getTime() - 60 * DAY_MS);
  const since30 = new Date(now.getTime() - 30 * DAY_MS);

  // ── Activity days (last 60d, used for streak + cadence) ────────────────
  const [sessionsByDay, attemptsByDay] = await Promise.all([
    db
      .select({ d: sql<string>`to_char(${practiceSessions.startedAt}::date, 'YYYY-MM-DD')` })
      .from(practiceSessions)
      .where(and(eq(practiceSessions.userId, userId), gte(practiceSessions.startedAt, since60)))
      .groupBy(sql`${practiceSessions.startedAt}::date`),
    db
      .select({ d: sql<string>`to_char(${exerciseAttempts.attemptedAt}::date, 'YYYY-MM-DD')` })
      .from(exerciseAttempts)
      .where(and(eq(exerciseAttempts.userId, userId), gte(exerciseAttempts.attemptedAt, since60)))
      .groupBy(sql`${exerciseAttempts.attemptedAt}::date`),
  ]);
  const activeDays = new Set([...sessionsByDay.map((r) => r.d), ...attemptsByDay.map((r) => r.d)]);

  // Streak: walk back from today.
  function ymd(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
  let current = 0;
  let cursor = new Date(now);
  while (activeDays.has(ymd(cursor))) {
    current++;
    cursor = new Date(cursor.getTime() - DAY_MS);
  }
  // Longest within the 60-day window.
  const sorted = Array.from(activeDays).sort();
  let longest = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const d of sorted) {
    const cur = new Date(d);
    if (prev && cur.getTime() - prev.getTime() === DAY_MS) run++;
    else run = 1;
    if (run > longest) longest = run;
    prev = cur;
  }

  // Cadence bitmap for the last 30 days, oldest-first.
  const cadence: { date: string; active: boolean }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY_MS);
    const key = ymd(d);
    cadence.push({ date: key, active: activeDays.has(key) });
  }
  const daysActiveLast30 = cadence.filter((c) => c.active).length;

  // ── Per-mode session counts (last 30d, ENDED only) ─────────────────────
  const byModeRows = await db
    .select({
      mode: practiceSessions.mode,
      count: sql<number>`count(*)::int`,
    })
    .from(practiceSessions)
    .where(
      and(
        eq(practiceSessions.userId, userId),
        gte(practiceSessions.startedAt, since30),
        sql`${practiceSessions.endedAt} IS NOT NULL`,
      ),
    )
    .groupBy(practiceSessions.mode);
  const byMode = byModeRows.map((r) => ({ mode: r.mode, count: r.count }));

  // ── Score trend (last 14 ENDED sessions, mixed conv + reading) ─────────
  // For each session we compute one overall = mean of its 5 scores. Mixing
  // is intentional - same 0-100 axis, even if the score names differ.
  // Returned newest-last so the chart x-axis reads left → right = older → newer.
  const convReports = await db
    .select({
      sessionId: practiceSessions.id,
      mode: practiceSessions.mode,
      endedAt: practiceSessions.endedAt,
      report: analysisReports.report,
    })
    .from(analysisReports)
    .innerJoin(practiceSessions, eq(analysisReports.sessionId, practiceSessions.id))
    .where(eq(practiceSessions.userId, userId))
    .orderBy(desc(practiceSessions.endedAt))
    .limit(14);
  const readRows = await db
    .select({
      sessionId: practiceSessions.id,
      mode: practiceSessions.mode,
      endedAt: practiceSessions.endedAt,
      report: readingAttempts.report,
    })
    .from(readingAttempts)
    .innerJoin(practiceSessions, eq(readingAttempts.sessionId, practiceSessions.id))
    .where(and(eq(practiceSessions.userId, userId), sql`${readingAttempts.report} IS NOT NULL`))
    .orderBy(desc(practiceSessions.endedAt))
    .limit(14);

  type Trend = { sessionId: string; mode: string; endedAt: string; overall: number };
  const merged: Trend[] = [];
  for (const r of convReports) {
    if (!r.endedAt) continue;
    const s = r.report.scores;
    const mean = (s.fluency + s.confidence + s.clarity + s.grammar + s.naturalness) / 5;
    merged.push({
      sessionId: r.sessionId,
      mode: r.mode,
      endedAt: r.endedAt.toISOString(),
      overall: Math.round(mean),
    });
  }
  for (const r of readRows) {
    if (!r.endedAt || !r.report) continue;
    const s = r.report.scores;
    const mean = (s.pace + s.accuracy + s.fluency + s.confidence + s.clarity) / 5;
    merged.push({
      sessionId: r.sessionId,
      mode: r.mode,
      endedAt: r.endedAt.toISOString(),
      overall: Math.round(mean),
    });
  }
  merged.sort((a, b) => (a.endedAt < b.endedAt ? -1 : a.endedAt > b.endedAt ? 1 : 0));
  const scoreTrend = merged.slice(-14); // newest-last

  // ── Fixed rules (recently closed-out recurring patterns) ───────────────
  // mistakes.status='fixed' is set by markRuleFixed when a drill returns
  // isCorrect=true. We celebrate up to 5 most-recent.
  const fixedRows = await db
    .select({
      ruleKey: mistakes.ruleKey,
      category: mistakes.category,
      span: mistakes.span,
      fixedAt: sql<Date>`max(${mistakes.createdAt})`,
    })
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), eq(mistakes.status, "fixed")))
    .groupBy(mistakes.ruleKey, mistakes.category, mistakes.span)
    .orderBy(sql`max(${mistakes.createdAt}) desc`)
    .limit(5);

  const fixedRules = fixedRows.map((r) => ({
    ruleKey: r.ruleKey,
    category: r.category,
    example: r.span,
    fixedAt: r.fixedAt instanceof Date ? r.fixedAt.toISOString() : new Date(r.fixedAt).toISOString(),
  }));

  return Response.json({
    streak: { current, longest },
    cadence,
    daysActiveLast30,
    byMode,
    scoreTrend,
    fixedRules,
  });
}
