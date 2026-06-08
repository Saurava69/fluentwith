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

    /** Optional list of words the session is focused on practicing.
     *  Set when the user starts a session via the Word-of-the-Day card
     *  (/app/practice/casual?wotd=word1,word2,word3). The /api/chat
     *  handler reads this and appends a directive to the system
     *  prompt: "weave these words into the conversation naturally."
     *  The deterministic opener also reads this so the very first
     *  assistant turn names the words. NULL means no focus. */
    focusWords: text("focus_words").array(),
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
    /** Epoch ms - the moment this turn started (for the user, when they began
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

// ─── Coach (long-running personal coach) ────────────────────────────────
//
// One coach session per user, ever. Distinct from practice_sessions
// (which are short-lived, scored, analyzed). The coach is a continuous
// thread the user returns to. Memory-note caching keeps long
// conversations tractable; coach_messages is a separate table from
// `messages` because the FK target differs and a polymorphic FK would
// be messier than two small tables.

export const coachSessions = pgTable(
  "coach_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Many threads per user. Soft-delete via `deletedAt`. */
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Auto-generated 3-6 word title (or user-renamed). NULL until the
     *  fire-and-forget titler runs after the first user message — UI
     *  falls back to "New chat" or the first message preview. */
    title: text("title"),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    /** Soft-delete marker. Threads with non-null deletedAt are hidden
     *  from the drawer; the nightly purge cron hard-deletes any row
     *  where deletedAt < now() - 24h. */
    deletedAt: timestamp("deleted_at"),
    /** Cached "earlier in this conversation" summary. Per-THREAD —
     *  this captures only what happened inside this conversation,
     *  not durable facts about the user (those live in
     *  coach_user_memory, shared across threads). */
    memoryNote: text("memory_note"),
    memoryNoteUntilPosition: integer("memory_note_until_position"),
    /** Updated by Inngest hooks when user-data changes meaningfully (a
     *  practice session ends, a mistake is added, an exercise completes).
     *  The coach reads this on its next turn to decide whether to
     *  re-fetch its lean signals. */
    lastDataRefreshAt: timestamp("last_data_refresh_at").defaultNow().notNull(),
  },
  (t) => ({
    // Drawer "list my threads, newest first, hide deleted" query path.
    userActiveIdx: index("coach_sessions_user_active_idx").on(t.userId, t.deletedAt, t.startedAt),
  }),
);

// Per-action tool-call envelope persisted on coach_messages. Rendered
// by the client as an inset action card. Schema validated via the Zod
// CoachActionSchema in src/lib/coach/actions.ts before insertion.
export interface CoachToolCall {
  action: string;
  params: Record<string, unknown>;
  /** Server-side execution result, attached after the action runs.
   *  Shape varies per action - see src/lib/coach/actions.ts. */
  result?: Record<string, unknown> | null;
  /** True when this action requires user confirmation (set_goal). UI
   *  shows confirm/cancel; on confirm, /api/coach/action runs the
   *  side effect and updates this row. */
  confirmRequired?: boolean;
  /** Set after a destructive confirm-required action is confirmed and
   *  executed. Lets the client distinguish "pending" from "done". */
  confirmedAt?: string;
}

export const coachMessages = pgTable(
  "coach_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => coachSessions.id, { onDelete: "cascade" }),
    /** "user" | "assistant" | "system". Plain text rather than the
     *  existing roleEnum because coach uses a "system" role for the
     *  get_data fetched-context injection, and we don't want to ALTER
     *  the production roleEnum (touches messages too). */
    role: text("role").notNull(),
    content: text("content").notNull(),
    /** Tool calls extracted from the assistant's reply (the model's
     *  ```action JSON envelope). NULL for user/system rows and for
     *  plain assistant chat replies that didn't emit an action. */
    toolCalls: jsonb("tool_calls").$type<CoachToolCall[]>(),
    startedAt: timestamp("started_at", { withTimezone: false, mode: "date" }).defaultNow().notNull(),
    endedAt: timestamp("ended_at", { withTimezone: false, mode: "date" }).defaultNow().notNull(),
    /** 0-indexed append-only position. Same pattern as messages.position. */
    position: integer("position").notNull(),
  },
  (t) => ({
    sessionPositionIdx: index("coach_messages_session_position_idx").on(t.sessionId, t.position),
    sessionPositionUnique: unique("coach_messages_session_position_unique").on(t.sessionId, t.position),
  }),
);
