// Typed query helpers for mistakes.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { mistakes } from "@/lib/db/schema";

export type MistakeRow = typeof mistakes.$inferSelect;
export type NewMistake = typeof mistakes.$inferInsert;

export async function insertMistakes(rows: NewMistake[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(mistakes).values(rows);
}

/** All active mistakes for a user, newest first. Powers /progress and the
 *  recurring-pattern detector. */
export async function listActiveMistakes(userId: string, limit = 200): Promise<MistakeRow[]> {
  return await db
    .select()
    .from(mistakes)
    .where(and(eq(mistakes.userId, userId), eq(mistakes.status, "active")))
    .orderBy(desc(mistakes.createdAt))
    .limit(limit);
}

export interface RuleKeyAggregate {
  ruleKey: string;
  category: string;
  count: number;
  /** Most recent example span the user actually said. */
  example: string;
  /** Most recent createdAt for this ruleKey. */
  lastSeenAt: Date;
}

/**
 * Group active mistakes by ruleKey for a user. Returns rows ordered by count
 * desc. Used by detectRecurring + the profile snapshot job.
 */
export async function aggregateActiveByRule(
  userId: string,
  sinceDays = 30,
): Promise<RuleKeyAggregate[]> {
  const sinceDate = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      ruleKey: mistakes.ruleKey,
      category: mistakes.category,
      count: sql<number>`count(*)::int`,
      example: sql<string>`(array_agg(${mistakes.span} ORDER BY ${mistakes.createdAt} DESC))[1]`,
      lastSeenAt: sql<Date>`max(${mistakes.createdAt})`,
    })
    .from(mistakes)
    .where(
      and(
        eq(mistakes.userId, userId),
        eq(mistakes.status, "active"),
        gte(mistakes.createdAt, sinceDate),
      ),
    )
    .groupBy(mistakes.ruleKey, mistakes.category)
    .orderBy(sql`count(*) desc`);

  return rows;
}

/**
 * Mark all active mistakes with this ruleKey as fixed for a user. Used by the
 * exercise-attempt scorer when the user demonstrates the rule was internalized.
 */
export async function markRuleFixed(userId: string, ruleKey: string): Promise<void> {
  await db
    .update(mistakes)
    .set({ status: "fixed" })
    .where(
      and(
        eq(mistakes.userId, userId),
        eq(mistakes.ruleKey, ruleKey),
        eq(mistakes.status, "active"),
      ),
    );
}

/** Just the count — fast existence/threshold check. */
export async function countActiveForRule(userId: string, ruleKey: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(mistakes)
    .where(
      and(
        eq(mistakes.userId, userId),
        eq(mistakes.ruleKey, ruleKey),
        eq(mistakes.status, "active"),
      ),
    );
  return row?.count ?? 0;
}
