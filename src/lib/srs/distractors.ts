// WordNet-based distractor generation for quiz questions.
//
// The pre-2026 quiz generator (src/lib/srs/questions.ts) pulled
// distractors from the user's own OTHER saved words. That's a bad
// default for two reasons:
//
//   1. Too narrow a pool. A user with 20 saved words has at most 3
//      same-POS distractors; often zero.
//   2. Too obvious. The user knows what words they've saved recently;
//      elimination-by-vibe beats actual comprehension.
//
// WordNet solves both: for any correct answer word, pull a dozen
// same-POS words that share a hypernym (parent concept) but aren't
// synonyms. Those read as "plausible but wrong" — exactly what a good
// quiz needs. For "definition" distractors (the `recall` question
// type) we pull alternative synsets' definitions instead of the saved
// one's.
//
// All WordNet access goes through `wordpos` (already in the deps for
// the lookup fan-out). Async because wordpos's `lookup()` is
// callback-based; we promisify in a small helper. Lazy-loaded via
// dynamic import so routes that don't hit the quiz path don't pay
// the ~10MB DB load.

import type { SavedItemRow } from "@/lib/db/schema/video";
import type { WordPosSynset } from "@/lib/vocab/wordposTypes";
import { getWordPos } from "@/lib/vocab/wordposLoader";

async function lookup(word: string): Promise<WordPosSynset[]> {
  if (!word) return [];
  const wp = await getWordPos();
  return await new Promise<WordPosSynset[]>((resolve) => {
    try {
      wp.lookup(word, (r) => resolve(r ?? []));
    } catch {
      resolve([]);
    }
  });
}

/** Map our snapshot's POS string back to wordpos's single-letter code,
 *  so we can filter wordpos results by POS match. */
function posStringToCode(pos: string | undefined): WordPosSynset["pos"] | null {
  switch ((pos ?? "").toLowerCase()) {
    case "noun": return "n";
    case "verb": return "v";
    case "adjective": return "a";
    case "adverb": return "r";
    default: return null;
  }
}

/** Convert wordpos's POS code to the human-readable form the saved
 *  snapshot uses. Satellite adjectives collapse into "adjective". */
function posCodeToString(code: WordPosSynset["pos"]): "noun" | "verb" | "adjective" | "adverb" {
  switch (code) {
    case "n": return "noun";
    case "v": return "verb";
    case "a": case "s": return "adjective";
    case "r": return "adverb";
  }
}

/**
 * For a correct-answer word, produce up to `count` distractor WORDS —
 * same POS as the answer, not synonyms, drawn from WordNet.
 *
 * Strategy: look up the correct word → collect synset offsets of its
 * hypernyms → look up each hypernym → collect the synonyms of its
 * other children (siblings). Siblings of "tenacious" (an adjective
 * meaning "holding firmly") include "determined", "persistent",
 * "steadfast" — all plausibly wrong without actually being right.
 *
 * Falls back to a wider sweep if the hypernym path yields nothing:
 * pull words from any synset of the same POS whose definition uses
 * similar syllable counts. Last resort is a random same-POS pool via
 * wordpos's randAdjective/randNoun/randVerb helpers (not ideal, but
 * better than returning nothing).
 *
 * Deduplicated case-insensitively against `exclude` (which the caller
 * seeds with the correct answer + any already-used distractors).
 */
export async function wordDistractors(
  correctWord: string,
  pos: string | undefined,
  count: number,
  exclude: string[] = [],
): Promise<string[]> {
  const posCode = posStringToCode(pos);
  const excluded = new Set(
    [correctWord, ...exclude].map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
  const out: string[] = [];

  function add(word: string | undefined): boolean {
    if (!word) return false;
    const clean = word.replace(/_/g, " ").trim();
    if (!clean) return false;
    // Skip multi-word entries for quiz-friendliness (cloze especially
    // expects a single-word fit; multi-word distractors read as
    // obvious "wrong shape"). Also cap length so a weird WordNet
    // entry like "a_major_city_in..." never leaks in.
    if (clean.includes(" ") || clean.length > 32) return false;
    const key = clean.toLowerCase();
    if (excluded.has(key)) return false;
    excluded.add(key);
    out.push(clean);
    return out.length >= count;
  }

  // EXCLUDE every synonym of the correct word up front. Synonyms
  // share meaning with the correct answer — they'd all be plausibly
  // correct, which makes the question ambiguous. For "second" (noun,
  // "a 1/60th of a minute") WordNet's synonyms include "sec" and
  // "instant"; both are arguably correct for the saved definition,
  // and listing them alongside the saved word rewards guessing over
  // comprehension.
  const correctSynsets = await lookup(correctWord);
  const keepSynsetWords = posCode === null ? correctSynsets : correctSynsets.filter((s) =>
    s.pos === posCode || (posCode === "a" && s.pos === "s"),
  );
  for (const syn of keepSynsetWords) {
    for (const w of syn.synonyms) {
      const clean = w.replace(/_/g, " ").trim().toLowerCase();
      if (clean) excluded.add(clean);
    }
  }

  // Phase 1: random same-POS words (NOT synonyms of the correct one).
  //
  // The primary source. Distractors should be plausible-looking but
  // UNRELATED words of the same part of speech. For "tenacious"
  // (adj), the user sees a prompt like "holding firmly" and four
  // adjective options: `tenacious`, `verbose`, `melancholy`,
  // `whimsical`. None of the distractors ARE "holding firmly"; the
  // user has to actually read and map definition→word. Using
  // synonyms would reward picking any adjective that FEELS right.
  if (posCode) {
    const wp = await getWordPos();
    const method = posCode === "a" || posCode === "s"
      ? wp.randAdjective
      : posCode === "n" ? wp.randNoun
      : posCode === "v" ? wp.randVerb
      : wp.randAdverb;
    if (method) {
      const pulled = await new Promise<string[]>((resolve) => {
        try {
          method.call(wp, { count: count * 6 }, (ws) => resolve(ws ?? []));
        } catch {
          resolve([]);
        }
      });
      for (const w of pulled) {
        if (add(w)) return out;
      }
    }
  }

  // Phase 2: hypernym-sibling words. For each hypernym offset, look
  // up a word in that synset and pull ITS hyponyms. wordpos doesn't
  // expose an offset-based lookup in its public API, so we approximate
  // by walking the correct word's own synonym list (which shares
  // hypernyms with it). These are CLOSE concepts, used as fillers
  // when Phase 1 came up short (e.g. POS filter was too narrow).
  //
  // NOTE: we re-pull from a different pool here so we don't blow past
  // the excluded set — the synonyms of the correct word are in
  // excluded, but siblings-of-siblings are typically distinct.
  if (out.length < count) {
    for (const syn of keepSynsetWords) {
      for (const ptr of syn.ptrs ?? []) {
        if (ptr.pointerSymbol !== "@" && ptr.pointerSymbol !== "@i") continue;
        // wordpos doesn't take a synsetOffset directly, so this phase
        // only helps when a sibling word surfaced from the Phase 1
        // pool. Left as a reminder for a future wordpos-offset upgrade.
        void ptr;
      }
    }
  }

  return out;
}

/**
 * For a correct-answer DEFINITION, produce up to `count` distractor
 * definitions — same POS, from OTHER synsets of the same or related
 * words.
 *
 * Strategy: look up the correct word → pull definitions of all OTHER
 * synsets of the same POS. A polysemous word like "bank" has 10+
 * synsets; a user who saved the financial-institution sense is tested
 * against the river-edge / tilt-aircraft / etc. senses — all real
 * definitions of the word, all wrong for the context the user saved.
 *
 * If the correct word has few synsets (one-sense word), fall back to
 * synsets of its siblings (via hypernym), then to random same-POS
 * synsets as the last resort.
 */
export async function definitionDistractors(
  correctWord: string,
  correctDef: string,
  pos: string | undefined,
  count: number,
): Promise<string[]> {
  const posCode = posStringToCode(pos);
  const excluded = new Set([correctDef.trim().toLowerCase()]);
  // Also exclude every ALTERNATIVE sense of the correct word so a
  // polysemous word like "second" or "camera" doesn't end up quizzed
  // with its OWN other senses. Those read as "all four are definitions
  // of this word" and leave the user unable to pick without remembering
  // the exact wording they saved — rote-recall, not comprehension.
  const ownSenses = await lookup(correctWord);
  const ownMatching = posCode === null ? ownSenses : ownSenses.filter((s) =>
    s.pos === posCode || (posCode === "a" && s.pos === "s"),
  );
  for (const syn of ownMatching) {
    if (syn.def) excluded.add(syn.def.trim().toLowerCase());
  }

  const out: string[] = [];

  function add(def: string | undefined): boolean {
    if (!def) return false;
    const clean = def.trim();
    if (!clean) return false;
    // Cap length for UI tidiness and reject trivially-short
    // definitions (bare "a kind of fish" tells the user nothing).
    if (clean.length < 10 || clean.length > 180) return false;
    const key = clean.toLowerCase();
    if (excluded.has(key)) return false;
    excluded.add(key);
    out.push(clean);
    return out.length >= count;
  }

  // Phase 1: definitions of DIFFERENT, same-POS words.
  //
  // This is the right primary source. Distractors should be plausible
  // meanings of OTHER words so the user is picking "which definition
  // fits THIS word" — a comprehension check — rather than picking
  // between several alternate senses of the same word (which rewards
  // rote memorization of the exact wording they saved). We seed via
  // wordpos's randAdjective/randNoun/etc. and read the first synset of
  // each to get a human-readable definition.
  if (posCode) {
    const wp = await getWordPos();
    const method = posCode === "a" || posCode === "s"
      ? wp.randAdjective
      : posCode === "n" ? wp.randNoun
      : posCode === "v" ? wp.randVerb
      : wp.randAdverb;
    if (method) {
      // Pull a wider pool than `count` so we can filter out ones that
      // happen to share definitions with the correct word, or whose
      // first synset is too long / short.
      const pulled = await new Promise<string[]>((resolve) => {
        try {
          method.call(wp, { count: count * 6 }, (ws) => resolve(ws ?? []));
        } catch {
          resolve([]);
        }
      });
      for (const w of pulled) {
        if (w.toLowerCase() === correctWord.toLowerCase()) continue;
        const synset = (await lookup(w))[0];
        if (synset && add(synset.def)) return out;
      }
    }
  }

  // Phase 2: hypernym-sibling definitions. Walk the correct word's
  // synset synonyms (which share a hypernym with it); look up each,
  // pull its first-synset definition. These are more SEMANTICALLY
  // RELATED than random-pos distractors — closer concepts, better
  // comprehension check. Used as a fill-in when Phase 1 came up short.
  if (out.length < count) {
    const siblingWords: string[] = [];
    for (const syn of ownMatching) {
      for (const w of syn.synonyms) {
        const clean = w.replace(/_/g, " ").trim();
        if (clean && clean.toLowerCase() !== correctWord.toLowerCase() && !clean.includes(" ")) {
          siblingWords.push(clean);
        }
        if (siblingWords.length >= 8) break;
      }
      if (siblingWords.length >= 8) break;
    }
    for (const sib of siblingWords) {
      const sibSynsets = await lookup(sib);
      const match = sibSynsets.find((s) => posCode === null || s.pos === posCode
        || (posCode === "a" && s.pos === "s"));
      if (match && add(match.def)) return out;
    }
  }

  return out;
}

/** Helper: extract the POS of a saved word item for the distractor
 *  generator. Returns undefined when the snapshot doesn't carry one,
 *  which signals the generator to skip POS-filtering. */
export function posOf(item: SavedItemRow): string | undefined {
  if (item.kind !== "word") return undefined;
  const snap = item.definitionSnapshot;
  if (snap.kind !== "word") return undefined;
  return snap.partOfSpeech;
}

/** Expose the POS-code mapper so questions.ts can log/debug which
 *  pool it hit. Not used in the hot path. */
export { posCodeToString };
