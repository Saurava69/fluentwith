// Uninstall / churn feedback from the browser extension.
//
// Fired by /goodbye when Chrome opens the uninstall URL set in the
// extension's service worker (chrome.runtime.setUninstallURL). The
// survey is deliberately short and anonymous — no user id, no IP, no
// email, no user agent beyond the extension version string the
// uninstall URL carries. We cannot correlate a submission back to a
// specific user and that is intentional; the goal is aggregate signal,
// not personal follow-up.
//
// Why this is a separate table (not a generic "feedback" table): the
// shape of churn feedback is narrow and opinionated (one required
// reason enum + one optional free-text note), schema-level enforcement
// lets us build an operator dashboard on `reason` without string-
// matching. Fits in one table comfortably; promote to a generic
// feedback table only if we grow more survey surfaces.

import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Fixed enum of uninstall reasons the form offers. Keep in sync with
 *  the <select> options rendered at /goodbye — the server validates
 *  against this list and rejects anything else (prevents schema drift
 *  from the extension sending tags the DB doesn't recognise). */
export const UNINSTALL_REASONS = [
  "didnt_use_enough",
  "missing_feature",
  "found_better_alternative",
  "performance_or_bugs",
  "privacy_concern",
  "temporary_only",
  "other",
] as const;
export type UninstallReason = (typeof UNINSTALL_REASONS)[number];

export const extensionFeedback = pgTable("extension_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** One of UNINSTALL_REASONS. Enforced by Zod at the API boundary; we
   *  don't use a Postgres ENUM type because it'd require a migration
   *  every time we add/remove a reason. */
  reason: text("reason").notNull(),
  /** Optional free-text note. Capped at 500 chars in the Zod schema at
   *  the API layer. Nullable here so empty submissions store cleanly. */
  note: text("note"),
  /** The extension version that fired the uninstall URL. Set via
   *  ?v= query param on the uninstall URL. Nullable so pre-1.1.0
   *  uninstalls (which didn't set an uninstall URL) stay compatible
   *  if we ever backfill — in practice this column is always set. */
  extensionVersion: text("extension_version"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ExtensionFeedbackRow = typeof extensionFeedback.$inferSelect;
