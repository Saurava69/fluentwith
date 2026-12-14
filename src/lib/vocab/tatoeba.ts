// Tatoeba sentence fetcher — real crowd-sourced example sentences.
//
// Used as a fill-in provider in the fan-out in dictionary.ts: when
// Free Dictionary returns a definition but few or no examples, we
// pull short, natural sentences from Tatoeba.
//
// Attribution is required by Tatoeba's CC-BY-2.0-FR license. Each
// returned sentence carries its upstream id, contributor username,
// and license string so downstream renderers can display attribution
// (plan §7 risk: license tracking per-sentence).
//
// Called from server-side only. The extension never hits Tatoeba
// directly — everything funnels through /api/ext/lookup which caches
// into vocab_lookups.

/** One sentence we pass back to the fan-out. The attribution bundle
 *  (sentenceId, username, license) is NOT persisted into the default
 *  snapshot shape — only the raw text is. If we later decide to render
 *  per-sentence attribution in the popover, lift these fields into the
 *  snapshot then; for v1 we keep the bytes-per-row low and store a
 *  blanket "examples from Tatoeba, CC BY 2.0 FR" credit in the UI. */
export interface TatoebaSentence {
  text: string;
  sentenceId: number;
  username?: string;
  license: string;
}

interface TatoebaRawSentence {
  id?: number;
  text?: string;
  license?: string;
  user?: { username?: string } | null;
  lang?: string;
}

interface TatoebaRawResponse {
  results?: TatoebaRawSentence[];
}

/**
 * Fetch up to `limit` short, natural English sentences containing
 * `lemma`. Short-biased (sort=words) so the first results are the
 * most-usable for a learner.
 *
 * Returns an empty array on any failure — the fan-out treats this
 * the same as "no examples available", not as an error.
 */
export async function fetchTatoebaExamples(
  lemma: string,
  limit = 2,
): Promise<TatoebaSentence[]> {
  if (!lemma) return [];
  // Tatoeba's API (api_v0) accepts query + from=eng + sort=words for
  // shortest-first ordering. The `api.tatoeba.org` unstable endpoint
  // sometimes returns empty for common words — the production
  // `tatoeba.org/en/api_v0/search` is more reliable.
  const url = `https://tatoeba.org/en/api_v0/search?query=${encodeURIComponent(lemma)}&from=eng&sort=words`;
  const ctrl = new AbortController();
  // Short timeout — this is a BACKGROUND enrichment call. If Tatoeba
  // is slow, we don't block the lookup response; the enrich-on-hit
  // pass can try again later.
  const timeout = setTimeout(() => ctrl.abort(), 3_000);
  let data: TatoebaRawResponse;
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      // Tatoeba 302-redirects /eng/ → /en/; follow once.
      redirect: "follow",
      headers: { "Accept": "application/json" },
    });
    if (!res.ok) return [];
    data = (await res.json()) as TatoebaRawResponse;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }

  const results = Array.isArray(data.results) ? data.results : [];
  const out: TatoebaSentence[] = [];
  for (const s of results) {
    if (!s.text || typeof s.text !== "string") continue;
    // Filter aggressively: Tatoeba occasionally returns very long
    // sentences (translated paragraphs) for common words. Learners
    // want short ones. Also drop anything that doesn't contain the
    // headword as a substring — some results are translations whose
    // English rendering drifted.
    const lower = s.text.toLowerCase();
    if (!lower.includes(lemma.toLowerCase())) continue;
    if (s.text.length > 150) continue;
    if (s.text.length < 8) continue;
    const sentenceId = typeof s.id === "number" ? s.id : null;
    if (sentenceId === null) continue;
    out.push({
      text: s.text,
      sentenceId,
      username: s.user?.username,
      license: s.license ?? "CC BY 2.0 FR",
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Field-level backfill — just the raw sentence texts, no attribution
 * bundle. Used by the fan-out when it needs to splice Tatoeba sentences
 * into `WordDefinition.examples`.
 *
 * The attribution lives in the vocab_lookups row's source map (keyed
 * `examples: "tatoeba"`) — downstream renderers see that key and know
 * to show the blanket Tatoeba credit.
 */
export async function backfillExamplesFromTatoeba(
  lemma: string,
  limit = 2,
): Promise<string[]> {
  const sentences = await fetchTatoebaExamples(lemma, limit);
  return sentences.map((s) => s.text);
}
