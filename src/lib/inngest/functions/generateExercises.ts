// Inngest job: produce a targeted exercise for a recurring mistake pattern.
//
// Trigger: "personalization/recurring_mistake_detected"
//
// Steps:
//   1. Skip if a recent exercise (≤ 7 days) already targets this ruleKey.
//   2. Pull 5 most recent example spans for this ruleKey.
//   3. Call Haiku to generate the exercise (Zod-validated).
//   4. Insert into the exercises table.

import { and, desc, eq, sql } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { mistakes, users } from "@/lib/db/schema";
import { hasRecentExerciseForRules, insertExercise } from "@/lib/db/queries/exercises";
import { generateExerciseFor } from "@/lib/personalization/generateExercise";
import { getUserContext } from "@/lib/personalization/userContext";

export const generateExercises = inngest.createFunction(
  {
    id: "generate-exercises",
    retries: 2,
    // Don't pile up exercises if many ruleKeys recur in one session.
    concurrency: { limit: 3, key: "event.data.userId" },
  },
  { event: "personalization/recurring_mistake_detected" },
  async ({ event, step }) => {
    const { userId, ruleKey, category } = event.data;

    // 1. Skip if recent exercise exists.
    const recentExists = await step.run("recency-check", async () => {
      return await hasRecentExerciseForRules(userId, [ruleKey], 7);
    });
    if (recentExists) return { skipped: "recent-exists", ruleKey };

    // 2. Pull example spans + user's default difficulty.
    const examples = await step.run("load-examples", async () => {
      const rows = await db
        .select({ span: mistakes.span })
        .from(mistakes)
        .where(
          and(
            eq(mistakes.userId, userId),
            eq(mistakes.ruleKey, ruleKey),
            eq(mistakes.status, "active"),
          ),
        )
        .orderBy(desc(mistakes.createdAt))
        .limit(5);
      return rows.map((r) => r.span);
    });
    if (examples.length === 0) return { skipped: "no-examples", ruleKey };

    const difficulty = await step.run("load-difficulty", async () => {
      const rows = await db
        .select({ d: users.defaultDifficulty })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return rows[0]?.d ?? "intermediate";
    });

    // 3. Generate (with learner context for tailoring).
    const userContext = await step.run("load-user-context", async () => {
      return await getUserContext(userId);
    });
    const generated = await step.run("call-haiku", async () => {
      return await generateExerciseFor({ ruleKey, category, examples, difficulty, userContext });
    });

    // 4. Insert.
    const inserted = await step.run("insert", async () => {
      return await insertExercise({
        userId,
        type: generated.type,
        targetRuleKeys: [ruleKey],
        targetCategory: category as
          | "grammar" | "tense" | "preposition" | "article" | "subject_verb"
          | "word_choice" | "collocation" | "awkward_phrasing" | "filler"
          | "hedge" | "pronunciation" | "register" | "fluency",
        prompt: generated.prompt,
        payload: generated.payload as never,
        difficulty: generated.difficulty,
      });
    });

    return { exerciseId: inserted.id, ruleKey, type: generated.type };
  },
);

void sql; // keep import for future raw aggregation
