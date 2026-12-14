-- Migration: add extension_feedback table
--
-- Anonymous uninstall-survey submissions from /goodbye. See
-- src/lib/db/schema/extensionFeedback.ts for the schema contract.
--
-- No foreign keys, no indexes beyond the PK — this table is append-
-- only, grows at the rate of uninstalls (small), and is only queried
-- by the operator via ad-hoc SQL for the aggregate reason breakdown.
-- Add indexes if/when a product dashboard reads it at scale.

CREATE TABLE IF NOT EXISTS "extension_feedback" (
  "id"                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  "reason"            text        NOT NULL,
  "note"              text,
  "extension_version" text,
  "created_at"        timestamptz NOT NULL DEFAULT now()
);
