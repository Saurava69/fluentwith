// GET /api/me/profile - latest profile snapshot
import { requireApiAuth } from "@/lib/requireApiAuth";
import { getProfileSnapshot } from "@/lib/db/queries/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const snap = await getProfileSnapshot(userId);
  return Response.json({ snapshot: snap });
}
