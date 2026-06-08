// Per-user durable coach memory.
//
// Distinct from coach_sessions.memoryNote (per-thread rolling summary)
// and from users.primaryGoal/nativeLanguage (set during onboarding).
// This table holds the durable facts the coach has learned about the
// user across ALL conversations — extracted by the factExtractor after
// every assistant turn, deduplicated against the existing list, and
// capped at 50 entries.
//
// Per-user (not per-thread) so that a fresh "+ New chat" thread still
// sees what the coach learned in earlier conversations. Without this,
// switching threads would cause the coach to forget the user's exam
// date / native language / recurring struggles — the whole point of
// memory facts in the first place.

import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./users";

export interface CoachMemoryFact {
  fact: string;
  /** ISO timestamp when this fact was extracted. */
  addedAt: string;
  /** Position of the assistant message after which this fact was
   *  extracted, scoped to the thread it was extracted from. Lets us
   *  short-circuit a re-extraction when no new turns have landed in
   *  THAT thread since the last run. The same position number from a
   *  different thread is unrelated; the extractor only ever compares
   *  positions for the thread it's currently processing. */
  sourcePosition: number;
}

export const coachUserMemory = pgTable("coach_user_memory", {
  /** PK + FK. One row per user. UPSERT pattern is used to write. */
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** The full facts array. JSONB for cheap reads on the hot path
   *  (every coach turn pulls this). The 50-fact cap keeps it small. */
  facts: jsonb("facts").$type<CoachMemoryFact[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
