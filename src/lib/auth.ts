// Full Auth.js config — for server components, route handlers, and server
// actions. Includes the Drizzle adapter (pulls in `pg` → `node:fs`, which is
// fine in the Node runtime but breaks the edge runtime middleware uses).
//
// Middleware imports `auth.config.ts` instead, which is edge-safe.

import NextAuth, { type DefaultSession } from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  accounts,
  authSessions,
  users,
  verificationTokens,
} from "@/lib/db/schema";
import { authConfig } from "./auth.config";
import { sendEmail } from "@/lib/email/client";
import { welcomeEmail } from "@/lib/email/templates";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      /** Set if this user previously requested account deletion. The
       *  /account/restore page reads it; gates check it via requireAuth.
       *  ISO string for serializability across the session boundary. */
      deletedAt?: string | null;
    } & DefaultSession["user"];
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: authSessions,
    verificationTokensTable: verificationTokens,
  }),
  session: { strategy: "database" },
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
        // Pull the soft-delete sentinel into the session so API routes
        // can cheaply gate on it without a second SELECT. Auth.js already
        // hits `users` to build the session; we read one extra column.
        // The /account/restore page + requireAuth still source-of-truth
        // from `users.deletedAt` directly so a stale session token can't
        // bypass the gate after a restore/purge.
        const [row] = await db
          .select({ deletedAt: users.deletedAt })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);
        session.user.deletedAt = row?.deletedAt ? row.deletedAt.toISOString() : null;
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      // Fires once, on first sign-in (when the user row is created). Best
      // place to send the welcome email.
      if (!user.email) return;
      const tpl = welcomeEmail({ name: user.name ?? null });
      void sendEmail({ to: user.email, subject: tpl.subject, html: tpl.html, text: tpl.text });
    },
  },
});
