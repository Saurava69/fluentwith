ALTER TABLE "practice_sessions" ADD COLUMN "focus_saved_item_id" uuid;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_ease" double precision DEFAULT 2.5 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_interval_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_repetitions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_due_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_last_reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_correct_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "srs_incorrect_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN "generated_example" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_due_idx" ON "saved_items" USING btree ("user_id","srs_due_at");