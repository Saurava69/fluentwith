// FSRS-7 spaced-repetition scheduler, backed by `ts-fsrs` v6.
//
// Replaces the pre-2026 SM-2 implementation. Benchmarks on public review
// logs (open-spaced-repetition/srs-benchmark) show FSRS-7 beats SM-2 on
// predictive accuracy by a meaningful margin and typically needs ~20-30%
// fewer reviews for the same retention. This file keeps the public
// surface intentionally close to the old sm2.ts so route handlers and
// the review UI didn't need rewriting — same `SrsRating` type, same
// four-button UX, same `applyReview(prev, rating, now?)` shape.
//
// The scheduler itself is async to construct (DefaultScheduler() returns
// a Promise — ts-fsrs defers loading its FSRS-7 model config to allow
// per-user parameter overrides later). We cache the promise at module
// scope so only the first review in a Node process pays the construction
// cost; subsequent calls resolve instantly.
//
// Memory-state fields (stability, difficulty, state) live on the
// saved_items row; see src/lib/db/schema/video.ts for the full column
// set. Mapping is near-direct: card.stability → srsStability, etc.
// Dates come from ts-fsrs as `dueAt` / `lastReviewAt` (v6 camelCase),
// NOT the deprecated snake_case `due` / `last_review` from older docs.

import { DefaultScheduler, Rating, State, type Grade } from "ts-fsrs";

/** Four-button UX, unchanged from the SM-2 era. The scheduler maps
 *  these to the FSRS Rating enum (Again=1, Hard=2, Good=3, Easy=4). */
export type SrsRating = "again" | "hard" | "good" | "easy";

/** Minimal FSRS-7 card state we persist. Mirrors the columns in
 *  saved_items — see src/lib/db/schema/video.ts. */
export interface SrsState {
  stability: number;
  /** FSRS-7's fast-stability companion to stability. Required for the
   *  scheduler.review() call; new cards start at 0 and FSRS re-derives
   *  on first grade. */
  stabilityFast: number;
  difficulty: number;
  /** FSRS lifecycle: 0=New, 1=Learning, 2=Review, 3=Relearning. */
  state: number;
  /** Fractional days FSRS decided to schedule from the last grade.
   *  Stored for debug / inspection — `dueAt` is the authoritative source
   *  for "when next?". */
  scheduledDays: number;
  /** Total graded reviews, including lapses. */
  repetitions: number;
  /** Count of Again grades. FSRS uses this to penalise difficulty. */
  lapses: number;
  /** When the next review is due. */
  dueAt: Date;
  /** Most-recent grade time. NULL on an unreviewed item. */
  lastReviewedAt: Date | null;
}

/** The outcome of one applyReview() call. Includes flags the UI uses
 *  to decide which button to flash ("Correct ✓" vs "Again"). */
export interface SrsReviewResult {
  /** Next state to persist. */
  state: SrsState;
  /** True when the grade was Again. UI shows red; stats increment
   *  srsIncorrectCount. */
  wasLapse: boolean;
}

const RATING_TO_FSRS: Record<SrsRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** Internal: the ts-fsrs card shape we hand into scheduler.review(). */
interface FsrsCard {
  stability: number;
  stabilityFast?: number;
  difficulty: number;
  state: number;
  dueAt: Date;
  lastReviewAt: Date | null;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep?: number;
}

// Cache the scheduler promise across route invocations in the same Node
// process. ts-fsrs's DefaultScheduler() is expensive the first time
// (loads parameter table + builds a middleware chain) and is pure w.r.t.
// the options we pass (none — vanilla FSRS-7 defaults).
let schedulerPromise: Promise<Awaited<ReturnType<typeof DefaultScheduler>>> | null = null;
function getScheduler() {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler().catch((err) => {
      // On construction failure, clear the cache so the NEXT call retries.
      // A persistently-broken scheduler bubbles up to the route handler
      // which returns 502 — never swallow silently.
      schedulerPromise = null;
      throw err;
    });
  }
  return schedulerPromise;
}

export async function applyReview(
  prev: SrsState,
  rating: SrsRating,
  now: Date = new Date(),
): Promise<SrsReviewResult> {
  const scheduler = await getScheduler();

  // Start from a scheduler-constructed "new card" shape so every
  // field FSRS-7 insists on (cardId, scheduleStatus, learningStep,
  // stabilityFast, etc.) is present in the right form. Then OVERRIDE
  // the persisted fields we actually carry across sessions.
  //
  // Why: ts-fsrs v6's input-card schema is strict — it rejects a card
  // missing ANY of its expected fields with SRSSchemaError. Rather
  // than enumerate every field and add columns, we let the scheduler
  // build a canonical shape and override only the long-term state.
  // If ts-fsrs ever adds a new field, this code keeps working without
  // a schema migration (new field just defaults to the scheduler's
  // value).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base = scheduler.newCard({ now }) as any;
  const card = {
    ...base,
    stability: prev.stability,
    stabilityFast: prev.stabilityFast || prev.stability,
    difficulty: prev.difficulty,
    state: prev.state,
    dueAt: prev.dueAt,
    lastReviewAt: prev.lastReviewedAt,
    reps: prev.repetitions,
    lapses: prev.lapses,
    scheduledDays: prev.scheduledDays,
  };

  // ts-fsrs's review() signature expects `{ card, grade, now }`.
  // `grade` is the Rating enum value (number). It returns
  // `{ card: nextCard, revlog }`. We throw away the revlog — storing
  // the review history as a separate table would be a nice follow-up
  // (per-card history unlocks the FSRS parameter optimiser) but is
  // out of scope for this migration.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = scheduler.review({ card: card as any, grade: RATING_TO_FSRS[rating], now });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const next = result.card as any;

  return {
    state: {
      stability: next.stability,
      // FSRS-7's output card always carries stabilityFast; default to 0
      // if a mock/variant scheduler ever omits it so the type stays
      // sound.
      stabilityFast: typeof next.stabilityFast === "number" ? next.stabilityFast : 0,
      difficulty: next.difficulty,
      state: next.state,
      scheduledDays: next.scheduledDays,
      repetitions: next.reps,
      lapses: next.lapses,
      dueAt: next.dueAt instanceof Date ? next.dueAt : new Date(next.dueAt),
      lastReviewedAt: next.lastReviewAt instanceof Date
        ? next.lastReviewAt
        : (next.lastReviewAt ? new Date(next.lastReviewAt) : now),
    },
    wasLapse: rating === "again",
  };
}

/** Convenience: read the SRS columns off a saved_items row. */
export function srsStateFromRow(row: {
  srsStability: number;
  srsStabilityFast: number;
  srsDifficulty: number;
  srsState: number;
  srsScheduledDays: number;
  srsRepetitions: number;
  srsLapses: number;
  srsDueAt: Date;
  srsLastReviewedAt: Date | null;
}): SrsState {
  return {
    stability: row.srsStability,
    stabilityFast: row.srsStabilityFast,
    difficulty: row.srsDifficulty,
    state: row.srsState,
    scheduledDays: row.srsScheduledDays,
    repetitions: row.srsRepetitions,
    lapses: row.srsLapses,
    dueAt: row.srsDueAt,
    lastReviewedAt: row.srsLastReviewedAt,
  };
}

/** Semantic mapping of the FSRS state integer to a human-readable
 *  label. Useful for UI chips and debugging. */
export function srsStateLabel(stateInt: number): "new" | "learning" | "review" | "relearning" {
  switch (stateInt) {
    case State.New: return "new";
    case State.Learning: return "learning";
    case State.Review: return "review";
    case State.Relearning: return "relearning";
    default: return "new";
  }
}
