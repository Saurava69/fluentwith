// Inngest job: run the reading analyze pipeline for a reading session.
//
// Trigger: "reading/analyze-requested" event, fired by
// /api/sessions/[id]/end-reading immediately after the user finishes
// reading a passage.
//
// Why this exists: same reason as analyzeSession.ts — keep AI work out
// of the HTTP request path. runReadingAnalyze does a Haiku call (600
// output tokens, typically 3-8s), which is fine on Vercel today but
// (a) gives no headroom for Groq slow paths, and (b) blocks future
// heavier pronunciation models. Moving it to Inngest fixes both with
// zero downside — the route still returns instantly, the user still
// sees a loading state on the report page, and Inngest handles
// retries on flaky LLM calls.
//
// The event payload is intentionally small (just IDs + numbers). The
// large blobs — transcript, passage text, telemetry — are read back
// from the database here in step 1, since events should be small per
// Inngest's guidance.
//
// Steps:
//   1. Load: stub reading_attempts row (has the transcript) + the
//      practice_sessions row (has the telemetry).
//   2. Look up the passage by id.
//   3. Run runReadingAnalyze (the Haiku call lives here).
//   4. Upsert the report into reading_attempts.
//   5. setAnalysisStatus = "ready" / "failed".
//   6. On success, fire "reading/analyzed" so the existing
//      extractReadingMistakes → recurring → exercises chain runs.

import { and, eq } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { practiceSessions, readingAttempts } from "@/lib/db/schema";
import { setAnalysisStatus } from "@/lib/db/queries/sessions";
import { runReadingAnalyze } from "@/lib/reading/runReadingAnalyze";
import { getPassage } from "@/lib/reading/passages";

export const analyzeReading = inngest.createFunction(
  {
    id: "analyze-reading",
    retries: 1, // single retry; LLM calls can transiently 5xx
  },
  { event: "reading/analyze-requested" },
  async ({ event, step }) => {
    const { sessionId, userId, passageId, targetWpm, durationSec } = event.data;

    // ── 1. Load inputs from DB ──────────────────────────────────────────
    const inputs = await step.run("load-inputs", async () => {
      const [attempt, sessionRow] = await Promise.all([
        db
          .select({ transcript: readingAttempts.transcript })
          .from(readingAttempts)
          .where(eq(readingAttempts.sessionId, sessionId))
          .limit(1)
          .then((r) => r[0] ?? null),
        db
          .select({ telemetry: practiceSessions.telemetry })
          .from(practiceSessions)
          .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
          .limit(1)
          .then((r) => r[0] ?? null),
      ]);
      return { attempt, sessionRow };
    });

    if (!inputs.attempt) {
      // The route should have inserted a stub before firing the event.
      // If we get here, something went wrong — mark failed and bail.
      await step.run("mark-failed-missing-stub", async () => {
        await setAnalysisStatus(userId, sessionId, "failed");
      });
      return { skipped: "no-attempt-stub" };
    }
    if (!inputs.sessionRow?.telemetry) {
      await step.run("mark-failed-no-telemetry", async () => {
        await setAnalysisStatus(userId, sessionId, "failed");
      });
      return { skipped: "no-telemetry" };
    }

    const passage = getPassage(passageId);
    if (!passage) {
      await step.run("mark-failed-no-passage", async () => {
        await setAnalysisStatus(userId, sessionId, "failed");
      });
      return { skipped: "passage-not-found" };
    }

    const transcript = inputs.attempt.transcript;
    const telemetry = inputs.sessionRow.telemetry;

    // ── 2. The actual AI work ───────────────────────────────────────────
    // Wrapped in step.run so a flaky LLM call can be retried on its own,
    // not the whole function.
    const report = await step.run("run-reading-analyze", async () => {
      return await runReadingAnalyze({
        targetText: passage.text,
        transcript,
        targetWpm,
        durationSec,
        telemetry: {
          pitchStdDev: telemetry.pitchStdDev,
          rmsStdDev: telemetry.rmsStdDev,
          intraTurnPauseCount: telemetry.intraTurnPauseCount,
          fillers: telemetry.fillers,
        },
        userId,
      });
    });

    // ── 3. Persist the report onto the existing stub row ───────────────
    await step.run("persist-report", async () => {
      await db
        .update(readingAttempts)
        .set({ report, createdAt: new Date() })
        .where(eq(readingAttempts.sessionId, sessionId));
    });

    await step.run("mark-ready", async () => {
      await setAnalysisStatus(userId, sessionId, "ready");
    });

    // ── 4. Fan out to the existing reading-mistake extraction pipeline ─
    await step.sendEvent("fan-out-reading-analyzed", {
      name: "reading/analyzed",
      data: { sessionId, userId },
    });

    return { sessionId, status: "ready" };
  },
);
