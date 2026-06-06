// GET /api/me/exercises/history
//
// Returns the user's completed drills with their latest attempt — answer
// JSON, correctness flag, feedback, timestamp. Cached headers are
// inherited from the /api/me/* rule in next.config.ts (private, no-store).
//
// Powers /app/drills/history.

import { auth } from "@/lib/auth";
import { listCompletedExercisesWithAttempts } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const rows = await listCompletedExercisesWithAttempts(session.user.id, 50);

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
