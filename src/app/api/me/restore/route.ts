// POST /api/me/restore - clear the soft-delete sentinel.
//
// Reachable only to a signed-in user whose users.deletedAt is set. The
// /account/restore page calls this when the user picks "Restore my account".
// On success, the user can navigate back into the app normally; the
// requireAuth deletion gate now passes through.

import { auth } from "@/lib/auth";
import { getDeletedAt, restoreUser } from "@/lib/db/queries/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // Only act when the row is actually pending deletion. Spurious calls
  // (UI bug, replay) return ok without touching anything.
  const deletedAt = await getDeletedAt(userId);
  if (!deletedAt) {
    return Response.json({ ok: true, alreadyActive: true });
  }
  await restoreUser(userId);
  return Response.json({ ok: true });
}
