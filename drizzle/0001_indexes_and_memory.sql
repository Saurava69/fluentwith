ALTER TABLE "practice_sessions" ADD COLUMN "memory_note" text;--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD COLUMN "memory_note_until_position" integer;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_session_position_idx" ON "messages" USING btree ("session_id","position");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "practice_sessions_user_started_idx" ON "practice_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_session_position_unique" UNIQUE("session_id","position");