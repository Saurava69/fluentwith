// DELETE /api/saved-items/[id]
//
// Removes a saved item. userId-scoped via removeSavedItem() in queries -
// callers can never delete another user's row, regardless of what id they
// pass. We don't 404 when the row is missing (or belongs to someone else)
// because that would leak information about which ids exist; we just
// return ok: true. The client UI is optimistic anyway.

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { removeSavedItem } from "@/lib/db/queries/savedItems";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const limit = await rateLimit("vocab", { userId, ip: getRequestIp(req) });
  if (!limit.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: limit.retryAfterMs },
      { status: 429 },
    );
  }

  const { id } = await ctx.params;
  if (!id || id.length > 64) {
    return Response.json({ error: "invalid id" }, { status: 400 });
  }

  try {
    await removeSavedItem(userId, id);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[saved-items] DELETE failed:", e);
    return Response.json({ error: "delete failed" }, { status: 500 });
  }
}
