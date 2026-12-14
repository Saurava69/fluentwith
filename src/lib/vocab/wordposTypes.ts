// Shared wordpos type declarations used by both src/lib/vocab/wordnet.ts
// and src/lib/srs/distractors.ts. Mirrors the ambient types in
// src/types/wordpos.d.ts but is re-declared here so modules that only
// need the narrow shape don't pull in the global declaration.

/** Shape of a single synset result from wordpos's `.lookup()`
 *  callback, trimmed to the fields we actually read. */
export interface WordPosSynset {
  /** Part-of-speech code:
   *    'n' = noun
   *    'v' = verb
   *    'a' = adjective
   *    's' = satellite adjective (treat as adjective)
   *    'r' = adverb */
  pos: "n" | "v" | "a" | "s" | "r";
  /** Clean definition string. */
  def: string;
  /** Synonyms INCLUDING the headword itself — callers must strip
   *  before display. */
  synonyms: string[];
  /** Real example sentences from WordNet (usually 0-2 per synset). */
  exp?: string[];
  /** Hypernym / etc. pointers; used by distractors.ts to walk the
   *  WordNet graph for sibling-concept distractors. */
  ptrs?: Array<{ pointerSymbol: string; pos: string; synsetOffset: string }>;
}

/** The subset of the wordpos constructor's instance API we use. */
export interface WordPosInstance {
  /** wordpos is callback-based; promisify at call sites. */
  lookup(word: string, cb: (results: WordPosSynset[]) => void): void;
  /** Random same-POS word helpers. Used by distractors.ts as the
   *  last-resort pool when a word has no WordNet entry at all. */
  randAdjective?(opts: { count: number }, cb: (words: string[]) => void): void;
  randNoun?(opts: { count: number }, cb: (words: string[]) => void): void;
  randVerb?(opts: { count: number }, cb: (words: string[]) => void): void;
  randAdverb?(opts: { count: number }, cb: (words: string[]) => void): void;
}
