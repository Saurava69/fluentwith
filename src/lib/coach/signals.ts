// Lean per-turn signal builder for the coach.
//
// Returns a small bundle (~30-50 tokens worth) that gets injected into
// the system prompt every turn. The FULL data (full mistake list, full
// saved-items list, full session reports) is fetched on-demand via the
// `get_data` action — this module only captures the at-a-glance
// dashboard signals.
//
// Caches per-request via React's `cache()` so multiple call sites in
// the same chat turn don't re-query.

import { cache } from "react";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { practiceSessions, exerciseAttempts } from "@/lib/db/schema";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";
import { countDueForReview, countSavedByKind } from "@/lib/db/queries/savedItems";
import { getUserJourneyState } from "@/lib/db/queries/sessions";

export interface UserSignals {
  /** Consecutive days with at least one practice session OR exercise attempt. */
  streakDays: number;
  /** Saved items currently due for SRS review. */
  dueReviewCount: number;
  /** Total saved words (across all kinds). */
  savedWordCount: number;
  /** Total ENDED practice sessions. */
  sessionsCount: number;
  /** Up to 3 top active rule keys, formatted as "category/ruleKey" so
   *  the model has enough hint to identify the pattern (e.g.
   *  "grammar/subject_verb_agreement"). */
  topRulePatterns: string[];
}

/** Compute the user's current streak in days. Mirrors the logic in
 *  /api/me/streak/route.ts but without the HTTP wrapper, so the coach
 *  can call it inline.
 *
 *  Activity days = practice sessions started OR exercise attempts.
 *  Today counts even with no activity yet (streak doesn't reset until
 *  yesterday becomes a gap day). */
async function computeStreakDays(userId: string): Promise<number> {
  // Pull last 60 days of activity dates as YYYY-MM-DD strings (server
  // local time; matches how /api/me/streak does it). 60 days is plenty
  // of headroom for typical users.
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000);
  const [sessionsByDay, attemptsByDay] = await Promise.all([
    db
      .select({ d: sql<string>`to_char(${practiceSessions.startedAt}::date, 'YYYY-MM-DD')` })
      .from(practiceSessions)
      .where(and(
        eq(practiceSessions.userId, userId),
        gte(practiceSessions.startedAt, since),
      ))
      .groupBy(sql`${practiceSessions.startedAt}::date`),
    db
      .select({ d: sql<string>`to_char(${exerciseAttempts.attemptedAt}::date, 'YYYY-MM-DD')` })
      .from(exerciseAttempts)
      .where(and(
        eq(exerciseAttempts.userId, userId),
        gte(exerciseAttempts.attemptedAt, since),
      ))
      .groupBy(sql`${exerciseAttempts.attemptedAt}::date`),
  ]);
  const days = new Set([
    ...sessionsByDay.map((r) => r.d),
    ...attemptsByDay.map((r) => r.d),
  ]);

  // Walk backward from today. The first gap (other than today)
  // ends the streak.
  let current = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const key = toDateStr(cursor);
    if (days.has(key)) {
      current++;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // No activity today — fine, look at yesterday.
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return current;
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Per-request memoized signal gather. Calling this multiple times
 *  inside a single chat turn dedupes to a single set of DB queries. */
export const gatherUserSignals = cache(async (userId: string): Promise<UserSignals> => {
  const [streakDays, dueReviewCount, savedCounts, journey, ruleAgg] = await Promise.all([
    computeStreakDays(userId),
    countDueForReview(userId),
    countSavedByKind(userId),
    getUserJourneyState(userId),
    aggregateActiveByRule(userId, 30 /* sinceDays */),
  ]);

  return {
    streakDays,
    dueReviewCount,
    savedWordCount: savedCounts.total,
    sessionsCount: journey.endedSessionCount,
    // Top 3 rule patterns by count. Format "category/ruleKey" so the
    // model has enough info to anchor without us shipping the
    // entire mistake list. The model can use get_data for full data.
    topRulePatterns: ruleAgg
      .slice(0, 3)
      .map((r) => `${r.category}/${r.ruleKey}`),
  };
});
