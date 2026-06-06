// Typed query helpers for exercises and exercise_attempts.

import { and, arrayOverlaps, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { exerciseAttempts, exercises, users } from "@/lib/db/schema";
import type { ExercisePayload } from "@/lib/db/schema/exercises";
import { pickStarterForDifficulty } from "@/lib/personalization/starterDrills";

export type ExerciseRow = typeof exercises.$inferSelect;
export type NewExercise = typeof exercises.$inferInsert;
export type ExerciseAttemptRow = typeof exerciseAttempts.$inferSelect;

export async function insertExercise(row: NewExercise): Promise<{ id: string }> {
  const [out] = await db.insert(exercises).values(row).returning({ id: exercises.id });
  return out;
}

/** Queued exercises, newest first. Used internally by Inngest jobs that
 *  legitimately need to tell whether a personalized queue exists. The
 *  user-facing entry point is `listQueuedExercisesWithFallback` below,
 *  which guarantees at least one drill always available. */
export async function listQueuedExercises(userId: string, limit = 20): Promise<ExerciseRow[]> {
  return await db
    .select()
    .from(exercises)
    .where(
      and(
        eq(exercises.userId, userId),
        inArray(exercises.status, ["queued", "active"]),
      ),
    )
    .orderBy(desc(exercises.createdAt))
    .limit(limit);
}

/**
 * Same as `listQueuedExercises` but with an "always at least one drill"
 * guarantee. When the personalized queue is empty (no recurring patterns
 * yet, or the user just cleared every queued drill), we insert ONE starter
 * drill from the curated library at the user's onboarded difficulty and
 * return it so the page never renders an empty state.
 *
 * The starter is a real `exercises` row - same shape, same dismiss/
 * complete/score paths - so downstream code (history, attempt scoring,
 * recurring-mistake closeout) doesn't need a special case. The only
 * difference: starters have `targetRuleKeys: []` and `targetCategory: null`,
 * which the UI uses to render a "Warm-up" chip instead of category badges.
 *
 * De-dupe: starters this user has SEEN recently (any status - queued,
 * completed, dismissed, in the last 30 days) are excluded from the
 * candidate pool, so the same starter doesn't loop back-to-back. If the
 * pool is exhausted at the user's level, we fall back to the first
 * starter at that level rather than returning empty (better than dead
 * end UX).
 *
 * Idempotency: between the empty-check and the insert, a parallel call
 * could insert too. We accept this: at worst the user sees two starters,
 * which is fine and self-heals (next call returns both, eventually one
 * gets completed). Not worth a transaction lock.
 */
export async function listQueuedExercisesWithFallback(
  userId: string,
  limit = 20,
): Promise<ExerciseRow[]> {
  const queue = await listQueuedExercises(userId, limit);
  if (queue.length > 0) return queue;

  // Empty queue. Look up the user's onboarded difficulty (drives starter
  // selection) and the prompts of starters they've seen in the last
  // 30 days (drives de-dupe).
  const since30 = new Date(Date.now() - 30 * 24 * 3600_000);
  const [userRow, recentStarters] = await Promise.all([
    db
      .select({ defaultDifficulty: users.defaultDifficulty })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db
      .select({ prompt: exercises.prompt })
      .from(exercises)
      .where(
        and(
          eq(exercises.userId, userId),
          // Starters have no rule keys - that's how we tell them apart
          // from personalization-pipeline drills.
          sql`array_length(${exercises.targetRuleKeys}, 1) IS NULL`,
          gte(exercises.createdAt, since30),
        ),
      ),
  ]);

  const difficulty = userRow[0]?.defaultDifficulty ?? "intermediate";
  const recentPrompts = recentStarters.map((r) => r.prompt);
  const starter = pickStarterForDifficulty(difficulty, recentPrompts);

  // Insert as a real exercise row. NOT awaited inside a transaction -
  // see the idempotency note above.
  const [inserted] = await db
    .insert(exercises)
    .values({
      userId,
      type: starter.type,
      // Empty array signals "starter / warm-up" to the UI and to the
      // closeout logic (no rule key to mark fixed).
      targetRuleKeys: [],
      targetCategory: null,
      prompt: starter.prompt,
      payload: starter.payload,
      difficulty: starter.difficulty,
      status: "queued",
    })
    .returning();

  return [inserted];
}

export async function getExercise(userId: string, exerciseId: string): Promise<ExerciseRow | null> {
  const rows = await db
    .select()
    .from(exercises)
    .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

/** Has this user already received an exercise targeting any of these
 *  ruleKeys in the last `days` days? Prevents spamming the same rule. */
export async function hasRecentExerciseForRules(
  userId: string,
  ruleKeys: string[],
  days = 7,
): Promise<boolean> {
  if (ruleKeys.length === 0) return false;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(exercises)
    .where(
      and(
        eq(exercises.userId, userId),
        gte(exercises.createdAt, since),
        arrayOverlaps(exercises.targetRuleKeys, ruleKeys),
      ),
    );
  return (row?.count ?? 0) > 0;
}

/** Mark an exercise as surfaced (rendered to the user) - scoped to the
 *  owning user so a foreign exerciseId is a no-op. */
export async function markSurfaced(userId: string, exerciseId: string): Promise<void> {
  await db
    .update(exercises)
    .set({ surfacedAt: new Date(), status: "active" })
    .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)));
}

/** Mark an exercise as completed - scoped to the owning user so a foreign
 *  exerciseId is a no-op. Defense in depth on top of the route's existing
 *  getExercise(userId, id) check. */
export async function markCompleted(userId: string, exerciseId: string): Promise<void> {
  await db
    .update(exercises)
    .set({ status: "completed" })
    .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)));
}

export async function dismissExercise(userId: string, exerciseId: string): Promise<void> {
  await db
    .update(exercises)
    .set({ status: "dismissed" })
    .where(and(eq(exercises.id, exerciseId), eq(exercises.userId, userId)));
}

// ─── Attempts ──────────────────────────────────────────────────────────────

export async function recordAttempt(row: {
  exerciseId: string;
  userId: string;
  response: unknown;
  isCorrect: boolean | null;
  feedback: string | null;
}): Promise<{ id: string }> {
  const [out] = await db
    .insert(exerciseAttempts)
    .values(row)
    .returning({ id: exerciseAttempts.id });
  return out;
}

export async function listAttempts(userId: string, exerciseId: string): Promise<ExerciseAttemptRow[]> {
  return await db
    .select()
    .from(exerciseAttempts)
    .where(and(eq(exerciseAttempts.userId, userId), eq(exerciseAttempts.exerciseId, exerciseId)))
    .orderBy(desc(exerciseAttempts.attemptedAt));
}

/**
 * History feed for /app/drills/history. Returns every completed exercise
 * for this user, newest-first, paired with its most recent attempt (each
 * exercise can only be attempted once today, but the type leaves room for
 * retry support later). Capped at `limit` rows so the page renders fast
 * even for power users with hundreds of completions.
 *
 * One DB round-trip: pull completed exercises, then a single `inArray`
 * query for attempts. Map by exerciseId at the application layer.
 */
export interface CompletedExerciseWithAttempt {
  exercise: ExerciseRow;
  attempt: ExerciseAttemptRow | null;
}

export async function listCompletedExercisesWithAttempts(
  userId: string,
  limit = 50,
): Promise<CompletedExerciseWithAttempt[]> {
  const completedExercises = await db
    .select()
    .from(exercises)
    .where(and(eq(exercises.userId, userId), eq(exercises.status, "completed")))
    .orderBy(desc(exercises.createdAt))
    .limit(limit);

  if (completedExercises.length === 0) return [];

  const exerciseIds = completedExercises.map((e) => e.id);
  const attempts = await db
    .select()
    .from(exerciseAttempts)
    .where(and(eq(exerciseAttempts.userId, userId), inArray(exerciseAttempts.exerciseId, exerciseIds)))
    .orderBy(desc(exerciseAttempts.attemptedAt));

  // Index latest attempt per exercise. The `desc` order above means the
  // first time we see a given exerciseId is its newest attempt.
  const latestAttemptByExercise = new Map<string, ExerciseAttemptRow>();
  for (const a of attempts) {
    if (!latestAttemptByExercise.has(a.exerciseId)) {
      latestAttemptByExercise.set(a.exerciseId, a);
    }
  }

  return completedExercises.map((ex) => ({
    exercise: ex,
    attempt: latestAttemptByExercise.get(ex.id) ?? null,
  }));
}

// Re-export the payload type for convenience.
export type { ExercisePayload };
