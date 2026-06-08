// Build a review question for a saved item.
//
// Pure logic. The route handler / drill UI passes in:
//   - the item being reviewed
//   - a small pool of "other" items (used as distractors for
//     multiple-choice options)
//   - the question type to build
// and gets back a structured question. No LLM, no DB.
//
// Question types per kind:
//
//   word kind (3 types, picked round-robin per repetition):
//     "recall"    - prompt: the word in context. Options: definitions
//                   (correct + 3 distractors). User picks the right one.
//     "recognize" - prompt: the definition. Options: words (correct + 3
//                   distractors). User picks the right one.
//     "cloze"     - prompt: the cue text with the surface masked. User
//                   picks the right word from 4 options.
//
//   sentence kind (1 type):
//     "paraphrase" - prompt: the sentence. Options: paraphrases (correct
//                   + 3 distractors from other saved sentences).

import type { SavedItemRow } from "@/lib/db/schema/video";

export type QuestionType = "recall" | "recognize" | "cloze" | "paraphrase";

export interface ReviewQuestion {
  itemId: string;
  type: QuestionType;
  /** Human-readable prompt to show the user. */
  prompt: string;
  /** Multi-choice options in display order. The first element is the
   *  correct answer; the UI shuffles before render. */
  options: string[];
  /** Correct option's text - the UI compares against this rather than
   *  trusting the index after a shuffle. */
  correctAnswer: string;
}

/** Cycle through the three word-kind question types based on the
 *  current SM-2 repetitions count. A user reviewing the same word
 *  multiple times in a row gets a different angle each time. */
export function pickQuestionType(item: SavedItemRow): QuestionType {
  if (item.kind === "sentence") return "paraphrase";
  const types: QuestionType[] = ["recall", "recognize", "cloze"];
  // srsRepetitions starts at 0 for an unreviewed item.
  const idx = item.srsRepetitions % types.length;
  return types[idx]!;
}

interface BuildOpts {
  /** A pool of OTHER saved items belonging to the same user. Used to
   *  draw distractors. We pull from saves rather than a generic
   *  vocabulary list because user-saved words are by definition the
   *  ones in their head, making distractors realistic. */
  others: SavedItemRow[];
  /** Override - useful in tests. Defaults to the type pickQuestionType
   *  would return for this repetitions count. */
  type?: QuestionType;
}

export function buildQuestion(item: SavedItemRow, opts: BuildOpts): ReviewQuestion {
  const type = opts.type ?? pickQuestionType(item);
  const def = item.definitionSnapshot;

  if (item.kind === "sentence" && def.kind === "sentence") {
    const correct = def.paraphrase || def.explanation || item.surface;
    const distractors = opts.others
      .filter((o) => o.id !== item.id && o.kind === "sentence")
      .map((o) => {
        const d = o.definitionSnapshot;
        return d.kind === "sentence" ? (d.paraphrase || d.explanation) : "";
      })
      .filter(Boolean) as string[];
    return {
      itemId: item.id,
      type: "paraphrase",
      prompt: item.surface,
      options: buildOptions(correct, distractors, 4),
      correctAnswer: correct,
    };
  }

  if (item.kind === "word" && def.kind === "word") {
    if (type === "recall") {
      const correct = def.definition;
      const distractors = opts.others
        .filter((o) => o.id !== item.id && o.kind === "word")
        .map((o) => (o.definitionSnapshot.kind === "word" ? o.definitionSnapshot.definition : ""))
        .filter(Boolean) as string[];
      return {
        itemId: item.id,
        type,
        prompt: item.surface,
        options: buildOptions(correct, distractors, 4),
        correctAnswer: correct,
      };
    }
    if (type === "recognize") {
      const correct = item.surface;
      const distractors = opts.others
        .filter((o) => o.id !== item.id && o.kind === "word")
        .map((o) => o.surface);
      return {
        itemId: item.id,
        type,
        prompt: def.definition,
        options: buildOptions(correct, distractors, 4),
        correctAnswer: correct,
      };
    }
    if (type === "cloze") {
      // Hide the surface form anywhere it appears in the cue text.
      // Case-insensitive replace, word-boundary so "go" doesn't blank
      // "going" partially. If the cue doesn't contain the surface
      // (rare, but possible if the user saved a different inflection),
      // fall back to "recall".
      const re = new RegExp(`\\b${escapeRe(item.surface)}\\b`, "gi");
      if (!re.test(item.cueText)) {
        return buildQuestion(item, { others: opts.others, type: "recall" });
      }
      const blanked = item.cueText.replace(re, "_____");
      const correct = item.surface;
      const distractors = opts.others
        .filter((o) => o.id !== item.id && o.kind === "word")
        .map((o) => o.surface);
      return {
        itemId: item.id,
        type,
        prompt: blanked,
        options: buildOptions(correct, distractors, 4),
        correctAnswer: correct,
      };
    }
  }

  // Defensive default - mismatched kind/snapshot. Surface as a recall
  // with the cue as the only "correct" option plus the
  // (none of the above) placeholder, rather than throwing.
  return {
    itemId: item.id,
    type: "recall",
    prompt: item.surface,
    options: buildOptions(item.cueText || item.surface, [], 2),
    correctAnswer: item.cueText || item.surface,
  };
}

/** Dedupe (case-insensitive) and clamp to at most `max` entries. The
 *  first element of `xs` is preserved as element 0 (the canonical
 *  correct answer); the UI shuffles before render. Unlike a naive
 *  pad-to-n, we shrink the option list to what we actually have when
 *  distractors are scarce - showing literal "—" placeholders alongside
 *  one real distractor would let the user game the question by
 *  elimination. The minimum is 2 (correct + at least one alternative);
 *  if we can't even hit 2, the caller falls back to a generic placeholder
 *  distractor.
 *
 *  Returns at most `max` items, at least 1 (the correct answer). */
function dedupeClamped(xs: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    const key = x.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(x);
    if (out.length === max) break;
  }
  return out;
}

/** Build the option list for a question. Tries for `target` total
 *  options, falls back to "correct + the empty-pool placeholder" when
 *  the user hasn't saved enough other items yet. */
function buildOptions(correct: string, distractors: string[], target: number): string[] {
  const pool = dedupeClamped([correct, ...distractors], target);
  if (pool.length >= 2) return pool;
  // No real distractors at all: keep it a 2-option question with a
  // synthetic wrong answer so the user has something to pick against.
  // The placeholder is "(none of the above)" - clearly not a valid
  // answer, but prevents a degenerate single-option render.
  return [correct, "(none of the above)"];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
