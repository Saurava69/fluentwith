-- Migration: add FSRS-7 stability_fast column to saved_items
--
-- FSRS-7 (via ts-fsrs v6) tracks TWO memory-stability values on each
-- card: `stability` (the long-term half-life) and `stabilityFast` (a
-- faster-decaying companion used by the Fast Scheduling Buffer).
-- scheduler.review() rejects a card missing either with:
--   `SRSSchemaError: Expected FSRS7 memory state with finite stability,
--    stabilityFast and difficulty`
--
-- The initial FSRS migration (0015) only added `srs_stability`. This
-- adds the companion column that FSRS-7 insists on. Existing rows
-- start at 0 (same as new cards) — FSRS re-derives both stability
-- and stabilityFast on the first grade regardless of the starting
-- value, so no backfill is needed.
--
-- Safe to run against a DB that already had this column added via an
-- ad-hoc ALTER TABLE: `ADD COLUMN IF NOT EXISTS` is idempotent.

ALTER TABLE "saved_items"
  ADD COLUMN IF NOT EXISTS "srs_stability_fast" double precision NOT NULL DEFAULT 0;
