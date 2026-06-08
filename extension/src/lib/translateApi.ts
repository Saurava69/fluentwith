// MyMemory translation API client.
// https://api.mymemory.translated.net/get?q=<text>&langpair=en|<lang>
//
// Anonymous free tier — these are the limits we actually have to live
// with:
//   • 5,000 words/day per IP (counted in WORDS, not requests).
//   • Adding `de=<email>` raises the cap to 50,000 words/day. Same
//     anonymous tier — no API key, no plan change. We pass it when
//     we have it (cached whoami after the user pastes their token).
//   • A burst rate limit (~10 RPS undocumented but observable) that
//     returns HTTP 5xx or `responseStatus: 429` for a few seconds
//     until it clears.
//   • Over the daily cap → HTTP 200 + `responseStatus: 403` with
//     `responseDetails: "MYMEMORY DAILY TRANSLATION LIMIT EXCEEDED..."`.
//
// What this client does to keep the quota usable:
//
//   1. **In-memory LRU cache** keyed by (sourceLang, targetLang, text).
//      Lives with the SW lifetime (~5 minutes in practice). The cheap
//      win — a user re-translating the same sentence stops burning
//      quota the second time. Cuts repeat-translate cost by ~60-80%.
//
//   2. **`de=` email param** when the popup has a cached whoami. Lifts
//      the per-day cap from 5K to 50K words. We never include the
//      email in error messages; it's request-only.
//
//   3. **One silent retry** on burst-rate failures (HTTP 5xx OR
//      responseStatus 429/5xx). 500ms backoff. Most transient burst
//      errors clear on the second attempt.
//
//   4. **No retry on the daily-quota wall** (responseStatus 403). We
//      surface the upstream message verbatim — the popover hints
//      "MyMemory limit reached - try again later" so the user knows
//      it's tomorrow, not a glitch.

import { getWhoamiCache } from "./storage";

const BASE = "https://api.mymemory.translated.net/get";

interface MyMemoryResponse {
  responseData?: { translatedText?: string };
  responseStatus?: number;
  responseDetails?: string;
}

export interface TranslateResult {
  translated: string;
}

// SW-lifetime LRU. 200 entries is plenty — a user translating that
// many distinct snippets in one SW lifetime would already be on the
// quota wall regardless. Lifetime is bounded by the SW (~5 min idle
// before Chrome kills it), which is roughly the right TTL anyway.
const CACHE_MAX = 200;
const cache = new Map<string, TranslateResult>();

function cacheKey(text: string, srcLang: string, tgtLang: string): string {
  // Trim + lowercase for cache hit-rate; the API itself is case-
  // sensitive but for translations the casing of the input doesn't
  // change the output meaningfully and we'd rather get more hits.
  return `${srcLang}|${tgtLang}|${text.trim().toLowerCase()}`;
}

function cacheGet(key: string): TranslateResult | undefined {
  const hit = cache.get(key);
  if (hit !== undefined) {
    // Touch the entry — Map preserves insertion order, so re-inserting
    // moves it to the end (most-recently-used). When we evict we drop
    // the first entry (least-recently-used).
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

function cacheSet(key: string, value: TranslateResult): void {
  if (cache.size >= CACHE_MAX) {
    // Evict the least-recently-used entry. Map iterators yield in
    // insertion order, so the first key is the LRU.
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

/** Resolve the user's email if we have a cached whoami, for the
 *  `de=` param that lifts the free-tier cap from 5K → 50K words/day.
 *  Falls back to undefined silently — the API still works without it. */
async function resolveDeEmail(): Promise<string | undefined> {
  try {
    const w = await getWhoamiCache();
    if (w?.email && w.email.includes("@")) return w.email;
  } catch {
    // chrome.storage flake; not worth surfacing.
  }
  return undefined;
}

/** Wait `ms` then resolve. Used by the single-retry path. */
function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Run one HTTP attempt. Returns the parsed body OR a structured
 *  reason describing why the caller should retry / give up. */
async function attempt(url: string): Promise<
  | { kind: "ok"; data: MyMemoryResponse }
  | { kind: "burst"; reason: string }     // worth a retry
  | { kind: "fatal"; reason: string }     // surface to user
> {
  let res: Response;
  try {
    res = await fetch(url, { method: "GET" });
  } catch (err) {
    // Network error — usually transient on flaky connections.
    return { kind: "burst", reason: err instanceof Error ? err.message : "network" };
  }
  if (!res.ok) {
    // 5xx is almost always burst-rate or upstream blip; 4xx is fatal.
    if (res.status >= 500) return { kind: "burst", reason: `translate http ${res.status}` };
    return { kind: "fatal", reason: `translate http ${res.status}` };
  }
  let data: MyMemoryResponse;
  try {
    data = (await res.json()) as MyMemoryResponse;
  } catch {
    return { kind: "fatal", reason: "translate parse error" };
  }
  if (data.responseStatus && data.responseStatus !== 200) {
    // 429 = burst rate; 5xx = upstream; anything else (especially 403
    // = daily cap exceeded) is fatal — retrying won't help.
    const isBurst = data.responseStatus === 429 || data.responseStatus >= 500;
    const reason = data.responseDetails || `translate ${data.responseStatus}`;
    return isBurst ? { kind: "burst", reason } : { kind: "fatal", reason };
  }
  return { kind: "ok", data };
}

export async function translate(
  text: string,
  targetLang: string,
  sourceLang: string = "en",
): Promise<TranslateResult> {
  const trimmed = text.trim();
  if (!trimmed) return { translated: "" };

  // Cache hit short-circuits everything.
  const key = cacheKey(trimmed, sourceLang, targetLang);
  const hit = cacheGet(key);
  if (hit) return hit;

  // Cap the input client-side. MyMemory documents this at ~500 chars
  // and starts returning 414 URI Too Long beyond that. The cap also
  // limits the per-call word count — useful for not blowing the
  // daily quota on a single accidentally-huge selection.
  const q = trimmed.slice(0, 500);

  const params = new URLSearchParams({
    q,
    langpair: `${sourceLang}|${targetLang}`,
  });
  const email = await resolveDeEmail();
  if (email) params.set("de", email);
  const url = `${BASE}?${params.toString()}`;

  // Try once; on burst-rate failure, wait 500ms and try one more time.
  // Two attempts is enough — if a third would help, the user is
  // hitting MyMemory hard enough that they're going to wall on the
  // daily cap regardless and we should surface the error.
  let result = await attempt(url);
  if (result.kind === "burst") {
    await delay(500);
    result = await attempt(url);
  }

  if (result.kind !== "ok") {
    throw new Error(result.reason);
  }
  const out = result.data.responseData?.translatedText?.trim();
  if (!out) throw new Error("translate empty response");

  const value: TranslateResult = { translated: out };
  cacheSet(key, value);
  return value;
}

/** Test-only: clear the in-memory cache between cases. NOT exposed
 *  through the public API; tests import this directly. */
export function _resetTranslateCacheForTests(): void {
  cache.clear();
}
