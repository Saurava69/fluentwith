// Rate-limit table - sliding-window counter. One row per (key, window_start).
//
// `key` is opaque: e.g. `chat:user:abc123` or `chat:ip:1.2.3.4`. Callers from
// src/lib/rateLimit.ts use prefixes to scope.
//
// The (key, window_start) combo is UNIQUE - required because rateLimit.ts
// upserts via `ON CONFLICT (key, window_start) DO UPDATE` to atomically bump
// the counter. Postgres needs a unique constraint to match the conflict
// target; a non-unique index won't satisfy the planner.
//
// Cleanup: rows older than 24h are stale; a tiny purge step in the
// rate-limit helper deletes them opportunistically.

import { integer, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";

export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    key: text("key").notNull(),
    /** Window start time (epoch ms truncated to the bucket size). */
    windowStart: timestamp("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => ({
    keyWindowUnique: unique("rate_limit_buckets_key_window_unique").on(t.key, t.windowStart),
  }),
);
