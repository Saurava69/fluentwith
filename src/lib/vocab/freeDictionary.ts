// Free Dictionary API parser + rule-based "Show Simple" picker.
//
// Extracted from dictionary.ts so the enrichment logic is unit-testable
// against saved fixtures without a DB. The parse widens the upstream
// shape to include fields the pre-upgrade code typed away: audio URLs
// on phonetics, synonyms/antonyms on meanings and definitions, and all
// definitions across parts-of-speech (not just the first one).
//
// This file knows nothing about caching, WordNet, Tatoeba, or the
// background enrichment loop - it only transforms a Free Dictionary
// response into a WordDefinition. The fan-out across providers lives
// in dictionary.ts and composes this module's output with the output
// of wordnet.ts and tatoeba.ts.

import type { SourceProvider } from "@/lib/db/schema/video";

export interface WordDefinition {
  /** The lemma we looked up. May differ from the surface form the user tapped. */
  headword: string;
  partOfSpeech?: string;
  /** Legacy single-value IPA - populated when neither US nor UK can be
   *  resolved to a specific accent. The extension's Meaning tab falls
   *  back to this when `ipaUs` and `ipaUk` are both undefined. */
  ipa?: string;
  definition: string;
  examples: string[];

  // ─── Richer-lookup fields (all optional) ────────────────────────────
  // See src/lib/db/schema/video.ts for the long-form documentation.
  ipaUs?: string;
  ipaUk?: string;
  audioUs?: string;
  audioUk?: string;
  synonyms?: string[];
  antonyms?: string[];
  definitionsAll?: Array<{
    partOfSpeech?: string;
    definition: string;
    example?: string;
  }>;
  definitionSimple?: string;
  sourceWord?: "dictionary_api" | "dictionary_api+wordnet" | "wordnet" | "wiktionary";
  /** Per-field provenance. Only the fields this parser populates are
   *  set to `"dictionary_api"`. The fan-out in dictionary.ts merges
   *  this with provenance from other providers (WordNet, Tatoeba). */
  sources?: {
    definition?: SourceProvider;
    definitionsAll?: SourceProvider;
    examples?: SourceProvider;
    synonyms?: SourceProvider;
    antonyms?: SourceProvider;
    ipaUs?: SourceProvider;
    ipaUk?: SourceProvider;
    audioUs?: SourceProvider;
    audioUk?: SourceProvider;
  };
}

// ─── Upstream shape (widened from the pre-upgrade subset) ─────────────
//
// Free Dictionary's response is loosely typed. We only read the fields
// we trust - anything else on the wire gets ignored. Every field is
// optional to accommodate upstream drift.

export interface FreeDictPhonetic {
  text?: string;
  audio?: string;
}

export interface FreeDictDefinitionEntry {
  definition: string;
  example?: string;
  /** Free Dictionary carries synonyms on BOTH `meanings[].synonyms[]`
   *  AND `meanings[].definitions[].synonyms[]`. We union both. */
  synonyms?: string[];
  antonyms?: string[];
}

export interface FreeDictMeaning {
  partOfSpeech?: string;
  definitions: FreeDictDefinitionEntry[];
  synonyms?: string[];
  antonyms?: string[];
}

export interface FreeDictEntry {
  word: string;
  phonetic?: string;
  phonetics?: FreeDictPhonetic[];
  meanings: FreeDictMeaning[];
}

// ─── Caps (mirrored from the Zod schemas in both save routes) ─────────
// Kept here so the parser never emits a payload that would be rejected
// at save time. If these change, update the Zod maxes in:
//   - src/app/api/saved-items/route.ts
//   - src/app/api/ext/saved-items/route.ts
const MAX_SYNONYMS = 8;
const MAX_ANTONYMS = 6;
const MAX_DEFINITIONS_ALL = 8;
const MAX_EXAMPLES = 2;
/** Each `definitionsAll[].definition` is capped at this char length to
 *  match the Zod schema (400). Longer entries are truncated with "…". */
const MAX_DEF_CHARS = 400;

/**
 * Parse a raw Free Dictionary response into a rich `WordDefinition`.
 *
 * Returns `null` on an empty or malformed response - callers (the
 * `lookupWord` composition in dictionary.ts) should then fall through
 * to WordNet.
 *
 * `sourceWord` is NOT set here; the caller decides whether this parse
 * is standalone (`"dictionary_api"`) or augmented with a WordNet
 * synonym backfill (`"dictionary_api+wordnet"`).
 *
 * `preferPos` biases which sense surfaces as the primary definition
 * when the dictionary entry is polysemous across parts of speech.
 * For "premier(ed)" Free Dictionary lists noun "premier (head of
 * government)" first; a surface of "premiered" clearly points at the
 * VERB sense. The caller derives this hint from the surface's
 * inflection (dictionary.ts lemmatize+hint helper).
 */
export function parseFreeDictionary(
  data: unknown,
  lemma: string,
  preferPos?: string,
): WordDefinition | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const rawEntries = data as FreeDictEntry[];
  // Reorder so entries with a meaning matching `preferPos` come first.
  // Stable sort: entries that don't match keep their original order.
  // Within an entry, also reorder meanings so matching POS is first.
  const entries = preferPos
    ? sortEntriesByPos(rawEntries, preferPos)
    : rawEntries;
  const first = entries[0];
  if (!first) return null;
  const meanings = preferPos
    ? sortMeaningsByPos(first.meanings ?? [], preferPos)
    : (first.meanings ?? []);
  const firstMeaning = meanings[0];
  const firstDef = firstMeaning?.definitions?.[0];
  if (!firstDef?.definition) return null;

  // ─── Accent resolution (US / UK / fallback single `ipa`) ────────────
  //
  // Strategy — see plan §2b and the pre-impl verification log:
  //   1. If a phonetic has an audio URL ending `-us.mp3` / `-uk.mp3`,
  //      pin that accent. Ignore `-au.mp3` (Australian) for v1.
  //   2. For phonetics with text but no audio, match by position-
  //      proximity: a text-only entry sitting IMMEDIATELY before or
  //      after an audio-bearing phonetic inherits that phonetic's
  //      accent, unless the audio-bearing phonetic already has its own
  //      text (don't overwrite).
  //   3. Any phonetic that can't be resolved falls into the legacy
  //      single `ipa` scalar. Preserves the pre-upgrade display path.
  //
  // We collect across ALL entries in the response because Free
  // Dictionary sometimes splits noun/verb entries with the same word
  // and only one carries audio.
  const allPhonetics: FreeDictPhonetic[] = [];
  for (const e of entries) {
    for (const p of e.phonetics ?? []) allPhonetics.push(p);
  }

  const accent = resolveAccents(allPhonetics, first.phonetic);

  // ─── Flatten definitions across parts of speech ─────────────────────
  //
  // Preserve the *order* Free Dictionary gives us (noun before verb
  // before adjective in most entries) — the primary `definition` field
  // is always definitionsAll[0], so reordering here would change the
  // headline definition the popover shows.
  const definitionsAll: WordDefinition["definitionsAll"] = [];
  const examples: string[] = [];
  for (const e of entries) {
    for (const m of e.meanings ?? []) {
      for (const d of m.definitions ?? []) {
        if (!d.definition) continue;
        if (definitionsAll.length < MAX_DEFINITIONS_ALL) {
          definitionsAll.push({
            partOfSpeech: m.partOfSpeech,
            definition: truncate(d.definition, MAX_DEF_CHARS),
            example: d.example ? truncate(d.example, 300) : undefined,
          });
        }
        if (d.example && examples.length < MAX_EXAMPLES) {
          examples.push(d.example);
        }
      }
    }
  }
  if (definitionsAll.length === 0) return null;

  // ─── Synonyms / antonyms (meaning-level ∪ definition-level) ─────────
  //
  // Deduped case-insensitively, headword stripped (Free Dict sometimes
  // lists the word itself as its own synonym, which is useless), each
  // entry capped at 40 chars (matches Zod).
  const synonyms = collectRelated(entries, "synonyms", lemma, MAX_SYNONYMS);
  const antonyms = collectRelated(entries, "antonyms", lemma, MAX_ANTONYMS);

  const primaryDef = definitionsAll[0].definition;
  const definitionSimple = pickSimpleDefinition(definitionsAll, primaryDef);

  // Build the per-field provenance map. Only fields we actually
  // populated are recorded — an empty synonyms array means Free Dict
  // didn't carry any and the fan-out in dictionary.ts should try a
  // backfill from another provider. `sourceWord` is NOT set here; the
  // caller decides the aggregate tag based on whether other providers
  // contributed to the final merge.
  const sources: WordDefinition["sources"] = {
    definition: "dictionary_api",
    definitionsAll: "dictionary_api",
  };
  if (examples.length) sources.examples = "dictionary_api";
  if (synonyms.length) sources.synonyms = "dictionary_api";
  if (antonyms.length) sources.antonyms = "dictionary_api";
  if (accent.ipaUs) sources.ipaUs = "dictionary_api";
  if (accent.ipaUk) sources.ipaUk = "dictionary_api";
  if (accent.audioUs) sources.audioUs = "dictionary_api";
  if (accent.audioUk) sources.audioUk = "dictionary_api";

  return {
    headword: lemma,
    partOfSpeech: firstMeaning?.partOfSpeech,
    ipa: accent.fallback,
    definition: primaryDef,
    examples,
    ipaUs: accent.ipaUs,
    ipaUk: accent.ipaUk,
    audioUs: accent.audioUs,
    audioUk: accent.audioUk,
    synonyms: synonyms.length ? synonyms : undefined,
    antonyms: antonyms.length ? antonyms : undefined,
    definitionsAll,
    definitionSimple,
    sources,
  };
}

/**
 * Pick the simplest-reading definition from a cross-POS flattened list.
 *
 * Returns `undefined` when no candidate is strictly simpler than the
 * primary definition. The popover hides the "Show simple" toggle in
 * that case - we don't want a toggle that swaps between two equally
 * complex strings.
 *
 * Heuristics (applied in order):
 *   1. Reject register markers: definitions starting with "archaic",
 *      "obsolete", "rare", "dated", or "literary", or containing
 *      "(archaic)" / "(obsolete)" anywhere. These are historical
 *      meanings that a learner should NOT be shown as "the simple one".
 *   2. Reject `< 20` chars (usually bare synonym lists like "a kind
 *      of fish" or "see: foo").
 *   3. Reject `> 180` chars (not simple by any definition of simple).
 *   4. Score remaining = chars + 2*syllables + 3*hardWords, where:
 *        syllables   = vowel-group count across tokens
 *        hardWords   = tokens ≥ 10 chars
 *   5. If best score < primary's score, return it. Else undefined.
 */
export function pickSimpleDefinition(
  all: NonNullable<WordDefinition["definitionsAll"]>,
  primary: string,
): string | undefined {
  const primaryScore = scoreDefinition(primary);
  let best: { text: string; score: number } | null = null;
  for (const entry of all) {
    const text = entry.definition;
    if (text === primary) continue;
    if (!isSimpleCandidate(text)) continue;
    const score = scoreDefinition(text);
    if (score >= primaryScore) continue;
    if (!best || score < best.score) best = { text, score };
  }
  return best?.text;
}

function isSimpleCandidate(text: string): boolean {
  if (text.length < 20) return false;
  if (text.length > 180) return false;
  const lower = text.toLowerCase();
  const leaders = ["archaic", "obsolete", "rare", "dated", "literary"];
  if (leaders.some((w) => lower.startsWith(w))) return false;
  if (lower.includes("(archaic)") || lower.includes("(obsolete)")) return false;
  return true;
}

function scoreDefinition(text: string): number {
  const tokens = text.split(/\s+/).filter(Boolean);
  let syllables = 0;
  let hardWords = 0;
  for (const tok of tokens) {
    const clean = tok.replace(/[^A-Za-z]/g, "").toLowerCase();
    if (!clean) continue;
    if (clean.length >= 10) hardWords += 1;
    // Cheap vowel-group counter. "beautiful" → 3, "the" → 1, "" → 0.
    // Not accurate on silent-e words ("make" scores 2), but accuracy
    // isn't the point — relative ordering between candidates is.
    const groups = clean.match(/[aeiouy]+/g);
    syllables += groups ? groups.length : 0;
  }
  return text.length + 2 * syllables + 3 * hardWords;
}

// ─── Accent resolution ────────────────────────────────────────────────

interface Accents {
  ipaUs?: string;
  ipaUk?: string;
  audioUs?: string;
  audioUk?: string;
  /** Any phonetic text we couldn't pin to a specific accent. The first
   *  one wins so we preserve the legacy "single IPA" display path. */
  fallback?: string;
}

/**
 * Walk a flat list of phonetic entries and split into US / UK / fallback
 * slots. Public for testing.
 *
 * `legacyPhonetic` is the top-level `first.phonetic` string that older
 * Free Dict entries sometimes carry. We use it as the fallback when
 * none of the phonetics[] carry resolvable accent information.
 */
export function resolveAccents(
  phonetics: FreeDictPhonetic[],
  legacyPhonetic?: string,
): Accents {
  const out: Accents = {};

  // Pass 1 — pin anything with an accent-tagged audio URL. First
  // match per accent wins; the response usually repeats the same
  // audio URL across multiple phonetic entries.
  for (const p of phonetics) {
    if (!p.audio) continue;
    const accent = accentFromAudioUrl(p.audio);
    if (accent === "us" && !out.audioUs) {
      out.audioUs = p.audio;
      if (p.text) out.ipaUs = p.text;
    } else if (accent === "uk" && !out.audioUk) {
      out.audioUk = p.audio;
      if (p.text) out.ipaUk = p.text;
    }
    // accent === null (including -au and un-tagged URLs): ignored in
    // this pass, picked up by the fallback below if nothing else wins.
  }

  // Pass 2 — fill IPA text from text-only phonetics by position-
  // proximity. A text-only phonetic adjacent (prev or next index in the
  // original list) to a URL-tagged one inherits that accent, unless we
  // already have IPA text for that accent.
  for (let i = 0; i < phonetics.length; i++) {
    const p = phonetics[i];
    if (!p.text || p.audio) continue; // only text-only entries
    const neighbors = [phonetics[i - 1], phonetics[i + 1]].filter(Boolean);
    for (const n of neighbors) {
      if (!n.audio) continue;
      const nAccent = accentFromAudioUrl(n.audio);
      if (nAccent === "us" && !out.ipaUs) { out.ipaUs = p.text; break; }
      if (nAccent === "uk" && !out.ipaUk) { out.ipaUk = p.text; break; }
    }
  }

  // Pass 3 — fallback single IPA. Used by the popover only when neither
  // US nor UK IPA was resolved. Prefer the first unresolved phonetic
  // text, then the legacy top-level `phonetic` field.
  if (!out.ipaUs && !out.ipaUk) {
    const firstText = phonetics.find((p) => p.text && !p.audio)?.text
      ?? phonetics.find((p) => p.text)?.text;
    out.fallback = firstText ?? (legacyPhonetic && legacyPhonetic.trim() ? legacyPhonetic.trim() : undefined);
  }

  return out;
}

function accentFromAudioUrl(url: string): "us" | "uk" | null {
  // The pattern is `.../pronunciations/en/<word>-{us,uk,au}.mp3`.
  // Match only the exact two-letter accent tag before `.mp3` to avoid
  // false positives on words that happen to contain `us` or `uk`.
  if (/-us\.mp3(\?|#|$)/i.test(url)) return "us";
  if (/-uk\.mp3(\?|#|$)/i.test(url)) return "uk";
  // -au and anything else: ignored for v1.
  return null;
}

// ─── Synonyms / antonyms collection ───────────────────────────────────

function collectRelated(
  entries: FreeDictEntry[],
  field: "synonyms" | "antonyms",
  lemma: string,
  cap: number,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const lemmaLower = lemma.toLowerCase();
  const push = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.length > 40) return; // matches Zod cap; skip overlong entries
    const lower = trimmed.toLowerCase();
    if (lower === lemmaLower) return;
    if (seen.has(lower)) return;
    seen.add(lower);
    out.push(trimmed);
  };
  for (const e of entries) {
    for (const m of e.meanings ?? []) {
      for (const s of m[field] ?? []) push(s);
      for (const d of m.definitions ?? []) {
        for (const s of d[field] ?? []) push(s);
      }
      if (out.length >= cap) break;
    }
    if (out.length >= cap) break;
  }
  return out.slice(0, cap);
}

// ─── POS-aware reordering ─────────────────────────────────────────────
//
// When the caller passes a preferPos hint (derived from the surface's
// inflection in dictionary.ts), we want the matching-POS senses to
// surface as the primary definition. Free Dictionary's entry ordering
// is lexicographic, not surface-matched, so "premiered" surfacing
// "premier (head of government)" as the primary is the default mis-
// behavior we're correcting.
//
// Both sorts are STABLE and only move matching entries to the front.
// Non-matching entries keep their relative order. We don't drop them;
// they still render in `definitionsAll` (the "more definitions"
// collapsible), just not as the headline sense.

/** Normalize a Free Dictionary POS string into a short canonical form
 *  so "verb (transitive)" matches "verb" from `preferPos`. */
function normalizePos(raw: string | undefined): string {
  if (!raw) return "";
  const first = raw.toLowerCase().trim().split(/\s+/)[0] ?? "";
  // Common Free Dict POS prefixes: "noun", "verb", "adjective",
  // "adverb", "preposition", "conjunction", "interjection".
  return first;
}

function sortEntriesByPos(entries: FreeDictEntry[], preferPos: string): FreeDictEntry[] {
  const target = normalizePos(preferPos);
  if (!target) return entries;
  return [...entries].sort((a, b) => {
    const aMatch = (a.meanings ?? []).some((m) => normalizePos(m.partOfSpeech) === target) ? 0 : 1;
    const bMatch = (b.meanings ?? []).some((m) => normalizePos(m.partOfSpeech) === target) ? 0 : 1;
    return aMatch - bMatch;
  });
}

function sortMeaningsByPos(meanings: FreeDictMeaning[], preferPos: string): FreeDictMeaning[] {
  const target = normalizePos(preferPos);
  if (!target) return meanings;
  return [...meanings].sort((a, b) => {
    const aMatch = normalizePos(a.partOfSpeech) === target ? 0 : 1;
    const bMatch = normalizePos(b.partOfSpeech) === target ? 0 : 1;
    return aMatch - bMatch;
  });
}

// ─── Utility ──────────────────────────────────────────────────────────

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  // Trim to n-1 then append "…" so the total length stays ≤ n.
  return s.slice(0, n - 1) + "…";
}
