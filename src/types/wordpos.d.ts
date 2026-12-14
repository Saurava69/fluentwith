// Minimal ambient declaration for `wordpos` (no official @types package).
//
// wordpos is a callback-based WordNet wrapper. We only use its
// `lookup()` method server-side in src/lib/vocab/wordnet.ts, which
// promisifies it. Extend this file if we start calling additional
// wordpos methods (getPOS, isNoun, rand, etc.).
//
// Keep in sync with the shape documented at
// https://github.com/moos/wordpos — the shape is loosely typed in
// their JS source, so expect new fields to require widening here.

declare module "wordpos" {
  interface WordPosSynset {
    /** Part-of-speech tag: 'n'=noun, 'v'=verb, 'a'=adjective,
     *  's'=satellite-adjective (treat as adjective), 'r'=adverb. */
    pos: "n" | "v" | "a" | "s" | "r";
    /** Clean learner-friendly definition. */
    def: string;
    /** Synonyms INCLUDING the headword itself — strip before display. */
    synonyms: string[];
    /** Real example sentences from WordNet. 0-2 per synset is typical. */
    exp?: string[];
    /** Internal WordNet offset — not useful to downstream consumers. */
    synsetOffset?: string;
    /** "adj.all", "noun.person", etc. — WordNet's lexical file name. */
    lexName?: string;
  }

  class WordPOS {
    constructor(options?: Record<string, unknown>);
    lookup(word: string, cb: (results: WordPosSynset[]) => void): void;
  }

  export = WordPOS;
}
