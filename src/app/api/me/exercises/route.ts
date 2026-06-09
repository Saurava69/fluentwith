// GET /api/me/exercises  - queued/active exercises for the user
//
// Uses listQueuedExercisesWithFallback so the page is never empty: when
// the personalized queue is exhausted (or for new users with no recurring
// patterns yet), one curated starter drill is auto-inserted at the user's
// onboarded difficulty.
import { requireApiAuth } from "@/lib/requireApiAuth";
import { listQueuedExercisesWithFallback } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const exercises = await listQueuedExercisesWithFallback(userId, 20);
  return Response.json({ exercises });
}
