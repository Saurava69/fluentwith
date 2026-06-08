CREATE TYPE "public"."saved_item_kind" AS ENUM('word', 'sentence');--> statement-breakpoint
CREATE TYPE "public"."video_source" AS ENUM('curated', 'user_url');--> statement-breakpoint
ALTER TYPE "public"."mode" ADD VALUE 'video';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" "saved_item_kind" NOT NULL,
	"headword" text NOT NULL,
	"surface" text NOT NULL,
	"clip_id" text NOT NULL,
	"video_external_id" text NOT NULL,
	"cue_index" integer NOT NULL,
	"cue_text" text NOT NULL,
	"cue_start_ms" integer NOT NULL,
	"cue_end_ms" integer NOT NULL,
	"definition_snapshot" jsonb NOT NULL,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "saved_items_user_kind_headword_clip_unique" UNIQUE("user_id","kind","headword","clip_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "video_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"video_source" "video_source" NOT NULL,
	"video_external_id" text NOT NULL,
	"video_url" text NOT NULL,
	"captions_snapshot" jsonb NOT NULL,
	"captions_status" text DEFAULT 'pending' NOT NULL,
	"captions_error_subtype" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "video_attempts_session_id_unique" UNIQUE("session_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vocab_lookups" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" "saved_item_kind" NOT NULL,
	"payload" jsonb NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "extension_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"label" text NOT NULL,
	"last_used_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	CONSTRAINT "extension_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "video_attempts" ADD CONSTRAINT "video_attempts_session_id_practice_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."practice_sessions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "extension_tokens" ADD CONSTRAINT "extension_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_created_idx" ON "saved_items" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_kind_idx" ON "saved_items" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_attempts_external_id_idx" ON "video_attempts" USING btree ("video_external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "extension_tokens_user_idx" ON "extension_tokens" USING btree ("user_id");