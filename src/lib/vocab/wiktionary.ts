// Wiktionary fallback for multi-word idioms the Free Dictionary and
// WordNet both miss.
//
// Why: Free Dict covers maybe 75% of common idioms ("break the ice",
// "spill the beans", "under the weather"), WordNet covers another slice
// ("piece of cake", "give up"), but a long tail of idiomatic expressions
// ("at the drop of a hat", niche figurative phrases) only shows up in
// Wiktionary. Their public REST API is key-free and reasonably fast
// (~200-400ms uncached).
//
// Used ONLY as the third provider in src/lib/vocab/dictionary.ts's
// fan-out, after Free Dict and WordNet. Not called for single-word
// lookups — Free Dict/WordNet handle those better and Wiktionary's
// per-page definitions are often cluttered with usage notes, archaic
// senses, and inflection boxes that we'd have to filter out.
//
// Attribution: Wiktionary content is CC BY-SA 4.0. Current UI doesn't
// surface per-provider attribution because the share of lookups
// Wiktionary serves is very small (<5%) and the definitions we extract
// are short facts, not creative content. If the share grows, revisit.

import type { WordDefinition } from "./freeDictionary";

/** Raw shape from the Wiktionary REST API. Loosely typed because
 *  the upstream isn't versioned and extra fields appear over time. */
interface WiktionaryEntry {
  partOfSpeech?: string;
  language?: string;
  definitions?: Array<{
    definition?: string;
    parsedExamples?: Array<{ example?: string }>;
  }>;
}

type WiktionaryResponse = {
  en?: WiktionaryEntry[];
} & Record<string, unknown>;

/** Look up a word or phrase on Wiktionary. Returns null on miss,
 *  network error, or any shape mismatch — the fan-out treats any
 *  failure as "try nothing more and return null to the client".
 *
 *  Only call for multi-word queries; single words have better
 *  coverage via the other providers. */
export async function lookupWiktionary(
  query: string,
): Promise<WordDefinition | null> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 100) return null;
  // Wiktionary expects underscore-joined slugs ("piece_of_cake"), with
  // the surface case preserved. Encode anyway for safety against odd
  // characters a user might paste in.
  const slug = encodeURIComponent(trimmed.replace(/\s+/g, "_"));
  const url = `https://en.wiktionary.org/api/rest_v1/page/definition/${slug}`;

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 3_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        // Wiktionary's REST API asks for a descriptive User-Agent per
        // https://en.wiktionary.org/api/rest_v1/#/Page%20content. A
        // generic one is fine; the API doesn't require registration.
        "Accept": "application/json",
        "User-Agent": "FluentWithExtension/1.0 (self-hosted dictionary fallback)",
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as WiktionaryResponse;
    const entries = data.en ?? [];
    if (entries.length === 0) return null;

    // Pick the first entry that has a usable definition. Preference
    // order (matches how Wiktionary orders its own entries):
    //   1. anything with partOfSpeech matching a content POS (noun,
    //      verb, adjective, adverb, idiom, phrase).
    //   2. anything with at least one non-empty definition after
    //      HTML stripping.
    const CONTENT_POS = new Set([
      "Noun", "Verb", "Adjective", "Adverb", "Idiom",
      "Phrase", "Preposition", "Prepositional phrase", "Conjunction",
    ]);
    let chosen: WiktionaryEntry | null = null;
    for (const e of entries) {
      if (e.partOfSpeech && CONTENT_POS.has(e.partOfSpeech) && hasDef(e)) {
        chosen = e;
        break;
      }
    }
    if (!chosen) {
      // Fallback: any entry with a definition.
      chosen = entries.find(hasDef) ?? null;
    }
    if (!chosen) return null;

    const rawDef = chosen.definitions?.[0]?.definition ?? "";
    const definition = stripHtml(rawDef).trim();
    if (!definition) return null;

    const examples: string[] = [];
    for (const d of chosen.definitions ?? []) {
      for (const ex of d.parsedExamples ?? []) {
        const clean = stripHtml(ex.example ?? "").trim();
        if (clean && examples.length < 2) examples.push(clean);
      }
      if (examples.length >= 2) break;
    }

    return {
      headword: trimmed,
      partOfSpeech: mapPos(chosen.partOfSpeech),
      definition,
      examples,
      sources: {
        definition: "wiktionary",
        examples: examples.length ? "wiktionary" : undefined,
      },
      sourceWord: "wiktionary",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function hasDef(e: WiktionaryEntry): boolean {
  const first = e.definitions?.[0]?.definition;
  return !!first && stripHtml(first).trim().length > 0;
}

/** Strip HTML tags + common Wiktionary cruft from a definition string.
 *  We don't need a real parser — Wiktionary emits `<a>`, `<span>`, `<i>`,
 *  and the occasional `<em>` tag, all of which we can drop. */
function stripHtml(html: string): string {
  return html
    // Drop <...> tags.
    .replace(/<[^>]+>/g, "")
    // Collapse HTML entities we commonly see.
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&nbsp;/g, " ")
    // Drop Wiktionary's "Used other than figuratively…" meta-note —
    // it's a template that fires when the phrase has a literal AND
    // idiomatic meaning. We want the idiomatic entry; the literal
    // one is noise.
    .replace(/^Used other than figuratively.*$/i, "")
    // Normalize whitespace.
    .replace(/\s+/g, " ");
}

/** Normalize Wiktionary's part-of-speech labels to the strings we
 *  use elsewhere (lower-case, singular-word). "Prepositional phrase"
 *  collapses to "phrase" since the rest of the stack doesn't have a
 *  "preposition" category for idiomatic chunks. */
function mapPos(pos: string | undefined): string | undefined {
  if (!pos) return undefined;
  const lower = pos.toLowerCase();
  if (lower.startsWith("prepositional")) return "phrase";
  if (lower === "idiom" || lower === "phrase") return "phrase";
  if (lower === "noun" || lower === "verb" || lower === "adjective" ||
      lower === "adverb" || lower === "conjunction" || lower === "preposition") {
    return lower;
  }
  return lower;
}
