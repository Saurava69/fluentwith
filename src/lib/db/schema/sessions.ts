// Practice sessions, messages, and analysis reports.
//
// One practice_session per "open mode → talk → end session" cycle.
// Messages are append-only; on each /api/chat call we insert a user row, then
// (when the stream completes) an assistant row.
// Analysis reports are 1-to-1 with sessions; they hold the structured Claude
// output validated against AnalysisReportSchema.

import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { analysisStatusEnum, difficultyEnum, modeEnum, roleEnum } from "./enums";
import { users } from "./users";
import type {
  AnalysisReport,
  Telemetry,
} from "@/lib/schemas/analysis";

export const practiceSessions = pgTable(
  "practice_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mode: modeEnum("mode").notNull(),
    difficulty: difficultyEnum("difficulty").notNull(),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
    durationSec: integer("duration_sec"),
    /** Aggregated telemetry payload. Shape mirrors Telemetry (Zod). Optional
     *  fields preserved as-is. */
    telemetry: jsonb("telemetry").$type<Partial<Telemetry>>(),
    analysisStatus: analysisStatusEnum("analysis_status").default("pending").notNull(),
    /** If this session was started in response to a generated exercise, the
     *  exercise row's id. Lets us close the loop ("you practiced this drill"). */
    triggeredByExerciseId: uuid("triggered_by_exercise_id"),
    /** Cached "earlier in this conversation" summary, written once when the
     *  session crosses the sliding-window boundary. Null until then. Persists
     *  so we don't re-summarize on every turn. */
    memoryNote: text("memory_note"),
    /** When `memoryNote` was generated, by which message position. Lets us
     *  detect when it's stale (e.g. session resumed after a long break and
     *  more old turns rolled out of the window). */
    memoryNoteUntilPosition: integer("memory_note_until_position"),
  },
  (t) => ({
    // History page: "list my sessions, newest first"
    userStartedIdx: index("practice_sessions_user_started_idx").on(t.userId, t.startedAt),
  }),
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    content: text("content").notNull(),
    /** Epoch ms — the moment this turn started (for the user, when they began
     *  speaking; for the AI, when streaming began). */
    startedAt: timestamp("started_at", { withTimezone: false, mode: "date" }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: false, mode: "date" }).notNull(),
    /** 0-indexed turn number. Append-only; new rows always get max+1. */
    position: integer("position").notNull(),
  },
  (t) => ({
    // Sliding-window read: "last N messages in this session"
    sessionPositionIdx: index("messages_session_position_idx").on(t.sessionId, t.position),
    // Defense in depth: a session can never have two rows at the same position.
    sessionPositionUnique: unique("messages_session_position_unique").on(t.sessionId, t.position),
  }),
);

export const analysisReports = pgTable("analysis_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .unique()
    .references(() => practiceSessions.id, { onDelete: "cascade" }),
  /** Whole AnalysisReport blob. Validated by Zod before insert. */
  report: jsonb("report").$type<AnalysisReport>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
