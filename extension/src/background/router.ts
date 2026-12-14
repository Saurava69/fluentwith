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
import { saveItem, whoami, lookupServer, countSaves, reviewNext, reviewGrade, FluentwithApiError } from "@/lib/api";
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

      // Signed-in path: prefer the server's multi-provider fan-out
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
  }
}
