// DELETE /api/me — soft-delete the user account.
//
// Marks users.deletedAt; the user is signed out next request because Auth.js
// session lookup will fail. A nightly Inngest cron purges soft-deleted users
// after 30 days, cascading through all owned tables.
//
// If the user signs back in within those 30 days, requireAuth bounces them
// to /account/restore so they can either undo the deletion or run an
// immediate hard-delete. See src/lib/requireAuth.ts.

import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { auth, signOut } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const now = new Date();
  await db.update(users).set({ deletedAt: now }).where(eq(users.id, session.user.id));
  // Sign out so the cookie can't be reused.
  await signOut({ redirect: false });
  // Surface the grace-period deadline so the calling UI can show
  // "you can restore by signing in before <date>". Helps users who change
  // their mind without forcing them to dig through help docs.
  const purgeAt = new Date(now.getTime() + 30 * 24 * 3600_000);
  return Response.json({ ok: true, purgeAt: purgeAt.toISOString(), graceDays: 30 });
}
