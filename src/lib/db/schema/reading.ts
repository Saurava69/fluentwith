// reading_attempts - one row per reading-mode session.
//
// 1:1 with practice_sessions where mode = 'reading'. The parent session row
// holds user/timing/telemetry; this row holds reading-specific state:
//   - passageId: which curated passage they read
//   - targetWpm: the WPM they set on the teleprompter
//   - transcript: what they actually said
//   - report: the multi-dimensional reading report (typed)
//
// Kept separate from analysis_reports to avoid forcing the conversational
// AnalysisReport schema onto reading data.

import { integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { practiceSessions } from "./sessions";
import type { ReadingReport } from "@/lib/schemas/reading";

export const readingAttempts = pgTable("reading_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => practiceSessions.id, { onDelete: "cascade" }),
  /** Stable id from the curated passages library. */
  passageId: text("passage_id").notNull(),
  /** WPM the user picked on the teleprompter. */
  targetWpm: integer("target_wpm").notNull(),
  /** Raw user transcript (whatever STT produced + their edits). */
  transcript: text("transcript").notNull(),
  /** Reading report (validated by ReadingReportSchema before insert). */
  report: jsonb("report").$type<ReadingReport>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
