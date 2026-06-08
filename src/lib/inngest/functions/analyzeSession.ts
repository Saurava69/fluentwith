// Inngest job: run the heavy analyze pipeline for a session.
//
// Trigger: "session/analyze-requested" event, fired by:
//   - /api/sessions/[id]/end       (immediately after the user clicks "End")
//   - /api/sessions/[id]/analyze   (the report page's Retry button)
//
// Why this exists: runAnalyzeFor calls Sonnet with up to 14k output
// tokens which can take 2-4 minutes. Vercel's Hobby plan caps function
// duration at 60 seconds, so we can't wait for that synchronously.
// Inngest functions can run for hours, so this is the right home.
//
// Steps:
//   1. setAnalysisStatus="running" (idempotent - usually already set
//      by the route that fired the event, but defensive in case the
//      route was killed before that write committed)
//   2. runAnalyzeFor (the long bit - Inngest will retry once if it errors)
//   3. setAnalysisStatus to "ready" / "failed" / "skipped"
//   4. On "ready", fire "session/analyzed" so the existing extractMistakes
//      → detectRecurring → generateExercises chain kicks off

import { inngest } from "../client";
import { setAnalysisStatus } from "@/lib/db/queries/sessions";
import { runAnalyzeFor } from "@/lib/analyze/runAnalyze";
import { touchLastDataRefreshAt } from "@/lib/db/queries/coach";

export const analyzeSession = inngest.createFunction(
  {
    id: "analyze-session",
    // One retry on failure. The analyze pipeline is mostly deterministic
    // but the LLM call can transiently 5xx; a single retry catches that.
    // More than one retry would compound cost on truly broken sessions.
    retries: 1,
  },
  { event: "session/analyze-requested" },
  async ({ event, step }) => {
    const { sessionId, userId, mode } = event.data;

    // Defensive: make sure status is "running". The triggering route
    // sets this, but if the route's write got killed before the event
    // dispatch (or if this function gets retried), this keeps the UI
    // accurate.
    await step.run("mark-running", async () => {
      await setAnalysisStatus(userId, sessionId, "running");
    });

    // The heavy bit. Each Inngest step has its own retry boundary, so
    // a flaky LLM call doesn't tear down the whole function - just
    // this step retries.
    const result = await step.run("analyze", async () => {
      return await runAnalyzeFor(userId, sessionId);
    });

    await step.run("mark-final-status", async () => {
      await setAnalysisStatus(userId, sessionId, result.status);
    });

    if (result.status === "ready") {
      // Hand off to the existing extractMistakes → recurring → exercises
      // pipeline. step.sendEvent uses Inngest's idempotency keys so this
      // event won't get sent twice on retry.
      await step.sendEvent("fan-out-analyzed", {
        name: "session/analyzed",
        data: { sessionId, userId, mode },
      });

      // Tell the coach its signals may be stale. Best-effort; a
      // failed touch just means the coach uses slightly-old data
      // until the user does something else that touches it. No-op
      // if the user has never opened the coach (the row doesn't
      // exist yet).
      await step.run("touch-coach", async () => {
        await touchLastDataRefreshAt(userId);
      });
    }

    return { sessionId, status: result.status };
  },
);
