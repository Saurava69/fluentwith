// SM-2 spaced-repetition algorithm.
//
// Pure logic, no DB or side effects. The route handler reads the
// current state off saved_items, calls applyReview(), and writes the
// new state back in one UPDATE. Keeping this file framework-agnostic
// means we can unit-test it against the original Anki test vectors
// without spinning up a database.
//
// Reference: SuperMemo SM-2 (Wozniak 1990) as adapted by Anki:
//   https://en.wikipedia.org/wiki/SuperMemo#Algorithm_SM-2
//
// Quality grades (q):
//   5 = perfect recall, easy
//   4 = correct with hesitation
//   3 = correct with serious difficulty
//   2 = incorrect, but the answer felt familiar
//   1 = incorrect, the answer was forgotten
//   0 = complete blackout
// Anki's modern UI maps four buttons:
//   "Again" → 1   (lapse, reset interval to 1d)
//   "Hard"  → 3   (success but barely)
//   "Good"  → 4   (success)
//   "Easy"  → 5   (success, bigger ease bump)
//
// Anything <3 counts as a lapse: repetitions resets to 0 and interval
// resets to 1 day. Anything ≥3 advances the schedule.

export type SrsRating = "again" | "hard" | "good" | "easy";

export interface SrsState {
  /** [1.3, ∞). Starts at 2.5. Drops on hard/lapse, rises on easy. */
  ease: number;
  /** Days until next review. 0 means "due now" (a never-reviewed item). */
  intervalDays: number;
  /** Consecutive successful graded reviews. 0 means lapsed or untouched. */
  repetitions: number;
  /** When the next review is due. */
  dueAt: Date;
  /** Most-recent grade time. NULL on a never-reviewed item. */
  lastReviewedAt: Date | null;
}

const RATING_QUALITY: Record<SrsRating, number> = {
  again: 1, // lapse
  hard: 3,
  good: 4,
  easy: 5,
};

const EASE_FLOOR = 1.3;

export function ratingToQuality(rating: SrsRating): number {
  return RATING_QUALITY[rating];
}

/**
 * Apply a review grade to the current SRS state and return the new state.
 *
 * @param prev    current state (pulled from saved_items row)
 * @param rating  user's grade button
 * @param now     current time (override for tests; defaults to new Date())
 */
export function applyReview(
  prev: SrsState,
  rating: SrsRating,
  now: Date = new Date(),
): SrsState {
  const q = ratingToQuality(rating);

  // SM-2 ease update. Same formula whether or not it's a lapse.
  // The 0.1 - (5-q)*(0.08 + (5-q)*0.02) term is positive for q≥4,
  // zero for q=3, negative for q<3 - that's why hard cards crush ease.
  const easeRaw = prev.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
  const nextEase = Math.max(EASE_FLOOR, easeRaw);

  let nextRepetitions: number;
  let nextIntervalDays: number;

  if (q < 3) {
    // Lapse. Reset and re-show tomorrow.
    nextRepetitions = 0;
    nextIntervalDays = 1;
  } else {
    nextRepetitions = prev.repetitions + 1;
    if (nextRepetitions === 1) {
      nextIntervalDays = 1;
    } else if (nextRepetitions === 2) {
      nextIntervalDays = 6;
    } else {
      // Multiplicative growth from the prior interval.
      nextIntervalDays = Math.round(prev.intervalDays * nextEase);
    }
    // Cap the interval to keep things sane. A year is plenty for the
    // longest mature card; beyond that the user has effectively
    // mastered it and re-saving is fine if it ever resurfaces.
    nextIntervalDays = Math.min(nextIntervalDays, 365);
  }

  const dueAt = new Date(now.getTime() + nextIntervalDays * 24 * 60 * 60 * 1000);

  return {
    ease: nextEase,
    intervalDays: nextIntervalDays,
    repetitions: nextRepetitions,
    dueAt,
    lastReviewedAt: now,
  };
}

/** Convenience: read the SRS columns off a saved_items row. */
export function srsStateFromRow(row: {
  srsEase: number;
  srsIntervalDays: number;
  srsRepetitions: number;
  srsDueAt: Date;
  srsLastReviewedAt: Date | null;
}): SrsState {
  return {
    ease: row.srsEase,
    intervalDays: row.srsIntervalDays,
    repetitions: row.srsRepetitions,
    dueAt: row.srsDueAt,
    lastReviewedAt: row.srsLastReviewedAt,
  };
}
