// Personal access tokens for the browser extension.
//
// The extension can't ride on the cookie-based Auth.js session - a
// chrome-extension://<id> origin would either need SameSite=None on the
// session cookie (a cross-cutting auth change) or a separate auth path.
// We pick the latter: a per-user bearer token, generated from the
// /account/extension page, hashed at rest, sent as Authorization header
// to /api/ext/* routes only.
//
// Token format: `flw_<base64url(32 random bytes)>` - 43 chars after the
// prefix. The prefix lets us detect "this string looks like our token"
// in scanners and logs without leaking entropy. We persist sha256(rawToken)
// (hex), never the raw value, so a DB read can't replay tokens.
//
// `lastUsedAt` is updated best-effort on every successful auth so the
// settings page can show "Last used 3 minutes ago" - users can revoke a
// stale token without thinking about the underlying store.

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

export const extensionTokens = pgTable("extension_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** sha256(rawToken) hex. Unique - the (vanishingly unlikely) collision
   *  case manifests as the second insert failing, which we'd rather see
   *  loudly than silently merge two tokens. */
  tokenHash: text("token_hash").notNull().unique(),
  /** Human label like "Chrome on MacBook" - shown in the revocation UI.
   *  Required so users can tell tokens apart. */
  label: text("label").notNull(),
  /** Best-effort touch on every successful /api/ext/* call. */
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  /** Set on revoke. Soft-delete pattern - we keep the row so audit trails
   *  ("token X was used between A and B, then revoked at C") survive. */
  revokedAt: timestamp("revoked_at"),
}, (t) => ({
  userIdx: index("extension_tokens_user_idx").on(t.userId),
}));

export type ExtensionTokenRow = typeof extensionTokens.$inferSelect;
