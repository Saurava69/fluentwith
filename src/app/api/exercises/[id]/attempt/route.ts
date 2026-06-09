// POST /api/exercises/[id]/attempt
//
// Body shape depends on exercise type:
//   fill_blank / vocab_swap: { answers: string[] }
//   rewrite:                 { rewrite: string }
//   scenario_prompt:         { transcript: string }
//
// Server scores the attempt, persists the row, marks the exercise completed,
// and (if isCorrect) marks the targeted ruleKey as fixed in the user's
// mistakes - closing the loop.

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import {
  getExercise,
  markCompleted,
  recordAttempt,
} from "@/lib/db/queries/exercises";
import { markRuleFixed } from "@/lib/db/queries/mistakes";
import { touchLastDataRefreshAt } from "@/lib/db/queries/coach";
import { scoreAttempt } from "@/lib/personalization/scoreAttempt";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const { id: exerciseId } = await ctx.params;

  // `sessions` bucket — each attempt scores via Haiku/Sonnet and may
  // dispatch profile-refresh Inngest jobs. Roughly the same scale as a
  // practice session (real users do 1-5/day).
  const rl = await rateLimit("sessions", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const exercise = await getExercise(userId, exerciseId);
  if (!exercise) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  if (exercise.status === "completed") {
    return Response.json({ error: "already completed" }, { status: 409 });
  }

  const score = await scoreAttempt({
    type: exercise.type,
    payload: exercise.payload,
    response: body,
    userId,
  });

  await recordAttempt({
    exerciseId,
    userId,
    response: body,
    isCorrect: score.isCorrect,
    feedback: score.feedback,
  });
  await markCompleted(userId, exerciseId);

  // Loop close: mark targeted ruleKeys as fixed if the attempt was correct.
  if (score.isCorrect === true) {
    for (const ruleKey of exercise.targetRuleKeys) {
      await markRuleFixed(userId, ruleKey);
    }
    // Refresh profile snapshot so the chat agent picks up the new state.
    await inngest.send({ name: "profile/refresh", data: { userId } });
  }

  // Tell the coach its signals may be stale (best-effort, no-op if
  // the user hasn't opened the coach yet).
  await touchLastDataRefreshAt(userId);

  return Response.json({
    isCorrect: score.isCorrect,
    feedback: score.feedback,
  });
}
