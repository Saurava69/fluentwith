-- 0006_video_captions_status.sql
--
-- Adds caption-fetch lifecycle state to video_attempts. User-URL
-- sessions don't ship cues inline - Inngest fetches them in the
-- background. The session page reads `captions_status` to decide
-- whether to render the cues or show a "preparing your video" state.
--
-- Statuses:
--   pending     - Inngest hasn't finished (or hasn't started yet).
--   ready       - captions_snapshot is populated; render normally.
--   failed      - Inngest exhausted retries; show a "try again" surface.
--   unsupported - typed CaptionsUnavailableError (no captions, age-
--                 restricted, video-removed, etc). Surface specific
--                 copy via captions_error_subtype.
--
-- Curated sessions skip this lifecycle entirely. Their video_attempts
-- row is inserted with captions_status = 'ready' from the start.

ALTER TABLE "video_attempts"
  ADD COLUMN "captions_status" text NOT NULL DEFAULT 'pending',
  ADD COLUMN "captions_error_subtype" text;

-- Backfill: existing rows have captions_snapshot populated already
-- (they're either curated or they completed an end-of-session save),
-- so they're effectively ready. Mark them so.
UPDATE "video_attempts" SET "captions_status" = 'ready';
