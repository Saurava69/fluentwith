// Inngest job: decide whether a recurring mistake warrants a NEW exercise.
//
// Trigger: "personalization/recurring_mistake_detected" (fanned out by
// extractMistakes when a ruleKey crosses threshold).
//
// This function ONLY does the recency check. If the user already has a recent
// exercise targeting this ruleKey, we skip. Otherwise the generator function
// (registered on the same event with a higher priority via concurrency) does
// the LLM work.
//
// Implementation note: Inngest can have multiple functions on one event. The
// generator below shares the trigger; this function is just an early
// short-circuit that *cancels* the pipeline by re-throwing if a recent
// exercise exists. To keep things simple and observable we instead use a
// single combined "decide-and-generate" path in generateExercises.ts.
//
// We're keeping this file as a NoOp stub for now in case we want a separate
// preflight step later (e.g. respect user-set "skip drills" preference).

import { inngest } from "../client";

export const detectRecurring = inngest.createFunction(
  { id: "detect-recurring-noop", retries: 0 },
  { event: "personalization/recurring_mistake_detected" },
  async ({ event }) => {
    // Generator is the canonical handler; this fires for telemetry only.
    return { observed: event.data.ruleKey };
  },
);
