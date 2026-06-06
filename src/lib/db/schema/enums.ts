// Shared Postgres enums. Re-exported through ./index.ts.
//
// Mode + difficulty mirror the existing client-side constants in src/lib/modes.ts
// - keep both in sync if either changes.

import { pgEnum } from "drizzle-orm/pg-core";

export const modeEnum = pgEnum("mode", [
  "casual",
  "interview",
  "workplace",
  "travel",
  "networking",
  "debate",
  "storytelling",
  "reading",
  "video",
]);

export const difficultyEnum = pgEnum("difficulty", ["beginner", "intermediate", "advanced"]);

export const roleEnum = pgEnum("role", ["user", "assistant"]);

export const analysisStatusEnum = pgEnum("analysis_status", [
  "pending",
  "running",
  "ready",
  "failed",
  "skipped",
]);

export const mistakeCategoryEnum = pgEnum("mistake_category", [
  "grammar",
  "tense",
  "preposition",
  "article",
  "subject_verb",
  "word_choice",
  "collocation",
  "awkward_phrasing",
  "filler",
  "hedge",
  "pronunciation",
  "register",
  "fluency",
]);

export const mistakeStatusEnum = pgEnum("mistake_status", [
  "active",      // user is still making this mistake
  "fixed",       // user has stopped making it (3+ clean sessions in a row)
  "regressed",   // user fixed it then started making it again
  "dismissed",   // user explicitly dismissed it
]);

export const exerciseTypeEnum = pgEnum("exercise_type", [
  "fill_blank",
  "rewrite",
  "minimal_pair",
  "scenario_prompt",
  "shadowing",
  "vocab_swap",
]);

export const exerciseStatusEnum = pgEnum("exercise_status", [
  "queued",      // generated, waiting to be surfaced
  "active",      // surfaced to the user
  "completed",   // user attempted it
  "dismissed",   // user dismissed it
]);

export const goalStatusEnum = pgEnum("goal_status", ["active", "achieved", "abandoned"]);

// ─── Video mode ────────────────────────────────────────────────────────────
// Used by video_attempts (which session was a curated clip vs a user-pasted
// URL) and saved_items (whether the user saved a single word or a full
// sentence/cue line for later study).

export const videoSourceEnum = pgEnum("video_source", ["curated", "user_url"]);

export const savedItemKindEnum = pgEnum("saved_item_kind", ["word", "sentence"]);
