// Build a review question for a saved item.
//
// Pure of DB access; MAY touch WordNet (via distractors.ts → wordpos)
// to source semantically-plausible wrong answers. The route handler
// calls this with the item being reviewed plus a small pool of other
// saves (which we now use mostly as a fallback — WordNet is the
// primary distractor source).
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
//
// Why WordNet for distractors (new Dec 2026): the pre-upgrade generator
// pulled every distractor from the user's other saved words. On a deck
// of 20 that's 3 same-POS candidates at best, and the user recognizes
// their own saves by vibe — elimination beats comprehension. WordNet
// gives us "plausible-but-wrong" words (same part of speech, same
// hypernym) that force the user to actually read the question. See
// src/lib/srs/distractors.ts for the sourcing details.

import type { SavedItemRow } from "@/lib/db/schema/video";
import { wordDistractors, definitionDistractors, posOf } from "./distractors";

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
 *  current repetitions count. A user reviewing the same word multiple
 *  times in a row gets a different angle each time. */
export function pickQuestionType(item: SavedItemRow): QuestionType {
  if (item.kind === "sentence") return "paraphrase";
  const types: QuestionType[] = ["recall", "recognize", "cloze"];
  // srsRepetitions starts at 0 for an unreviewed item.
  const idx = item.srsRepetitions % types.length;
  return types[idx]!;
}

interface BuildOpts {
  /** A pool of OTHER saved items belonging to the same user. Used as
   *  a FALLBACK when WordNet can't produce enough distractors (slang,
   *  proper nouns, very rare words). Also the primary source for the
   *  sentence paraphrase type — WordNet has no meaningful contribution
   *  to sentence-level distractors. */
  others: SavedItemRow[];
  /** Override - useful in tests. Defaults to the type pickQuestionType
   *  would return for this repetitions count. */
  type?: QuestionType;
}

export async function buildQuestion(item: SavedItemRow, opts: BuildOpts): Promise<ReviewQuestion> {
  const type = opts.type ?? pickQuestionType(item);
  const def = item.definitionSnapshot;

  // Sentence-kind items are no longer quizzed. The listDueForReview
  // query filters them out server-side, so this branch only fires if
  // a caller handed us a sentence item directly (e.g. a future
  // per-item review URL). Degrade to a "read-only recall" card: the
  // sentence IS both prompt and correct answer, with a single
  // placeholder option. The UI's grade buttons still work — this is
  // effectively "did I retain this sentence? press Good."
  if (item.kind === "sentence" && def.kind === "sentence") {
    const text = item.surface || def.paraphrase || def.explanation;
    return {
      itemId: item.id,
      type: "paraphrase",
      prompt: text,
      options: [text],
      correctAnswer: text,
    };
  }

  if (item.kind === "word" && def.kind === "word") {
    const pos = posOf(item);

    if (type === "recall") {
      // Prompt is the word; options are definitions. Distractors
      // should be alternative DEFINITIONS that could plausibly fit the
      // word's shape but mean something else. WordNet's polysemous
      // senses (other definitions of the same word) and sibling-word
      // definitions produce a stronger pool than other saved
      // definitions.
      const correct = def.definition;
      const distractors = await definitionDistractors(item.headword, correct, pos, 3);
      // Belt-and-braces: if WordNet returned nothing, backfill from
      // the user's other saves (preserves pre-upgrade behavior for
      // slang / proper-noun saves).
      if (distractors.length < 3) {
        for (const o of opts.others) {
          if (o.id === item.id || o.kind !== "word") continue;
          const d = o.definitionSnapshot;
          if (d.kind !== "word" || !d.definition) continue;
          if (!distractors.includes(d.definition)) distractors.push(d.definition);
          if (distractors.length >= 3) break;
        }
      }
      return {
        itemId: item.id,
        type,
        prompt: item.surface,
        options: buildOptions(correct, distractors, 4),
        correctAnswer: correct,
      };
    }

    if (type === "recognize") {
      // Prompt is the definition; options are words. Distractors
      // should be same-POS words that are plausible but not
      // synonyms. wordDistractors handles that.
      const correct = item.surface;
      const distractors = await wordDistractors(item.headword, pos, 3, [item.surface]);
      if (distractors.length < 3) {
        for (const o of opts.others) {
          if (o.id === item.id || o.kind !== "word") continue;
          if (!distractors.includes(o.surface)) distractors.push(o.surface);
          if (distractors.length >= 3) break;
        }
      }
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
        return await buildQuestion(item, { others: opts.others, type: "recall" });
      }
      const blanked = item.cueText.replace(re, "_____");
      const correct = item.surface;
      // Cloze distractors should also be same-POS. Reuse the word
      // generator; its output already filters to single-word entries.
      const distractors = await wordDistractors(item.headword, pos, 3, [item.surface]);
      if (distractors.length < 3) {
        for (const o of opts.others) {
          if (o.id === item.id || o.kind !== "word") continue;
          if (!distractors.includes(o.surface)) distractors.push(o.surface);
          if (distractors.length >= 3) break;
        }
      }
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
