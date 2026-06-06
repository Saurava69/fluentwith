DROP INDEX IF EXISTS "rate_limit_buckets_pk_idx";--> statement-breakpoint
ALTER TABLE "rate_limit_buckets" ADD CONSTRAINT "rate_limit_buckets_key_window_unique" UNIQUE("key","window_start");