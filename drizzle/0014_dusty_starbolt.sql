-- Adds three composite indexes covering the highest-traffic unindexed
-- query paths on the exercises and exercise_attempts tables. Audit
-- (2026-06) flagged these as the worst scaling issues at 1k–10k users:
--
--   * exercise_attempts(user_id, attempted_at) — hit on every coach
--     turn (via gatherUserSignals → recentAttemptsCount), plus every
--     /api/me/streak and /api/me/progress request.
--   * exercise_attempts(exercise_id) — used by listCompletedExercisesWithAttempts
--     to batch-fetch attempts for a page of exercises via WHERE
--     exercise_id IN (...).
--   * exercises(user_id, status, created_at) — covers listQueuedExercises
--     (status IN ('queued','active') ORDER BY createdAt DESC),
--     listCompletedExercisesWithAttempts (status='completed'), and
--     hasRecentExerciseForRules (createdAt >= …) without a heap scan.
--
-- IF NOT EXISTS makes the migration safe to re-run if it gets partially
-- applied. CREATE INDEX takes an ACCESS EXCLUSIVE lock for the build
-- duration; on the current data sizes this is sub-second. For a large
-- production table, run CREATE INDEX CONCURRENTLY by hand outside of a
-- transaction and skip these statements via the journal — drizzle-kit
-- does not emit CONCURRENTLY automatically.

CREATE INDEX IF NOT EXISTS "exercise_attempts_user_attempted_idx" ON "exercise_attempts" USING btree ("user_id","attempted_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercise_attempts_exercise_id_idx" ON "exercise_attempts" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercises_user_status_created_idx" ON "exercises" USING btree ("user_id","status","created_at");
