ALTER TYPE "public"."mode" ADD VALUE 'reading';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "reading_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"passage_id" text NOT NULL,
	"target_wpm" integer NOT NULL,
	"transcript" text NOT NULL,
	"report" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "reading_attempts_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "reading_attempts" ADD CONSTRAINT "reading_attempts_session_id_practice_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."practice_sessions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
