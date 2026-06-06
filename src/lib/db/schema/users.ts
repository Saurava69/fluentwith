// Auth.js v5 + user profile.
//
// The `users` table is the canonical user record (Auth.js writes to it via the
// Drizzle adapter). The `accounts`, `authSessions`, and `verificationTokens`
// tables are required by the adapter spec — we don't write to them directly.
//
// Domain-specific user fields (defaultDifficulty, nativeLanguage, primaryGoal)
// live on `users` for fast access. Anything that varies per session belongs on
// `practice_sessions`.

import { boolean, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { AdapterAccount } from "next-auth/adapters";
import { difficultyEnum } from "./enums";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),

  // Domain fields:
  defaultDifficulty: difficultyEnum("default_difficulty").default("intermediate").notNull(),
  /** ISO 639-1 code, e.g. "hi", "es". Used for L1-interference hints. Optional. */
  nativeLanguage: text("native_language"),
  /** Free-text from onboarding: "pass my visa interview". Optional. */
  primaryGoal: text("primary_goal"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  /** Soft-delete sentinel. Cron purges rows older than 30 days. */
  deletedAt: timestamp("deleted_at"),
});

// ─── Auth.js required tables ────────────────────────────────────────────────

export const accounts = pgTable(
  "accounts",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccount["type"]>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => ({
    compoundKey: primaryKey({ columns: [account.provider, account.providerAccountId] }),
  }),
);

/** Auth.js sessions — the "logged-in browser" sessions. Distinct from
 *  practice_sessions which are the user's English-practice conversations. */
export const authSessions = pgTable("auth_sessions", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => ({
    compoundKey: primaryKey({ columns: [vt.identifier, vt.token] }),
  }),
);

// Re-export the boolean import to satisfy the linter (kept for future fields).
void boolean;
