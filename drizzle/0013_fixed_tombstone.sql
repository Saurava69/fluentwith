CREATE TABLE IF NOT EXISTS "coach_user_memory" (
	"user_id" text PRIMARY KEY NOT NULL,
	"facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coach_sessions" DROP CONSTRAINT "coach_sessions_user_id_unique";--> statement-breakpoint
ALTER TABLE "coach_sessions" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "coach_sessions" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "coach_user_memory" ADD CONSTRAINT "coach_user_memory_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coach_sessions_user_active_idx" ON "coach_sessions" USING btree ("user_id","deleted_at","started_at");--> statement-breakpoint
-- Backfill: copy existing per-thread memory_facts into the new
-- user-scoped store BEFORE the column is dropped. Until this point
-- there was at most one coach_sessions row per user (UNIQUE constraint
-- just dropped above), so each user has at most one source row.
INSERT INTO "coach_user_memory" ("user_id", "facts", "updated_at")
SELECT "user_id", "memory_facts", now()
FROM "coach_sessions"
WHERE "memory_facts" IS NOT NULL
ON CONFLICT ("user_id") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "coach_sessions" DROP COLUMN IF EXISTS "memory_facts";