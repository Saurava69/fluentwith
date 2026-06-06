// Inngest job: rebuild profile_snapshot for a user.
//
// Triggers:
//   - "profile/refresh" event (fired after each session)
//   - Daily cron at 02:00 UTC for batch refresh of all active users
//
// Steps:
//   1. Aggregate active mistakes by ruleKey (last 30 days).
//   2. Compute trends per category (improving / stable / regressing).
//   3. Pull the latest analysis report's scores for level estimation —
//      from BOTH conversational analysis_reports AND reading_attempts,
//      since either mode produces a 5-score report. Without this, a
//      reading-only user has no scoreMean and thus a null CEFR.
//   4. Build a 1-paragraph brief via Haiku.
//   5. Upsert profile_snapshots.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { analysisReports, mistakes, practiceSessions, readingAttempts, users } from "@/lib/db/schema";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";
import { upsertProfileSnapshot } from "@/lib/db/queries/profile";
import { buildBrief, estimateCefr } from "@/lib/personalization/brief";
import { RULE_KEY_INDEX } from "@/lib/personalization/ruleKeys";
import type { Scores } from "@/lib/schemas/analysis";
import type { TopMistake } from "@/lib/db/schema/personalization";

async function refreshFor(userId: string) {
  // Top mistakes — use aggregate query (last 30 days, active).
  const aggregates = await aggregateActiveByRule(userId, 30);
  const topMistakes: TopMistake[] = aggregates.slice(0, 5).map((a) => ({
    ruleKey: a.ruleKey,
    category: a.category,
    count: a.count,
    example: a.example,
  }));

  // Trends per category: compare last 14d count to previous 14d.
  const now = new Date();
  const d14 = new Date(now.getTime() - 14 * 24 * 3600_000);
  const d28 = new Date(now.getTime() - 28 * 24 * 3600_000);

  const recent = await db
    .select({
      category: mistakes.category,
      count: sql<number>`count(*)::int`,
    })
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), gte(mistakes.createdAt, d14)))
    .groupBy(mistakes.category);
  const earlier = await db
    .select({
      category: mistakes.category,
      count: sql<number>`count(*)::int`,
    })
    .from(mistakes)
    .where(
      and(
        eq(mistakes.userId, userId),
        gte(mistakes.createdAt, d28),
        sql`${mistakes.createdAt} < ${d14}`,
      ),
    )
    .groupBy(mistakes.category);

  const recentByCat = Object.fromEntries(recent.map((r) => [r.category, r.count]));
  const earlierByCat = Object.fromEntries(earlier.map((r) => [r.category, r.count]));
  const allCats = new Set([...Object.keys(recentByCat), ...Object.keys(earlierByCat)]);
  const trends: Record<string, "improving" | "stable" | "regressing"> = {};
  for (const cat of allCats) {
    const r = recentByCat[cat] ?? 0;
    const e = earlierByCat[cat] ?? 0;
    const delta = r - e;
    if (delta <= -2) trends[cat] = "improving";
    else if (delta >= 2) trends[cat] = "regressing";
    else trends[cat] = "stable";
  }

  // Latest scores for CEFR estimation. Pull BOTH conversational and reading
  // reports — both produce a 5-score report (different score names, but
  // each 0-100 and meaningful as an aggregate). We take the most recent 3
  // overall, regardless of which mode they came from, and average each
  // report's 5 scores into a single overall, then average those.
  const recentConvReports = await db
    .select({
      report: analysisReports.report,
      createdAt: analysisReports.createdAt,
    })
    .from(analysisReports)
    .innerJoin(practiceSessions, eq(analysisReports.sessionId, practiceSessions.id))
    .where(eq(practiceSessions.userId, userId))
    .orderBy(desc(analysisReports.createdAt))
    .limit(3);

  const recentReadingReports = await db
    .select({
      report: readingAttempts.report,
      createdAt: readingAttempts.createdAt,
    })
    .from(readingAttempts)
    .innerJoin(practiceSessions, eq(readingAttempts.sessionId, practiceSessions.id))
    .where(and(eq(practiceSessions.userId, userId), sql`${readingAttempts.report} IS NOT NULL`))
    .orderBy(desc(readingAttempts.createdAt))
    .limit(3);

  // Merge + sort by createdAt desc, take the 3 newest across both modes.
  type MixedReport = { overallMean: number; createdAt: Date; convScores: Scores | null };
  const mixed: MixedReport[] = [];
  for (const r of recentConvReports) {
    const s = r.report.scores;
    const mean = (s.fluency + s.confidence + s.clarity + s.grammar + s.naturalness) / 5;
    mixed.push({ overallMean: mean, createdAt: r.createdAt, convScores: s });
  }
  for (const r of recentReadingReports) {
    if (!r.report) continue;
    const s = r.report.scores;
    const mean = (s.pace + s.accuracy + s.fluency + s.confidence + s.clarity) / 5;
    // Reading reports don't carry conversational scores; we don't promote
    // them into recentScores so the brief builder still sees its own shape.
    mixed.push({ overallMean: mean, createdAt: r.createdAt, convScores: null });
  }
  mixed.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const top3 = mixed.slice(0, 3);

  let scoreMean = 0;
  let recentScores: Scores | null = null;
  if (top3.length > 0) {
    scoreMean = top3.reduce((sum, r) => sum + r.overallMean, 0) / top3.length;
    // Prefer the most recent CONVERSATIONAL scores for the brief shape;
    // if the user is reading-only, the brief gets null and falls back to
    // its goal/level-based template.
    recentScores = top3.find((r) => r.convScores !== null)?.convScores ?? null;
  }

  // Pull primary goal.
  const userRow = await db
    .select({ primaryGoal: users.primaryGoal })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const primaryGoal = userRow[0]?.primaryGoal ?? null;

  // Vocab unique ratio from latest session telemetry.
  const latestSession = await db
    .select({ telemetry: practiceSessions.telemetry })
    .from(practiceSessions)
    .where(eq(practiceSessions.userId, userId))
    .orderBy(desc(practiceSessions.startedAt))
    .limit(1);
  const vocabUniqueRatio = latestSession[0]?.telemetry?.vocabUniqueRatio ?? null;

  const estimatedLevel = estimateCefr({ scoreMean, vocabUniqueRatio });

  const brief = await buildBrief({
    estimatedLevel,
    topMistakes,
    primaryGoal,
    recentScores,
  });

  await upsertProfileSnapshot({
    userId,
    estimatedLevel,
    topMistakes,
    trends,
    brief,
  });

  return { topMistakes: topMistakes.length, estimatedLevel };
}

// On-demand: triggered after sessions, attempts, etc.
export const refreshProfile = inngest.createFunction(
  { id: "refresh-profile", retries: 2 },
  { event: "profile/refresh" },
  async ({ event, step }) => {
    const userId = event.data.userId;
    return await step.run("refresh", () => refreshFor(userId));
  },
);

// Daily cron: refresh every user with activity in the last 7 days.
export const refreshProfileNightly = inngest.createFunction(
  { id: "refresh-profile-nightly", retries: 1 },
  { cron: "0 2 * * *" },
  async ({ step }) => {
    const since = new Date(Date.now() - 7 * 24 * 3600_000);
    const activeUsers = await step.run("list-active", async () => {
      const rows = await db
        .selectDistinct({ userId: practiceSessions.userId })
        .from(practiceSessions)
        .where(gte(practiceSessions.startedAt, since));
      return rows.map((r) => r.userId);
    });

    for (const userId of activeUsers) {
      await step.run(`refresh-${userId}`, () => refreshFor(userId));
    }
    return { refreshed: activeUsers.length };
  },
);

void RULE_KEY_INDEX; // keep import for future per-rule trend explanations
