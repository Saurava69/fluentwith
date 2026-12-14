-- Migration: SM-2 → FSRS-7 spaced-repetition scheduler
--
-- Replaces the pre-2026 SM-2 state (srs_ease, srs_interval_days) with
-- the FSRS-7 memory-model fields (srs_stability, srs_difficulty,
-- srs_state, srs_scheduled_days, srs_lapses). Keeps srs_due_at,
-- srs_last_reviewed_at, srs_repetitions, srs_correct_count, and
-- srs_incorrect_count unchanged — all still meaningful under FSRS.
--
-- Data mapping (approximate; see .claude/plans/refactored-noodling-
-- mitten.md "Round 2" for rationale):
--
--   stability     ≈ interval_days
--     Both represent "days until the item becomes due again". New
--     (unreviewed) rows stay at stability=0; FSRS initialises on first
--     grade.
--
--   difficulty    = clamp(10 - 2*(ease - 1.3), 1, 10)
--     SM-2 ease is [1.3, ∞) where lower = harder; FSRS difficulty is
--     [1, 10] where higher = harder. ease=2.5 → difficulty≈7.6,
--     ease=1.3 → 10, ease=3.0 → 6.6. New rows get the FSRS default
--     of 0 (initialised on first grade).
--
--   state         = CASE WHEN last_reviewed_at IS NULL THEN 0 ELSE 2 END
--     0 = New, 1 = Learning, 2 = Review, 3 = Relearning. We lose the
--     Learning/Relearning distinction because SM-2 didn't model it;
--     FSRS re-classifies on the next grade.
--
--   scheduled_days ≈ interval_days
--
--   lapses        = incorrect_count
--     Same semantic — count of "Again" grades.
--
-- Rollback plan: there isn't a clean one. SM-2's ease factor is lossy
-- to reconstruct from FSRS difficulty, and FSRS's stability/difficulty
-- pair holds strictly more information than SM-2's ease. If a rollback
-- is needed, restore from a DB backup rather than attempting an
-- inverse migration.

-- ─── Add new FSRS columns with sensible defaults ────────────────────
ALTER TABLE "saved_items" ADD COLUMN "srs_stability" double precision NOT NULL DEFAULT 0;
ALTER TABLE "saved_items" ADD COLUMN "srs_difficulty" double precision NOT NULL DEFAULT 0;
ALTER TABLE "saved_items" ADD COLUMN "srs_state" integer NOT NULL DEFAULT 0;
ALTER TABLE "saved_items" ADD COLUMN "srs_scheduled_days" double precision NOT NULL DEFAULT 0;
ALTER TABLE "saved_items" ADD COLUMN "srs_lapses" integer NOT NULL DEFAULT 0;

-- ─── Backfill FSRS fields from SM-2 fields ──────────────────────────
-- Run as a single UPDATE so the entire user base sees consistent state
-- at any moment — no window where half the rows are FSRS, half are
-- SM-2. Should complete in well under a minute on a deck of up to a
-- few million rows.
UPDATE "saved_items"
SET
  "srs_stability" = CASE
    WHEN "srs_last_reviewed_at" IS NULL THEN 0
    ELSE GREATEST("srs_interval_days", 0)::double precision
  END,
  "srs_difficulty" = CASE
    WHEN "srs_last_reviewed_at" IS NULL THEN 0
    -- Clamp: FSRS expects difficulty in [1, 10]. SM-2 ease floor is
    -- 1.3 so 10 - 2*(1.3-1.3) = 10 is the hardest. Any ease above 5.3
    -- floors difficulty at 1.
    ELSE GREATEST(1.0, LEAST(10.0, 10.0 - 2.0 * ("srs_ease" - 1.3)))
  END,
  "srs_state" = CASE
    WHEN "srs_last_reviewed_at" IS NULL THEN 0  -- New
    ELSE 2                                        -- Review
  END,
  "srs_scheduled_days" = GREATEST("srs_interval_days", 0)::double precision,
  "srs_lapses" = GREATEST("srs_incorrect_count", 0);

-- ─── Drop the SM-2 columns ──────────────────────────────────────────
-- Done AFTER the backfill above so a partial-migration crash doesn't
-- leave the schema without the data needed to retry.
ALTER TABLE "saved_items" DROP COLUMN "srs_ease";
ALTER TABLE "saved_items" DROP COLUMN "srs_interval_days";
