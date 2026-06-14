// GET /api/saved-items/source-counts
//
// Returns true counts of the user's saved items split by source:
//   { total, web, wotd, video }
//
// Source classification mirrors SavedListClient's rowSource() helper:
//   web   = videoExternalId === "ext"   (extension save)
//   wotd  = clipId starts with "wotd:"  (word of the day)
//   video = everything else             (real video session)
//
// Split out from /api/saved-items because the saved-list page uses
// these counts for the source-tab badges and they need to reflect
// the user's full history, not the (capped-at-100) loaded window.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { countSavedBySource } from "@/lib/db/queries/savedItems";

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
  const counts = await countSavedBySource(userId);
  return Response.json(counts);
}
