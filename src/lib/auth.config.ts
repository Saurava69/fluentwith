// Edge-safe Auth.js config for middleware.
//
// Auth.js v5 separates concerns: middleware runs on the edge runtime (no
// `node:fs`, no `pg`), so the middleware version of the config can't reference
// the Drizzle adapter. Instead we keep the Google provider stub here (no
// secret resolution at module-load time, no DB) and re-import this from both
// middleware.ts and the full auth.ts.

import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

export const authConfig = {
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: { params: { prompt: "select_account" } },
    }),
  ],
  pages: { signIn: "/login" },
  trustHost: true,
} satisfies NextAuthConfig;
