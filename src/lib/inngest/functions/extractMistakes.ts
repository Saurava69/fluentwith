// Inngest job: extract Mistakes from a session's analysis report.
//
// Trigger: "session/analyzed" event (fired by /api/sessions/[id]/end and
// /api/sessions/[id]/analyze after a successful analyze).
//
// Steps:
//   1. Load the report from analysis_reports.
//   2. Batch-classify its annotatedTurns into ruleKeys via Haiku.
//   3. Insert one Mistake row per annotation.
//   4. Fire "personalization/recurring_mistake_detected" for any ruleKey that
//      now has ≥3 active mistakes for this user.

import { eq, and } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { analysisReports, mistakes, messages as messagesTable } from "@/lib/db/schema";
import { classifyAnnotations, categoryFromIssue } from "@/lib/personalization/classifyMistakes";
import { RULE_KEY_INDEX } from "@/lib/personalization/ruleKeys";
import { countActiveForRule } from "@/lib/db/queries/mistakes";
import type { TranscriptAnnotation } from "@/lib/schemas/analysis";

const RECURRING_THRESHOLD = 3;

export const extractMistakes = inngest.createFunction(
  { id: "extract-mistakes", retries: 2 },
  { event: "session/analyzed" },
  async ({ event, step }) => {
    const { sessionId, userId } = event.data;

    // 1. Load the report.
    const report = await step.run("load-report", async () => {
      const rows = await db
        .select({ report: analysisReports.report })
        .from(analysisReports)
        .where(eq(analysisReports.sessionId, sessionId))
        .limit(1);
      return rows[0]?.report ?? null;
    });
    if (!report) return { skipped: "no-report" };

    const annotations = report.annotatedTurns;
    if (annotations.length === 0) return { skipped: "no-annotations" };

    // 2. Classify into ruleKeys.
    const ruleKeys = await step.run("classify-annotations", async () => {
      return await classifyAnnotations(annotations);
    });

    // 3. Resolve message IDs by (sessionId, position) so each mistake links
    //    back to its turn for the report-detail UI.
    const turnIndices = Array.from(new Set(annotations.map((a) => a.turnIndex)));
    const messageRows = await step.run("load-message-ids", async () => {
      return await db
        .select({ id: messagesTable.id, position: messagesTable.position })
        .from(messagesTable)
        .where(eq(messagesTable.sessionId, sessionId));
    });
    const positionToId = new Map<number, string>();
    for (const m of messageRows) {
      if (turnIndices.includes(m.position)) positionToId.set(m.position, m.id);
    }

    // 4. Build mistake rows.
    const rows = annotations.map((a: TranscriptAnnotation, i: number) => {
      const ruleKey = ruleKeys[i] ?? "word_choice.other";
      const taxon = RULE_KEY_INDEX[ruleKey];
      const category = (taxon?.category ?? categoryFromIssue(a.issue)) as
        | "grammar"
        | "tense"
        | "preposition"
        | "article"
        | "subject_verb"
        | "word_choice"
        | "collocation"
        | "awkward_phrasing"
        | "filler"
        | "hedge"
        | "pronunciation"
        | "register"
        | "fluency";
      return {
        userId,
        sessionId,
        messageId: positionToId.get(a.turnIndex) ?? null,
        turnIndex: a.turnIndex,
        category,
        ruleKey,
        span: a.span,
        correction: a.better,
        explanation: a.why,
        confidence: "0.8",
        status: "active" as const,
      };
    });

    await step.run("insert-mistakes", async () => {
      if (rows.length === 0) return;
      await db.insert(mistakes).values(rows);
    });

    // 5. Detect newly-recurring rules. Fire one event per rule that crossed
    //    the threshold this round; downstream `detectRecurring` decides
    //    whether to spawn an exercise.
    const distinctRules = Array.from(new Set(rows.map((r) => r.ruleKey)));
    const recurring: { ruleKey: string; category: string; count: number }[] = [];
    for (const ruleKey of distinctRules) {
      const count = await step.run(`count-${ruleKey}`, async () => {
        return await countActiveForRule(userId, ruleKey);
      });
      if (count >= RECURRING_THRESHOLD) {
        const example = rows.find((r) => r.ruleKey === ruleKey);
        if (example) {
          recurring.push({ ruleKey, category: example.category, count });
        }
      }
    }
    if (recurring.length > 0) {
      await step.sendEvent(
        "fanout-recurring",
        recurring.map((r) => ({
          name: "personalization/recurring_mistake_detected" as const,
          data: { userId, ruleKey: r.ruleKey, category: r.category, count: r.count },
        })),
      );
    }

    // Also kick off a profile refresh - cheap, idempotent.
    await step.sendEvent("kick-profile-refresh", {
      name: "profile/refresh",
      data: { userId },
    });

    return { inserted: rows.length, recurring: recurring.length };
  },
);

void and; // kept import for future ownership joins
