// Word-definition lookup with a multi-provider deterministic strategy:
//
//   1. vocab_lookups DB cache (cross-user, persisted forever) - instant.
//      On a thin cache hit, fire background enrichment (§4) so the next
//      lookup for the same word serves a richer payload.
//   2. Free Dictionary API (api.dictionaryapi.dev) - primary source for
//      definitions, IPA, US/UK audio URLs, and first-pass synonyms/
//      antonyms. Misses on slang, rare words, and proper nouns.
//   3. WordNet (local via wordpos) - fallback source when Free Dictionary
//      404s. Also used for field-level backfill (synonyms/examples) when
//      Free Dict returned a definition but left those fields empty.
//   4. Tatoeba - BACKGROUND provider for example sentences. Not called
//      synchronously (its /en/api_v0/search endpoint is ~500-2000ms and
//      only needed when the other providers' examples are sparse).
//
// No LLM in this path. The pre-upgrade code had a Haiku fallback; it
// was removed when the richer-lookup fan-out landed (plan §2a). Sentence
// Explain (/api/ext/lookup kind=sentence → explainConcise.ts) and video-
// popover Explain (sentenceExplain.ts) still use LLMs and are out of
// scope.
//
// Returns `null` on miss (Free Dict + WordNet both empty). Callers
// (both lookup routes) map null to HTTP 404. See the plan at
// .claude/plans/refactored-noodling-mitten.md.
//
// Lemmatization: handled by `compromise` (POS-aware NLP). The captions
// path tokenizes the whole cue and stores per-token lemmas inline on
// each VideoWord (see lib/video/tokenize.ts), so this function's
// `lemmatize()` is only used as a fallback when the lookup API is hit
// with a bare word and no surrounding context.

import nlp from "compromise";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { vocabLookups } from "@/lib/db/schema";
import type { DefinitionSnapshot } from "@/lib/db/schema/video";
import { parseFreeDictionary, type WordDefinition } from "./freeDictionary";
import { lookupWordNet, backfillSynonymsFromWordNet, backfillExamplesFromWordNet } from "./wordnet";
import { lookupWiktionary } from "./wiktionary";
import { backfillExamplesFromTatoeba } from "./tatoeba";

// Re-export so existing callers (api routes, coach/actions) that
// imported `WordDefinition` from this module keep working after the
// parser extraction.
export type { WordDefinition };

/**
 * Lemmatize a word using compromise's POS tagger. The token is
 * inspected in isolation (no surrounding context), so "running" without
 * a sentence around it is ambiguous (verb "run" or noun "running"?) and
 * compromise picks the most likely role from its training data.
 *
 * For caption taps the right path is `tokenizeCue()` in
 * lib/video/tokenize.ts - that lemmatizes WITH context and stores the
 * result on the VideoWord so this function never runs. This single-
 * word path exists for the rarer case where someone calls the lookup
 * API directly without a cue context.
 *
 * Falls back to compromise's `normal` form (lowercased) on anything we
 * can't reduce. Never throws.
 */
/** Lemmatize + surface the detected POS of the ORIGINAL surface
 *  form. Caller (lookupWord) feeds the POS into parseFreeDictionary
 *  so "premiered" (verb past-tense) surfaces the VERB sense rather
 *  than the lexicographically-first NOUN sense of "premier". */
export function lemmatizeWithPos(word: string): { lemma: string; pos?: string } {
  const w = word.toLowerCase().trim();
  if (!w) return { lemma: w };
  // Multi-word selections (idioms, phrasal verbs) are looked up as-is.
  // compromise lemmatizes the FIRST token only, which would turn
  // "give up" → "give" and make us lose the idiom on cache key.
  // Free Dict / WordNet / Wiktionary all take the full phrase.
  if (/\s/.test(w)) return { lemma: w };
  try {
    const doc = nlp(w);
    const term = doc.terms().eq(0);
    if (term && term.found) {
      const j = (term.json() as { terms?: { tags?: string[]; normal?: string }[] }[])[0]?.terms?.[0];
      const tags = j?.tags ?? [];
      // compromise's TS types don't expose .verbs() / .nouns() on the
      // term-view, but they exist at runtime on every View. Cast
      // through `any` to silence the missing-method check.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t = term as any;
      if (tags.includes("Verb")) {
        const inf: string = t.clone().verbs().toInfinitive().text("normal");
        if (inf) return { lemma: inf.toLowerCase(), pos: "verb" };
      }
      if (tags.includes("Plural") || tags.includes("Noun")) {
        const sing: string = t.clone().nouns().toSingular().text("normal");
        if (sing) return { lemma: sing.toLowerCase(), pos: "noun" };
      }
      if (tags.includes("Adjective")) {
        if (j?.normal) return { lemma: j.normal.toLowerCase(), pos: "adjective" };
      }
      if (tags.includes("Adverb")) {
        if (j?.normal) return { lemma: j.normal.toLowerCase(), pos: "adverb" };
      }
      if (j?.normal) return { lemma: j.normal.toLowerCase() };
    }
  } catch {
    /* fall through */
  }
  return { lemma: w };
}

/** Backwards-compat wrapper — most callers only want the lemma. */
export function lemmatize(word: string): string {
  return lemmatizeWithPos(word).lemma;
}

/**
 * Look up a word's definition. The headword we use as the cache key is
 * the lemmatized form; "running"/"runs"/"ran" all converge on one cache
 * row. Returns `null` when Free Dictionary and WordNet both miss —
 * callers should map this to HTTP 404 (the pre-upgrade sentinel-string
 * path went away with the LLM fallback).
 */
export async function lookupWord(rawWord: string): Promise<WordDefinition | null> {
  const { lemma, pos: preferPos } = lemmatizeWithPos(rawWord);
  if (!lemma) return null;

  // 1. DB cache - persistent, cross-user.
  const cached = await db
    .select({ payload: vocabLookups.payload })
    .from(vocabLookups)
    .where(eq(vocabLookups.key, lemma))
    .limit(1);
  if (cached[0]?.payload && cached[0].payload.kind === "word") {
    const payload = cached[0].payload;
    // Thin row = pre-upgrade cache entry missing the richer-lookup
    // fields. Serve it immediately, trigger background enrichment so
    // the next lookup for this word sees the full shape. See §4 of
    // the plan.
    if (isThinSnapshot(payload)) {
      void enrichInBackground(lemma);
    }
    return snapshotToDefinition(payload, preferPos);
  }

  // 2. Free Dictionary — synchronous, primary.
  //    preferPos biases the parser toward senses matching the
  //    SURFACE's POS. E.g. surface "premiered" → preferPos "verb"
  //    → parse picks the VERB sense of "premier" (to debut) rather
  //    than the default NOUN sense (head of government). Without
  //    this hint users saw "prime minister" as the synonym row for
  //    a sentence about a film premiere.
  const fromApi = await tryFreeDictionary(lemma, preferPos);
  if (fromApi) {
    // Known-missing fields that another provider can fill. Don't block
    // the response on these — synonyms and examples are nice-to-have,
    // not must-have. The enrich-on-hit path will backfill them before
    // the next lookup.
    const needsSynonyms = !fromApi.synonyms?.length;
    const needsExamples = (fromApi.examples?.length ?? 0) < 2;
    if (needsSynonyms || needsExamples) {
      // Persist the Free-Dict-only shape first so the current response
      // can be served from cache immediately after this returns;
      // enrichment overwrites later.
      await persistLookup(lemma, fromApi, "dictionary_api");
      void enrichInBackground(lemma);
    } else {
      await persistLookup(lemma, fromApi, "dictionary_api");
    }
    return fromApi;
  }

  // 3. WordNet fallback.
  const fromWordNet = await lookupWordNet(lemma);
  if (fromWordNet) {
    const stamped: WordDefinition = {
      ...fromWordNet,
      sourceWord: "wordnet",
    };
    // Still worth a background Tatoeba pass for better examples.
    await persistLookup(lemma, stamped, "wordnet");
    if ((stamped.examples?.length ?? 0) < 2) {
      void enrichInBackground(lemma);
    }
    return stamped;
  }

  // 4. Wiktionary fallback — specifically for multi-word idioms the
  //    other two missed ("at the drop of a hat", "piece of cake"
  //    variants, niche figurative phrases). We SKIP it for single
  //    words because:
  //      (a) Free Dict + WordNet already cover ~99% of single words,
  //      (b) Wiktionary's single-word entries are often cluttered
  //          with archaic senses, inflection tables, and usage notes
  //          that would make the primary definition worse, and
  //      (c) it saves ~300ms per unknown-but-common word (we'd
  //          hit Wiktionary's miss path, which is still slow).
  if (lemma.includes(" ")) {
    const fromWiktionary = await lookupWiktionary(lemma);
    if (fromWiktionary) {
      await persistLookup(lemma, fromWiktionary, "wiktionary");
      return fromWiktionary;
    }
  }

  // 5. Nothing found.
  return null;
}

// ─── Free Dictionary fetch (parse lives in freeDictionary.ts) ─────────

async function tryFreeDictionary(
  lemma: string,
  preferPos?: string,
): Promise<WordDefinition | null> {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lemma)}`;
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 5_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const parsed = parseFreeDictionary(data, lemma, preferPos);
    if (!parsed) return null;
    return { ...parsed, sourceWord: "dictionary_api" };
  } catch {
    // Network blip / abort / malformed body - caller falls through to
    // WordNet so the user doesn't see a 502 for a transient upstream.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// ─── Enrich-on-hit ────────────────────────────────────────────────────
//
// Detects "thin" cache rows (pre-upgrade shape) and fire-and-forget
// re-fetches to upgrade them. Also used as the background pass after
// a fresh Free Dict response landed with sparse synonyms/examples.
//
// Concurrency: in-memory Set<string> per Node process. One duplicate
// provider call is the worst case across processes under load. If the
// deploy ever goes multi-region, swap this for a Postgres advisory
// lock (`pg_try_advisory_lock(hashtext($1))`). See plan §4.

const inFlightEnrichments = new Set<string>();

/**
 * Snapshot is "thin" when it was written by the pre-upgrade path (no
 * `sourceWord` tag, no rich fields set). On a thin cache hit we trigger
 * a background re-fetch that overwrites the row with the richer shape.
 */
function isThinSnapshot(p: DefinitionSnapshot): boolean {
  if (p.kind !== "word") return false;
  if (p.sourceWord) return false;
  if (p.audioUs || p.audioUk) return false;
  if (p.ipaUs || p.ipaUk) return false;
  if (p.synonyms?.length) return false;
  if (p.definitionsAll?.length) return false;
  return true;
}

/**
 * Convert a stored DefinitionSnapshot (word variant) into a
 * WordDefinition. Carries all richer-lookup fields when present.
 *
 * `preferPos` lets the caller re-rank at READ time. The cache row is
 * POS-agnostic (it stores all senses in `definitionsAll`), so a user
 * looking up "premiered" can surface the VERB sense of a cached row
 * whose primary was NOUN. This is the same bias the Free Dict parser
 * applies at write time — doing it again on read keeps POS-matching
 * consistent regardless of who warmed the cache first.
 */
function snapshotToDefinition(p: DefinitionSnapshot, preferPos?: string): WordDefinition {
  if (p.kind !== "word") {
    // Should never happen — the caller checks kind first — but TS
    // needs the narrow and a safe fallback.
    throw new Error("snapshotToDefinition called with non-word snapshot");
  }
  // If the stored primary POS matches the request, return as-is.
  // Otherwise try to find a matching entry in definitionsAll and
  // swap it into the primary slot.
  const target = preferPos?.toLowerCase();
  const primaryPos = (p.partOfSpeech || "").toLowerCase();
  if (target && target !== primaryPos && p.definitionsAll && p.definitionsAll.length > 0) {
    const better = p.definitionsAll.find((d) => (d.partOfSpeech || "").toLowerCase() === target);
    if (better) {
      // Re-rank: the matching entry becomes primary; the rest keep
      // their order.
      const rest = p.definitionsAll.filter((d) => d !== better);
      return {
        headword: p.headword,
        partOfSpeech: better.partOfSpeech,
        ipa: p.ipa,
        definition: better.definition,
        examples: better.example ? [better.example, ...p.examples].slice(0, 2) : p.examples,
        ipaUs: p.ipaUs,
        ipaUk: p.ipaUk,
        audioUs: p.audioUs,
        audioUk: p.audioUk,
        // Note: synonyms/antonyms from the cache are the original
        // primary-POS ones. Re-fetching to get POS-matched synonyms
        // would be a round-trip we skip for now. The quiz / chip row
        // may be slightly off-POS; the definition and examples are
        // right.
        synonyms: p.synonyms,
        antonyms: p.antonyms,
        definitionsAll: [better, ...rest],
        definitionSimple: p.definitionSimple,
        sourceWord: p.sourceWord,
        sources: p.sources,
      };
    }
  }
  return {
    headword: p.headword,
    partOfSpeech: p.partOfSpeech,
    ipa: p.ipa,
    definition: p.definition,
    examples: p.examples,
    ipaUs: p.ipaUs,
    ipaUk: p.ipaUk,
    audioUs: p.audioUs,
    audioUk: p.audioUk,
    synonyms: p.synonyms,
    antonyms: p.antonyms,
    definitionsAll: p.definitionsAll,
    definitionSimple: p.definitionSimple,
    sourceWord: p.sourceWord,
    sources: p.sources,
  };
}

/**
 * Fire-and-forget background enrichment. Safe to call repeatedly for
 * the same lemma — a module-level lock gates concurrent runs.
 *
 * On every call:
 *   1. Re-fetch Free Dictionary (fresh data — upstream may have added
 *      audio/synonyms since the cached row was written).
 *   2. If Free Dict missing synonyms, backfill from WordNet.
 *   3. If Free Dict missing examples, backfill from WordNet then Tatoeba.
 *   4. Overwrite the vocab_lookups row with the merged payload.
 *
 * If all providers miss (row would end up empty), leave the thin row
 * alone — no point replacing bad data with worse data.
 */
async function enrichInBackground(lemma: string): Promise<void> {
  if (inFlightEnrichments.has(lemma)) return;
  inFlightEnrichments.add(lemma);
  try {
    const fromApi = await tryFreeDictionary(lemma);

    // Start from Free Dict (richer) when available; otherwise from
    // WordNet; otherwise there's nothing to merge.
    let merged: WordDefinition | null = fromApi;
    if (!merged) {
      merged = await lookupWordNet(lemma);
      if (!merged) return;
      merged = { ...merged, sourceWord: "wordnet" };
    }

    // Field-level backfills.
    const providers: Set<"dictionary_api" | "wordnet" | "tatoeba"> = new Set();
    if (merged.sourceWord === "dictionary_api" || merged.sourceWord === "dictionary_api+wordnet") {
      providers.add("dictionary_api");
    } else if (merged.sourceWord === "wordnet") {
      providers.add("wordnet");
    }

    if (!merged.synonyms?.length) {
      const wnSyns = await backfillSynonymsFromWordNet(lemma);
      if (wnSyns.length) {
        merged = {
          ...merged,
          synonyms: wnSyns,
          sources: { ...merged.sources, synonyms: "wordnet" },
        };
        providers.add("wordnet");
      }
    }

    if ((merged.examples?.length ?? 0) < 2) {
      const wnExamples = await backfillExamplesFromWordNet(lemma);
      const extra = wnExamples.filter((ex) => !merged!.examples?.includes(ex)).slice(
        0,
        2 - (merged.examples?.length ?? 0),
      );
      if (extra.length) {
        merged = {
          ...merged,
          examples: [...(merged.examples ?? []), ...extra].slice(0, 2),
          sources: {
            ...merged.sources,
            // If we only had 0 before, provenance is wordnet. If we
            // mixed with existing Free Dict, flag the field as mixed
            // by keeping the primary provider but noting wordnet
            // contributed — the scalar enum can only hold one value,
            // so we prefer the ORIGINAL provider (Free Dict) to avoid
            // misattributing the earlier sentences. The UI's "credit"
            // line is per-field, singular — mixed-provenance is a
            // follow-up.
            examples: merged.sources?.examples ?? "wordnet",
          },
        };
        providers.add("wordnet");
      }
    }

    if ((merged.examples?.length ?? 0) < 2) {
      const tatoeba = await backfillExamplesFromTatoeba(lemma);
      const extra = tatoeba.filter((ex) => !merged!.examples?.includes(ex)).slice(
        0,
        2 - (merged.examples?.length ?? 0),
      );
      if (extra.length) {
        merged = {
          ...merged,
          examples: [...(merged.examples ?? []), ...extra].slice(0, 2),
          sources: {
            ...merged.sources,
            // If we had NO examples before Tatoeba, all of them are
            // Tatoeba; mark the field as such. If we mixed with prior
            // Free Dict / WordNet examples, keep the original.
            examples: merged.sources?.examples ?? "tatoeba",
          },
        };
        providers.add("tatoeba");
      }
    }

    // Derive the aggregate sourceWord tag from the set of providers
    // that contributed. Only Free-Dict-and-WordNet mix is represented
    // in the enum; Tatoeba doesn't get a dedicated enum value because
    // it only contributes to `examples` (a secondary field).
    if (providers.has("dictionary_api") && providers.has("wordnet")) {
      merged = { ...merged, sourceWord: "dictionary_api+wordnet" };
    }

    await persistLookup(lemma, merged, enumSourceFrom(merged.sourceWord));
  } catch {
    // Enrichment is best-effort — never surface errors. The thin row
    // stays; a future lookup will try again.
  } finally {
    inFlightEnrichments.delete(lemma);
  }
}

/** Map the snapshot's `sourceWord` field to the persistLookup `source`
 *  column enum. The column tracks which path LAST wrote the row. */
function enumSourceFrom(
  sourceWord: WordDefinition["sourceWord"],
): "dictionary_api" | "wordnet" | "wiktionary" {
  if (sourceWord === "wordnet") return "wordnet";
  if (sourceWord === "wiktionary") return "wiktionary";
  return "dictionary_api";
}

// ─── Persistence ──────────────────────────────────────────────────────

async function persistLookup(
  key: string,
  def: WordDefinition,
  source: "dictionary_api" | "wordnet" | "wiktionary",
): Promise<void> {
  const payload: DefinitionSnapshot = {
    kind: "word",
    headword: def.headword,
    partOfSpeech: def.partOfSpeech,
    ipa: def.ipa,
    definition: def.definition,
    examples: def.examples,
    ipaUs: def.ipaUs,
    ipaUk: def.ipaUk,
    audioUs: def.audioUs,
    audioUk: def.audioUk,
    synonyms: def.synonyms,
    antonyms: def.antonyms,
    definitionsAll: def.definitionsAll,
    definitionSimple: def.definitionSimple,
    sourceWord: def.sourceWord,
    sources: def.sources,
  };
  // UPSERT, not onConflictDoNothing — a cache row with the old thin
  // shape should be overwritten when we have a richer payload. The
  // enrich-on-hit path depends on this: thin → fresh re-fetch → write.
  await db
    .insert(vocabLookups)
    .values({ key, kind: "word", payload, source })
    .onConflictDoUpdate({
      target: vocabLookups.key,
      set: { payload, source, fetchedAt: new Date() },
    });
}
