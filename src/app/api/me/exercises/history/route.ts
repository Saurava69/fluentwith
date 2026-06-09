// GET /api/me/exercises/history
//
// Returns the user's completed drills with their latest attempt - answer
// JSON, correctness flag, feedback, timestamp. Cached headers are
// inherited from the /api/me/* rule in next.config.ts (private, no-store).
//
// Powers /app/drills/history.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { listCompletedExercisesWithAttempts } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("read_user", { userId });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  const rows = await listCompletedExercisesWithAttempts(userId, 50);

  // Flatten + ISO-stringify timestamps for the client. Don't ship the
  // server-side Date objects; JSON.stringify works but is brittle when
  // the client deserializes.
  const history = rows.map(({ exercise, attempt }) => ({
    id: exercise.id,
    type: exercise.type,
    prompt: exercise.prompt,
    payload: exercise.payload,
    difficulty: exercise.difficulty,
    targetCategory: exercise.targetCategory,
    targetRuleKeys: exercise.targetRuleKeys,
    completedAt: (exercise.surfacedAt ?? exercise.createdAt).toISOString(),
    attempt: attempt
      ? {
        response: attempt.response,
        isCorrect: attempt.isCorrect,
        feedback: attempt.feedback,
        attemptedAt: attempt.attemptedAt.toISOString(),
      }
      : null,
  }));

  return Response.json({ history });
}
