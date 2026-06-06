// With database-backed sessions (which we use for security + revocation), the
// middleware can't actually verify a session — that requires a DB call, which
// the edge runtime can't make. So this middleware is intentionally minimal:
// it does NOT enforce auth.
//
// Auth enforcement lives in two places instead:
//   1. Each protected page is a server component that calls `auth()` and
//      `redirect("/login")` if there's no session. (Pages run in Node, can hit DB.)
//   2. Each protected API route does the same and returns a 401 JSON.
//
// Keeping this middleware file present (even if empty-bodied) lets us add
// CSRF, rate-limit, or geo-redirect logic later without restructuring.

import { NextResponse } from "next/server";

export default function middleware() {
  return NextResponse.next();
}

export const config = {
  matcher: [
    // No-op for now — see comment above.
    "/api/_disabled_match_all_so_middleware_runs_zero_times",
  ],
};
