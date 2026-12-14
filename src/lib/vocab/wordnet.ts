// WordNet lookup via `wordpos` (local, bundled WordNet 3.1 database).
//
// Used as a FILL-IN provider in the fan-out in dictionary.ts:
//   - When Free Dictionary has a definition but no synonyms, we backfill
//     from WordNet.
//   - When Free Dictionary has no entry at all (404), we fall back to
//     WordNet to produce a best-effort definition + synonyms + example.
//
// WordNet does NOT carry audio URLs or IPA; those fields are left
// undefined when a result comes from WordNet alone.
//
// Lazy-loaded via dynamic `import()` from `wordpos` so the ~10MB DB
// isn't paid on every cold start of the lookup route — only the first
// WordNet fallback in a given Node process pays the index-load cost
// (~200ms), subsequent lookups are instant.

import type { WordDefinition } from "./freeDictionary";

/** Shape of a single synset result from wordpos, trimmed to what we read. */
interface WordPosSynset {
  /** Part-of-speech: 'n'=noun, 'v'=verb, 'a'=adjective, 's'=satellite-adjective, 'r'=adverb. */
  pos: "n" | "v" | "a" | "s" | "r";
  /** Clean definition. */
  def: string;
  /** Synonyms including the headword itself — strip before display. */
  synonyms: string[];
  /** Real example sentences from WordNet (usually 0-2 per synset). */
  exp?: string[];
}

interface WordPosInstance {
  // wordpos is callback-based; we promisify in the wrapper.
  lookup(word: string, cb: (results: WordPosSynset[]) => void): void;
}

/** Singleton — wordpos lazy-loads its fast-index files on first use.
 *  Reusing the same instance avoids reloading the index per call. */
let wpPromise: Promise<WordPosInstance> | null = null;

async function getWordPos(): Promise<WordPosInstance> {
  if (!wpPromise) {
    wpPromise = (async () => {
      // Dynamic import so bundlers can tree-shake and so cold-start
      // cost only hits paths that actually need WordNet. wordpos is
      // a CommonJS module using `module.exports = WordPOS` (export=
      // in the .d.ts); under `esModuleInterop` TS exposes it on the
      // synthetic default when imported with namespace import, so
      // either the module or its .default is the constructor.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mod: any = await import("wordpos");
      type Ctor = new () => WordPosInstance;
      const WordPOS: Ctor = (typeof mod === "function" ? mod : mod.default) as Ctor;
      return new WordPOS();
    })().catch((err) => {
      // Clear the cache so a later call can retry — otherwise one
      // transient failure poisons the process until restart.
      wpPromise = null;
      throw err;
    });
  }
  return wpPromise;
}

/**
 * Map wordpos POS codes to the strings we store elsewhere. Satellite
 * adjectives ('s') collapse into 'adjective' — the distinction only
 * matters for WordNet's internal hierarchy, not for a learner-facing UI.
 */
function mapPos(pos: WordPosSynset["pos"]): string | undefined {
  switch (pos) {
    case "n": return "noun";
    case "v": return "verb";
    case "a": case "s": return "adjective";
    case "r": return "adverb";
  }
}

/**
 * Full-fallback lookup — produce a complete WordDefinition when Free
 * Dictionary has no entry. Returns null when WordNet also has nothing.
 *
 * Caller is responsible for setting `sourceWord = "wordnet"` and
 * stamping `sources` fields accordingly.
 */
export async function lookupWordNet(lemma: string): Promise<WordDefinition | null> {
  if (!lemma) return null;
  let results: WordPosSynset[];
  try {
    const wp = await getWordPos();
    results = await new Promise<WordPosSynset[]>((resolve) => {
      wp.lookup(lemma, (r) => resolve(r ?? []));
    });
  } catch {
    // Index missing (postinstall didn't run) or disk error — degrade
    // to "WordNet unavailable" by returning null. The outer fan-out
    // treats this the same as a miss.
    return null;
  }
  if (!results.length) return null;

  // Pick the first synset as the primary (wordpos orders by frequency
  // of use within WordNet). Collect synonyms and examples across ALL
  // synsets up to our caps so a polysemous word surfaces its spread.
  const primary = results[0];
  const synonymSet = new Set<string>();
  const lemmaLower = lemma.toLowerCase();
  for (const syn of results) {
    for (const s of syn.synonyms ?? []) {
      const clean = s.replace(/_/g, " ").trim();
      if (!clean) continue;
      if (clean.toLowerCase() === lemmaLower) continue;
      if (clean.length > 40) continue; // matches Zod cap
      synonymSet.add(clean);
      if (synonymSet.size >= 8) break;
    }
    if (synonymSet.size >= 8) break;
  }

  // Examples: WordNet's are sentence fragments ("a felicitous speaker")
  // more often than full sentences, but they're real and contextual.
  // Cap at 2 to match the Free Dict path.
  const examples: string[] = [];
  for (const syn of results) {
    for (const ex of syn.exp ?? []) {
      if (ex && examples.length < 2) examples.push(ex);
    }
    if (examples.length >= 2) break;
  }

  // Flatten all synsets into definitionsAll so the "more definitions"
  // collapsible has content even for WordNet-only lookups.
  const definitionsAll: WordDefinition["definitionsAll"] = [];
  for (const syn of results.slice(0, 8)) {
    if (!syn.def) continue;
    definitionsAll.push({
      partOfSpeech: mapPos(syn.pos),
      definition: syn.def.length > 400 ? syn.def.slice(0, 399) + "…" : syn.def,
      example: syn.exp?.[0],
    });
  }

  const synonyms = Array.from(synonymSet);
  return {
    headword: lemma,
    partOfSpeech: mapPos(primary.pos),
    definition: primary.def,
    examples,
    synonyms: synonyms.length ? synonyms : undefined,
    definitionsAll: definitionsAll.length ? definitionsAll : undefined,
    sources: {
      definition: "wordnet",
      definitionsAll: definitionsAll.length ? "wordnet" : undefined,
      examples: examples.length ? "wordnet" : undefined,
      synonyms: synonyms.length ? "wordnet" : undefined,
    },
  };
}

/**
 * Field-level backfill — Free Dictionary had a definition but no
 * synonyms. Return up to 8 WordNet synonyms, stripped of the headword
 * and deduped. Returns an empty array when WordNet also has nothing.
 *
 * Does NOT return antonyms — WordNet's antonym coverage is spotty
 * enough that the plan skips it (plan §1).
 */
export async function backfillSynonymsFromWordNet(lemma: string): Promise<string[]> {
  const result = await lookupWordNet(lemma);
  return result?.synonyms ?? [];
}

/**
 * Field-level backfill — Free Dictionary had a definition but no
 * examples. Return up to 2 WordNet example sentences.
 */
export async function backfillExamplesFromWordNet(lemma: string): Promise<string[]> {
  const result = await lookupWordNet(lemma);
  return result?.examples ?? [];
}
