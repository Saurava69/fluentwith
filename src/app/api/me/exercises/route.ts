// GET /api/me/exercises  - queued/active exercises for the user
//
// Uses listQueuedExercisesWithFallback so the page is never empty: when
// the personalized queue is exhausted (or for new users with no recurring
// patterns yet), one curated starter drill is auto-inserted at the user's
// onboarded difficulty.
import { auth } from "@/lib/auth";
import { listQueuedExercisesWithFallback } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const exercises = await listQueuedExercisesWithFallback(session.user.id, 20);
  return Response.json({ exercises });
}
