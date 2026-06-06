// Per-request cached auth helpers.
//
// The Auth.js `auth()` call hits Postgres on every invocation - looking up
// the user by their session token. Layouts call it, pages call it,
// individual server components sometimes call it. Without caching, a single
// request can do 3-5 redundant SELECTs on auth_sessions/users.
//
// React.cache memoizes the result for the lifetime of a single request, so
// every consumer downstream of the same render pass shares one DB roundtrip.
// Expires automatically when the request completes - no staleness risk.
//
// All server-side auth checks should go through `getCachedSession()` /
// `requireAuth()` from this file. Don't import `auth` directly from
// "@/lib/auth" in pages or layouts.

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { hasCompletedOnboarding as hasCompletedOnboardingRaw } from "@/lib/db/queries/onboarding";
import { getDeletedAt as getDeletedAtRaw } from "@/lib/db/queries/users";
import type { Session } from "next-auth";

/** Per-request memoized session lookup. Returns null when not signed in. */
export const getCachedSession = cache(async (): Promise<Session | null> => {
  return await auth();
});

/**
 * Cheap pre-check: does the request carry an Auth.js session-token cookie?
 *
 * Returns false when there is definitely no session (no cookie present),
 * true when a cookie is present and we'd need a real DB lookup to know.
 *
 * Use this on PUBLIC pages where the only reason we call `auth()` is to
 * detect a signed-in user and redirect them somewhere - the marketing
 * homepage being the canonical example. Anonymous visitors are the
 * majority on those pages, and skipping the auth_sessions SELECT for
 * them avoids a per-request DB hit that scales linearly with marketing
 * traffic.
 *
 * Limitations:
 *   - This says nothing about whether the cookie's session is VALID.
 *     A user with an expired or revoked session token still has the
 *     cookie present; we'd still call auth() and find out it's no
 *     good. That's fine - we're optimizing the common case (no
 *     cookie at all).
 *   - Don't use this in place of `requireAuth()`. It's a hint, not a
 *     guard. Authoritative decisions still go through auth().
 *
 * Cookie names follow Auth.js v5 defaults - they vary by host scheme
 * (`__Secure-` prefix on https), so we check both. If you ever
 * customize Auth.js's cookies config, update this list to match.
 */
export function hasSessionTokenCookie(): boolean {
  const c = cookies();
  // Note: in newer Next.js the `cookies()` API returns a Promise; in
  // current setup it's still synchronous. Cast through unknown to
  // tolerate either shape without breaking the build.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const store = c as any;
  if (typeof store?.then === "function") {
    // We can't await here without making the function async, which
    // would force every caller to await too. The Next.js sync path
    // is still supported; if we ever migrate, change this helper to
    // async and propagate. For now, the Promise case shouldn't
    // happen in our build, so falling back to "true" (force the DB
    // call) is safe.
    return true;
  }
  return (
    store.has("authjs.session-token") ||
    store.has("__Secure-authjs.session-token")
  );
}

/** Per-request memoized onboarding check. */
export const getCachedOnboardingStatus = cache(async (userId: string): Promise<boolean> => {
  return await hasCompletedOnboardingRaw(userId);
});

/** Per-request memoized soft-delete sentinel lookup. Used by `requireAuth`
 *  to redirect users with a pending deletion to /account/restore so they
 *  can pick "restore" or "delete-now" instead of silently using a doomed
 *  account that the daily purge cron will wipe in <30 days. */
export const getCachedDeletedAt = cache(async (userId: string): Promise<Date | null> => {
  return await getDeletedAtRaw(userId);
});

/**
 * Require an authenticated user - redirect to /login if not. Cached per
 * request so the layout + page can both call this without doubling DB load.
 *
 * Also gates on the soft-delete sentinel: if `users.deletedAt` is set the
 * user is in "pending deletion" state and gets bounced to /account/restore.
 * The restore page is the ONLY authenticated page they can reach until they
 * pick a path (restore or hard-delete-now). This prevents the silent-purge
 * surprise where someone re-logs in, uses the app for 29 days, and loses
 * everything on day 30.
 *
 * Pages/layouts that need to show the restore UI itself MUST use
 * `requireAuthAllowDeleted` instead, otherwise we infinite-loop:
 *   /account/restore → requireAuth bounces to /account/restore → loop.
 */
export async function requireAuth(currentPath: string): Promise<{ userId: string }> {
  const session = await getCachedSession();
  if (!session?.user?.id) {
    const params = new URLSearchParams({ from: currentPath });
    redirect(`/login?${params.toString()}`);
  }
  const deletedAt = await getCachedDeletedAt(session.user.id);
  if (deletedAt) redirect("/account/restore");
  return { userId: session.user.id };
}

/**
 * Authenticated-only check that DOES NOT bounce on soft-delete. Use this
 * exclusively on routes where a pending-deletion user is supposed to land
 * - today that's only /account/restore. Anywhere else, use requireAuth so
 * the deletion gate fires.
 */
export async function requireAuthAllowDeleted(
  currentPath: string,
): Promise<{ userId: string }> {
  const session = await getCachedSession();
  if (!session?.user?.id) {
    const params = new URLSearchParams({ from: currentPath });
    redirect(`/login?${params.toString()}`);
  }
  return { userId: session.user.id };
}
