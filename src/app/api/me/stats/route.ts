// GET /api/me/stats
//
// Aggregate session stats for the History page hero — total session
// count, total minutes spent, and number of distinct modes tried.
// Computed in SQL across the user's full (non-video) session history
// so the hero numbers are stable regardless of how many rows the
// paginated list below has loaded.
//
// Split out from /api/me/sessions because the previous version
// computed these client-side from the (capped-at-50) session list,
// which gave wrong totals for any user with more sessions than that.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { getUserSessionStats } from "@/lib/db/queries/sessions";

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
  const stats = await getUserSessionStats(userId);
  return Response.json(stats);
}
