// Inngest job: extract Mistakes from a reading session's report.
//
// Trigger: "reading/analyzed" event (fired by /api/sessions/[id]/end-reading
// after the deterministic + LLM scoring run finishes).
//
// Steps:
//   1. Load the reading_attempts row (has wordMatches + pronunciationHints).
//   2. Use extractReadingMistakes() to classify substitutions into
//      pronunciation.* rule keys.
//   3. Insert one Mistake row per classification.
//   4. Fire "personalization/recurring_mistake_detected" for any ruleKey
//      that now has ≥3 active mistakes for this user (same threshold the
//      conversational pipeline uses, so the count aggregates across modes).
//   5. Kick a profile refresh.

import { eq } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { mistakes, readingAttempts } from "@/lib/db/schema";
import { extractReadingMistakes } from "@/lib/personalization/extractReadingMistakes";
import { countActiveForRule } from "@/lib/db/queries/mistakes";

const RECURRING_THRESHOLD = 3;

export const extractReadingMistakesFn = inngest.createFunction(
  { id: "extract-reading-mistakes", retries: 2 },
  { event: "reading/analyzed" },
  async ({ event, step }) => {
    const { sessionId, userId } = event.data;

    // 1. Load the attempt row.
    const attempt = await step.run("load-attempt", async () => {
      const rows = await db
        .select({ report: readingAttempts.report })
        .from(readingAttempts)
        .where(eq(readingAttempts.sessionId, sessionId))
        .limit(1);
      return rows[0]?.report ?? null;
    });
    if (!attempt) return { skipped: "no-attempt" };

    const wordMatches = attempt.wordMatches ?? [];
    const hints = attempt.pronunciationHints ?? [];
    if (wordMatches.length === 0) return { skipped: "no-word-matches" };

    // 2. Classify substitutions into pronunciation.* rule keys.
    const extracted = await step.run("classify", async () => {
      return await extractReadingMistakes({ wordMatches, hints });
    });
    if (extracted.length === 0) return { skipped: "no-substitutions" };

    // 3. Insert mistake rows. Confidence = 0.7 (slightly below conversational
    //    annotations because reading subs can be STT noise too).
    await step.run("insert-mistakes", async () => {
      await db.insert(mistakes).values(
        extracted.map((m) => ({
          userId,
          sessionId,
          messageId: null,
          turnIndex: null,
          category: "pronunciation" as const,
          ruleKey: m.ruleKey,
          span: m.span,
          correction: m.correction,
          explanation: m.explanation,
          confidence: "0.7",
          status: "active" as const,
        })),
      );
    });

    // 4. Threshold check: any ruleKey now at ≥3? Fan out to existing
    //    exercise generator (it doesn't care which mode the mistakes came
    //    from — the rule-key taxonomy is shared).
    const distinctRules = Array.from(new Set(extracted.map((m) => m.ruleKey)));
    const recurring: { ruleKey: string; count: number }[] = [];
    for (const ruleKey of distinctRules) {
      const count = await step.run(`count-${ruleKey}`, async () => {
        return await countActiveForRule(userId, ruleKey);
      });
      if (count >= RECURRING_THRESHOLD) {
        recurring.push({ ruleKey, count });
      }
    }
    if (recurring.length > 0) {
      await step.sendEvent(
        "fanout-recurring",
        recurring.map((r) => ({
          name: "personalization/recurring_mistake_detected" as const,
          data: { userId, ruleKey: r.ruleKey, category: "pronunciation", count: r.count },
        })),
      );
    }

    // 5. Kick a profile refresh — cheap, idempotent.
    await step.sendEvent("kick-profile-refresh", {
      name: "profile/refresh",
      data: { userId },
    });

    return { inserted: extracted.length, recurring: recurring.length };
  },
);
