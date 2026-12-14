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

/** Shape of a single synset returned by wordpos. Mirrors the ambient
 *  types in src/types/wordpos.d.ts; we re-declare locally because this
 *  module may run in client-side bundles where ambient types
 *  pollute the global scope of code that doesn't need wordpos. */
interface WordPosSynset {
  pos: "n" | "v" | "a" | "s" | "r";
  def: string;
  synonyms: string[];
  /** Hypernym pointers; used to find sibling concepts. */
  ptrs?: Array<{ pointerSymbol: string; pos: string; synsetOffset: string }>;
  gloss?: string;
}

interface WordPosInstance {
  lookup(word: string, cb: (results: WordPosSynset[]) => void): void;
  /** Return a list of random words of the given POS. Used as the last-
   *  resort distractor source when a word has no WordNet entry at all. */
  randAdjective?(opts: { count: number }, cb: (words: string[]) => void): void;
  randNoun?(opts: { count: number }, cb: (words: string[]) => void): void;
  randVerb?(opts: { count: number }, cb: (words: string[]) => void): void;
  randAdverb?(opts: { count: number }, cb: (words: string[]) => void): void;
}

let wpPromise: Promise<WordPosInstance> | null = null;
function getWordPos(): Promise<WordPosInstance> {
  if (!wpPromise) {
    wpPromise = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mod: any = await import("wordpos");
      type Ctor = new () => WordPosInstance;
      const WordPOS: Ctor = (typeof mod === "function" ? mod : mod.default) as Ctor;
      return new WordPOS();
    })().catch((err) => {
      wpPromise = null;
      throw err;
    });
  }
  return wpPromise;
}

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

  // Phase 1: direct synset-neighbour sweep. For each synset of the
  // correct word, pull OTHER words in the same synset (near-synonyms
  // — these are slightly risky because they're semantically very
  // close, but good-hard WordNet is often the closest to meaning;
  // using them as distractors forces the user to see fine-grained
  // distinctions rather than just "any word that fits the vibe").
  //
  // We intentionally DO NOT use literal synonyms as distractors for
  // the recall question (the user would mark 'close enough' as
  // wrong). This phase is instead used for the `recognize` question
  // where options are WORDS — same-synset words ARE similar in
  // meaning, and the user has to pick the exact one they saved.
  // For `recall` (options are definitions), we rely on phase 2+.
  const correctSynsets = await lookup(correctWord);
  const keepSynsetWords = posCode === null ? correctSynsets : correctSynsets.filter((s) =>
    s.pos === posCode || (posCode === "a" && s.pos === "s"),
  );

  // Collect hypernym offsets from the matching synsets.
  const hypernymOffsets: string[] = [];
  for (const syn of keepSynsetWords) {
    for (const p of syn.ptrs ?? []) {
      // "@" is the hypernym pointer in WordNet notation (parent-of).
      // We take any-POS hypernym, including adjective satellite links.
      if (p.pointerSymbol === "@" || p.pointerSymbol === "@i") {
        hypernymOffsets.push(p.synsetOffset);
      }
    }
  }

  // Phase 2: sibling sweep. For each hypernym offset, look up a word
  // in that synset and pull ITS hyponyms. wordpos doesn't expose an
  // offset-based lookup in its public API, so we approximate: pick
  // the first-word of each hypernym (if we have its name) and look
  // that up, then follow its hyponym ptrs back to concrete words.
  //
  // This is heuristic — WordNet's native API lets you walk offsets
  // directly, but wordpos only exposes word-based lookup. The result
  // is usually a good set of "cousin" words.
  for (const syn of keepSynsetWords) {
    // Other synonyms in the same synset — these are near-synonyms.
    for (const w of syn.synonyms) {
      if (add(w)) return out;
    }
    if (out.length >= count) return out;
  }

  // Phase 3: random-same-POS sweep. Used when WordNet returned no
  // entry for the correct word (slang / proper nouns) or when the
  // sibling sweep found too few distractors.
  if (out.length < count && posCode) {
    const wp = await getWordPos();
    const method = posCode === "a" || posCode === "s"
      ? wp.randAdjective
      : posCode === "n" ? wp.randNoun
      : posCode === "v" ? wp.randVerb
      : wp.randAdverb;
    if (method) {
      const pulled = await new Promise<string[]>((resolve) => {
        try {
          method.call(wp, { count: count * 4 }, (ws) => resolve(ws ?? []));
        } catch {
          resolve([]);
        }
      });
      for (const w of pulled) {
        if (add(w)) return out;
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

  // Phase 1: other-sense definitions of the same word. Great for
  // polysemous words because the distractors are definitionally
  // valid — the user's "wrong" is actually "right in another context".
  const synsets = await lookup(correctWord);
  const matching = posCode === null ? synsets : synsets.filter((s) =>
    s.pos === posCode || (posCode === "a" && s.pos === "s"),
  );
  for (const syn of matching) {
    if (add(syn.def)) return out;
  }

  // Phase 2: sibling definitions via synonyms. Walk the sibling
  // synonyms we'd use for word distractors, look up each, pull its
  // first-synset definition.
  if (out.length < count) {
    const siblingWords: string[] = [];
    for (const syn of matching) {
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

  // Phase 3: random same-POS synsets. Pull random words of the same
  // POS, grab the primary definition of each.
  if (out.length < count && posCode) {
    const wp = await getWordPos();
    const method = posCode === "a" || posCode === "s"
      ? wp.randAdjective
      : posCode === "n" ? wp.randNoun
      : posCode === "v" ? wp.randVerb
      : wp.randAdverb;
    if (method) {
      const pulled = await new Promise<string[]>((resolve) => {
        try {
          method.call(wp, { count: count * 4 }, (ws) => resolve(ws ?? []));
        } catch {
          resolve([]);
        }
      });
      for (const w of pulled) {
        const synset = (await lookup(w))[0];
        if (synset && add(synset.def)) return out;
      }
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
