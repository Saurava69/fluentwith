// Message dispatcher for the background SW.
//
// Every cross-origin fetch lives behind one of these handlers so
// content/popup/options never have to think about CORS, the API base,
// or token retrieval - they just send a typed message.
//
// chrome.runtime.onMessage handlers MUST return `true` (or async-respond
// before returning) to keep the message channel open for an async
// response. We use the `(msg, sender, sendResponse) => {…; return true}`
// pattern; promise-returning handlers are flaky across Chrome versions.
//
// Sender validation:
// chrome.runtime.onMessage receives messages from same-extension contexts
// (content scripts, popup, options) AND - if the manifest declared
// externally_connectable - from web pages or other extensions.
//
// We do NOT declare externally_connectable in manifest.json. By default,
// MV3 blocks all page→ext sendMessage/connect from web pages and other
// extensions. (We previously declared `externally_connectable: {matches: []}`
// to make the closed policy visible to reviewers, but Edge surfaces a
// warning on that exact form — "specifies neither 'matches' nor 'ids';
// nothing will be able to connect" — even though the resulting policy is
// identical. Omitting the key is cleaner and avoids the warning. The
// closed policy is now documented HERE, in the code that actually
// enforces it, rather than in manifest signaling.)
//
// We still validate sender.id === chrome.runtime.id below as
// defense-in-depth: if a future manifest change adds externally_connectable
// (e.g. for a web companion), the SAVE/WHOAMI handlers don't become
// instantly exploitable. Cross-extension messages always have a different
// sender.id and are rejected here.

import type { ExtMessage, ExtResponse } from "@/lib/messages";
import { fetchWord } from "@/lib/dictionaryApi";
import { translate } from "@/lib/translateApi";
import { saveItem, whoami, lookupServer, countSaves, removeSavesByHeadword, reviewNext, reviewGrade, FluentwithApiError } from "@/lib/api";
import { getSettings, prependRecentSave, setWhoamiCache } from "@/lib/storage";

// Per-SW-lifetime word lookup cache. Wakes/sleeps with the SW so it's
// effectively ~5min in practice; that's plenty for the "user looks up the
// same word twice in a row" path.
const wordCache = new Map<string, Awaited<ReturnType<typeof fetchWord>>>();

chrome.runtime.onMessage.addListener((msg: ExtMessage, sender, sendResponse) => {
  // Defense-in-depth: only accept messages from our own extension's
  // contexts. Messages from web pages (when externally_connectable is
  // ever added) carry sender.url + sender.origin and an undefined or
  // mismatched sender.id; messages from other extensions carry a
  // different sender.id. Either is rejected.
  if (sender.id !== chrome.runtime.id) {
    sendResponse({ ok: false, error: "unauthorized sender" } satisfies ExtResponse);
    return false;
  }
  void handle(msg).then(sendResponse).catch((err) => {
    console.warn("[fluentwith][bg] handler threw:", err);
    sendResponse({ ok: false, error: String(err?.message ?? err) } satisfies ExtResponse);
  });
  return true; // keep the channel open for async sendResponse
});

async function handle(msg: ExtMessage): Promise<ExtResponse> {
  switch (msg.type) {
    case "PING": {
      // No-op wake-up. The mere act of receiving + responding keeps
      // the SW alive for the standard ~30s idle window, so the user's
      // *next* (real) message lands on a hot SW instead of racing the
      // cold-start. Sent from content/index.tsx on visibilitychange.
      return { ok: true, pong: true };
    }
    case "WORD_LOOKUP": {
      const key = msg.headword.trim().toLowerCase();
      if (!key) return { ok: false, error: "empty headword" };
      const mode = msg.mode ?? "rich";

      // `fast` mode: skip the server entirely, hit local Free Dictionary
      // for a thin snapshot in ~300-500ms. The content script fires this
      // in parallel with a rich request so the popover paints SOMETHING
      // quickly even when the server's enrichment path is slow (2-10s
      // cold). When rich lands, the popover rerenders with the fuller
      // shape (US/UK audio, synonyms, "more definitions").
      if (mode === "fast") {
        let snap = wordCache.get(key);
        if (snap === undefined) {
          snap = await fetchWord(key);
          wordCache.set(key, snap);
        }
        if (!snap) return { ok: false, error: "no entry found" };
        return { ok: true, snapshot: snap, source: "dictionary_api" };
      }

      // `rich` mode (default): prefer the server's multi-provider fan-out
      // (Free Dictionary + WordNet + Tatoeba background enrichment).
      // Response carries the richer snapshot shape (US/UK IPA, audio
      // URLs, synonyms, antonyms, definitionsAll, definitionSimple,
      // sources map). 404 falls through to the local Free-Dict path
      // so an unknown word on the server can still try the Free Dict
      // direct call — one last chance before showing "no entry".
      const settings = await getSettings();
      if (settings.token) {
        try {
          const snap = await lookupServer(settings.token, { kind: "word", headword: key });
          if (snap && snap.kind === "word") {
            return { ok: true, snapshot: snap, source: "server" };
          }
          // snap is null on 404 or !== "word" on an unexpected shape.
          // In either case fall through to the local path.
        } catch (err) {
          // 401/410 on the server → fall through so the extension stays
          // usable while the user reverifies in Options. Other errors
          // are logged and we still fall through — the local Free Dict
          // path is a reasonable degraded experience.
          console.warn("[fluentwith][bg] server lookup failed, falling back:", err);
        }
      }

      // Unsigned-in or server-miss fallback: direct Free Dictionary.
      // Thin snapshot (no US/UK split, no synonyms, no "Show simple").
      // The popover's MeaningTab handles the thin shape gracefully.
      let snap = wordCache.get(key);
      if (snap === undefined) {
        snap = await fetchWord(key);
        wordCache.set(key, snap);
      }
      if (!snap) return { ok: false, error: "no entry found" };
      return { ok: true, snapshot: snap, source: "dictionary_api" };
    }

    case "TRANSLATE": {
      try {
        // sourceLang is optional in the message envelope so old content-
        // script bundles (mid-update, before the user reloads the
        // extension) keep working — translate() falls back to "en"
        // when the third arg is undefined.
        const r = await translate(msg.text, msg.targetLang, msg.sourceLang);
        return { ok: true, translated: r.translated, source: "mymemory" };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "SAVE": {
      const settings = await getSettings();
      if (!settings.token) return { ok: false, error: "no token", status: 0 };
      try {
        const r = await saveItem(settings.token, msg.payload);
        await prependRecentSave(r.recent);
        return { ok: true, existed: r.existed, recent: r.recent };
      } catch (err) {
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "WHOAMI": {
      const settings = await getSettings();
      if (!settings.token) {
        await setWhoamiCache(null);
        return { ok: false, error: "no token", status: 0 };
      }
      try {
        const r = await whoami(settings.token);
        await setWhoamiCache({
          email: r.email,
          name: r.name,
          mymemoryDe: r.mymemoryDe,
          checkedAt: Date.now(),
        });
        return { ok: true, email: r.email, name: r.name };
      } catch (err) {
        if (err instanceof FluentwithApiError && (err.status === 401 || err.status === 410)) {
          await setWhoamiCache(null);
        }
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "COUNT_SAVES": {
      // Dedup pre-check for the Meaning tab footer. The popover fires
      // this in parallel with WORD_LOOKUP; a response of count:N > 0
      // flips the Save button copy to "Already saved N times" and
      // surfaces a link to review.
      //
      // Silent-fail on no token: unsigned-in users don't have a backend
      // to query, so count:0 is the right default — they get the plain
      // Save flow. Same for any transient network error; a legit dedup
      // UI is a nicety, not a correctness requirement.
      const settings = await getSettings();
      if (!settings.token) return { ok: true, count: 0 };
      const key = msg.headword.trim();
      if (!key) return { ok: true, count: 0 };
      try {
        const count = await countSaves(settings.token, msg.kind, key);
        return { ok: true, count };
      } catch (err) {
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "REMOVE_SAVES": {
      // Delete all saves of (kind, headword) across every clipId.
      // Fired by the Meaning footer's "Remove" button when a user
      // has previously-saved this word and wants to drop it from
      // the deck entirely.
      const settings = await getSettings();
      if (!settings.token) return { ok: false, error: "no token", status: 0 };
      const key = msg.headword.trim();
      if (!key) return { ok: false, error: "empty headword" };
      try {
        const deleted = await removeSavesByHeadword(settings.token, msg.kind, key);
        return { ok: true, deleted };
      } catch (err) {
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "REVIEW_NEXT": {
      // Fetch the next due saved item + pre-built question for the
      // in-popover Review tab. Returns `{ next: null, dueCount: 0 }`
      // on no-token and on 204 (nothing due) — both paths produce
      // the same UI outcome (tab hidden).
      const settings = await getSettings();
      if (!settings.token) return { ok: true, result: { next: null, dueCount: 0 } };
      try {
        const result = await reviewNext(settings.token);
        return { ok: true, result };
      } catch (err) {
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "REVIEW_GRADE": {
      // Submit one FSRS grade + receive the next question. The
      // extension loops through the due queue without any further
      // round-trips — each grade's response carries both the new
      // state (ignored here; server owns it) and the next question.
      const settings = await getSettings();
      if (!settings.token) return { ok: false, error: "no token", status: 0 };
      try {
        const result = await reviewGrade(settings.token, msg.itemId, msg.rating);
        return { ok: true, result };
      } catch (err) {
        if (err instanceof FluentwithApiError) {
          return { ok: false, error: err.message, status: err.status };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    case "FETCH_AUDIO": {
      // Pronunciation mp3 fetch — routed through the SW so the file
      // bypasses page CSP restrictions. Content script hands us a URL,
      // we download under the extension's own CSP (the dictionary CDN
      // is already in host_permissions), convert to a data: URL, and
      // return it for `new Audio(dataUrl).play()` in the content
      // script's shadow DOM. Strict-CSP pages like Wikipedia allow
      // `data:` in default-src, so playback just works.
      //
      // Cached per-URL for the SW's lifetime (~5min idle before
      // Chrome unloads the SW) — repeat US/UK clicks on the same word
      // are instant.
      return fetchAudioHandler(msg.url);
    }
  }
}

// ─── FETCH_AUDIO cache + helpers ──────────────────────────────────────────
//
// Keyed by URL. Chrome unloads the SW after ~30s idle (or longer under
// heavy use), so the cache is effectively bounded by memory — a mp3 is
// ~15-40 KB raw, maybe 20-55 KB as base64. Hundreds fit comfortably;
// thousands might start showing GC pressure. We don't need LRU for the
// pronunciation use case.

const audioCache = new Map<string, string>();
const AUDIO_FETCH_TIMEOUT_MS = 5000;

async function fetchAudioHandler(url: string): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  if (!url || typeof url !== "string") return { ok: false, error: "empty url" };
  // Whitelist: only allow https URLs on the dictionary CDN. Without
  // this, a compromised content script could ask the SW to fetch
  // arbitrary URLs under the extension's privileged origin. Keep this
  // list narrow — add hosts only when we verify the Free Dictionary
  // response actually uses them.
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return { ok: false, error: "non-https" };
    host = u.hostname;
  } catch {
    return { ok: false, error: "invalid url" };
  }
  if (host !== "api.dictionaryapi.dev") {
    return { ok: false, error: `host not allowed: ${host}` };
  }

  const cached = audioCache.get(url);
  if (cached) return { ok: true, dataUrl: cached };

  const ctrl = new AbortController();
  const timeoutId = setTimeout(() => ctrl.abort(), AUDIO_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return { ok: false, error: `http ${res.status}` };
    // Content-type guard: a 404 HTML page would also be ok:true;
    // reject anything that isn't audio/*. Belt-and-braces against
    // the dictionary CDN serving an error body with 200.
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("audio/")) {
      return { ok: false, error: `unexpected content-type: ${contentType}` };
    }
    const blob = await res.blob();
    // Cap at 500 KB — any dictionary mp3 is well under this. If we
    // ever see legitimate audio above, bump; otherwise this is a
    // safety net against a misbehaving upstream shipping a massive
    // body.
    if (blob.size > 500 * 1024) {
      return { ok: false, error: `audio too large: ${blob.size}` };
    }
    const dataUrl = await blobToDataUrl(blob);
    audioCache.set(url, dataUrl);
    return { ok: true, dataUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (ctrl.signal.aborted) return { ok: false, error: "timeout" };
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timeoutId);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("FileReader returned non-string"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}
