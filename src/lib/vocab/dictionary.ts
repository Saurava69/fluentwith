// Word-definition lookup with a 3-tier strategy:
//
//   1. vocab_lookups DB cache (cross-user, persisted forever) - instant.
//   2. Free Dictionary API (api.dictionaryapi.dev) - free, no key, decent
//      quality for common words. Misses on slang, rare words, and proper
//      nouns; returns 404.
//   3. Haiku fallback - single short LLM call producing the same shape.
//      Cached on success so the long tail warms up over time.
//
// The same payload shape is stored as definition_snapshot on saved_items
// rows, so the in-app popover and the saved list page render from the
// same data.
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
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";

export interface WordDefinition {
  /** The lemma we looked up. May differ from the surface form the user tapped. */
  headword: string;
  partOfSpeech?: string;
  ipa?: string;
  definition: string;
  examples: string[];
}

const HAIKU_SYSTEM = `You define English words for a learner. Reply with a JSON object: {"partOfSpeech": "noun"|"verb"|"adjective"|"adverb"|"preposition"|"conjunction"|"interjection"|"other", "ipa": "/.../" or null, "definition": "one short sentence, learner-friendly", "examples": ["short example sentence", "second example"]}. Two examples max. No prose, no fences, JSON only.`;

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
export function lemmatize(word: string): string {
  const w = word.toLowerCase().trim();
  if (!w) return w;
  // Wrap the bare word in a tiny sentence so compromise's tagger has
  // *some* context. "She runs" reduces "runs" → "run" reliably; the
  // bare word "runs" alone is more often noun-tagged.
  // Without a verb subject the POS-prediction quality drops noticeably.
  // We try plain first because for unambiguous lemmas (children → child)
  // it's correct.
  try {
    const doc = nlp(w);
    const term = doc.terms().eq(0);
    if (term && term.found) {
      const j = (term.json() as { terms?: { tags?: string[]; normal?: string }[] }[])[0]?.terms?.[0];
      const tags = j?.tags ?? [];
      // compromise's TS types don't expose .verbs() / .nouns() on the
      // term-view, but they exist at runtime on every View. Cast through
      // `unknown` to silence the missing-method check without losing
      // type safety on what we actually consume (the .text() return).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t = term as any;
      if (tags.includes("Verb")) {
        const inf: string = t.clone().verbs().toInfinitive().text("normal");
        if (inf) return inf.toLowerCase();
      }
      if (tags.includes("Plural") || tags.includes("Noun")) {
        const sing: string = t.clone().nouns().toSingular().text("normal");
        if (sing) return sing.toLowerCase();
      }
      if (j?.normal) return j.normal.toLowerCase();
    }
  } catch {
    /* fall through */
  }
  return w;
}

/**
 * Look up a word's definition. The headword we use as the cache key is
 * the lemmatized form; that way "running"/"runs"/"ran" all converge on
 * one cache row. The returned `headword` field tells the caller what the
 * cache resolved to so the UI can show "running (run, verb)".
 */
export async function lookupWord(rawWord: string): Promise<WordDefinition> {
  const lemma = lemmatize(rawWord);
  if (!lemma) throw new Error("lookupWord: empty word");

  // 1. DB cache - persistent, cross-user.
  const cached = await db
    .select({ payload: vocabLookups.payload })
    .from(vocabLookups)
    .where(eq(vocabLookups.key, lemma))
    .limit(1);
  if (cached[0]?.payload && cached[0].payload.kind === "word") {
    return {
      headword: cached[0].payload.headword,
      partOfSpeech: cached[0].payload.partOfSpeech,
      ipa: cached[0].payload.ipa,
      definition: cached[0].payload.definition,
      examples: cached[0].payload.examples,
    };
  }

  // 2. Free Dictionary API.
  const fromApi = await tryFreeDictionary(lemma);
  if (fromApi) {
    await persistLookup(lemma, fromApi, "dictionary_api");
    return fromApi;
  }

  // 3. Haiku fallback.
  const fromHaiku = await tryHaikuDefinition(lemma);
  await persistLookup(lemma, fromHaiku, "haiku_fallback");
  return fromHaiku;
}

interface FreeDictionaryDefinition { definition: string; example?: string }
interface FreeDictionaryMeaning { partOfSpeech?: string; definitions: FreeDictionaryDefinition[] }
interface FreeDictionaryEntry {
  word: string;
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings: FreeDictionaryMeaning[];
}

async function tryFreeDictionary(lemma: string): Promise<WordDefinition | null> {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(lemma)}`;
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 5_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null; // 404 is the common case for slang / proper nouns
    const data = (await res.json()) as FreeDictionaryEntry[];
    if (!Array.isArray(data) || data.length === 0) return null;
    const first = data[0];
    const meaning = first.meanings?.[0];
    const def = meaning?.definitions?.[0];
    if (!def?.definition) return null;
    const ipa = first.phonetic || first.phonetics?.find((p) => p.text)?.text || undefined;
    const examples: string[] = [];
    for (const m of first.meanings ?? []) {
      for (const d of m.definitions ?? []) {
        if (d.example && examples.length < 2) examples.push(d.example);
      }
      if (examples.length >= 2) break;
    }
    return {
      headword: lemma,
      partOfSpeech: meaning?.partOfSpeech,
      ipa,
      definition: def.definition,
      examples,
    };
  } catch {
    // Network blip / abort - let Haiku fallback handle it.
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function tryHaikuDefinition(lemma: string): Promise<WordDefinition> {
  const model = await pickCheapModel();
  const raw = await callAI(
    [{ role: "user", content: `Define: "${lemma}"` }],
    HAIKU_SYSTEM,
    { maxTokens: 250, model },
  );
  // Strip stray code fences / preamble defensively before JSON.parse.
  const trimmed = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  type HaikuShape = { partOfSpeech?: string; ipa?: string | null; definition?: string; examples?: string[] };
  let parsed: HaikuShape = {};
  try {
    parsed = JSON.parse(trimmed) as HaikuShape;
  } catch {
    // Last-resort: degrade gracefully, never throw to the caller. The
    // definition is the most-needed field; if Haiku spat malformed JSON,
    // store the raw text as the definition.
    return {
      headword: lemma,
      definition: trimmed.slice(0, 200) || `(no definition available for "${lemma}")`,
      examples: [],
    };
  }
  return {
    headword: lemma,
    partOfSpeech: typeof parsed.partOfSpeech === "string" ? parsed.partOfSpeech : undefined,
    ipa: typeof parsed.ipa === "string" && parsed.ipa.trim() ? parsed.ipa : undefined,
    definition: typeof parsed.definition === "string" && parsed.definition.trim()
      ? parsed.definition
      : `(no definition available for "${lemma}")`,
    examples: Array.isArray(parsed.examples)
      ? parsed.examples.filter((e): e is string => typeof e === "string").slice(0, 2)
      : [],
  };
}

async function persistLookup(
  key: string,
  def: WordDefinition,
  source: "dictionary_api" | "haiku_fallback",
): Promise<void> {
  const payload: DefinitionSnapshot = {
    kind: "word",
    headword: def.headword,
    partOfSpeech: def.partOfSpeech,
    ipa: def.ipa,
    definition: def.definition,
    examples: def.examples,
  };
  await db
    .insert(vocabLookups)
    .values({ key, kind: "word", payload, source })
    .onConflictDoNothing();
}
