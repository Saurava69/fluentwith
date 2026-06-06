// API auth helper — auth() with a built-in soft-delete check.
//
// Existing routes inline `await auth()` + a 401 check. New routes (and any
// existing one being touched) should prefer this helper because it also
// gates on the soft-delete sentinel: a user who's pending deletion gets a
// 410 Gone with a `restoreUrl` so the client UI can redirect them. Without
// this, a soft-deleted user with a still-valid session cookie can keep
// hitting /api/chat etc. for the full grace period.
//
// The session callback in src/lib/auth.ts denormalizes `deletedAt` onto
// the session, so this is a free check — no extra DB query.

import { auth } from "@/lib/auth";

export type ApiAuthResult =
  | { ok: true; userId: string }
  | { ok: false; response: Response };

export async function requireApiAuth(): Promise<ApiAuthResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      ok: false,
      response: Response.json({ error: "unauthorized" }, { status: 401 }),
    };
  }
  if (session.user.deletedAt) {
    return {
      ok: false,
      response: Response.json(
        {
          error: "account pending deletion",
          deletedAt: session.user.deletedAt,
          restoreUrl: "/account/restore",
        },
        { status: 410 }, // Gone — semantically right; client should redirect
      ),
    };
  }
  return { ok: true, userId: session.user.id };
}
