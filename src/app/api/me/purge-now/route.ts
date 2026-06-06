// POST /api/me/purge-now - immediately hard-delete the user instead of
// waiting 30 days for the cron.
//
// The schema cascade wipes every domain table referencing users.id. After
// this returns, the user's session cookie is invalidated by signOut and
// re-signing-in with the same Google ID will create a brand-new user row.
// Used by the "Permanently delete now" button on /account/restore.
//
// Guard: only runs when the user IS pending deletion (deletedAt set). A
// signed-in active user calling this directly would essentially nuke their
// own account with one POST - we don't want that path. The proper "delete
// my active account" flow lives at DELETE /api/me which sets the sentinel
// + signs out, giving a 30-day grace period.

import { auth, signOut } from "@/lib/auth";
import { getDeletedAt, purgeUserNow } from "@/lib/db/queries/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const deletedAt = await getDeletedAt(userId);
  if (!deletedAt) {
    // Caller is an active user who hasn't requested deletion. Refuse -
    // they should use DELETE /api/me which puts them in the grace period.
    return Response.json(
      { error: "account is not pending deletion; use DELETE /api/me first" },
      { status: 409 },
    );
  }

  await purgeUserNow(userId);
  // Cascade is done; clear the cookie so the user can't keep using a
  // session token that points at a now-deleted row.
  await signOut({ redirect: false });
  return Response.json({ ok: true });
}
