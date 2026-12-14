// Strongly-typed message envelope between content script, popup, options,
// and the background service worker.
//
// Everything that touches the network (Free Dictionary, MyMemory,
// FluentWith /api/ext/*) is funneled through the SW so we have one place
// to add caching, retries, and error logging. The exception is the Chrome
// built-in Prompt API, which only exists in window contexts (content
// script, popup, options), so it's invoked directly from the content
// script without a round-trip.

import type {
  DefinitionSnapshot,
  ExtensionSavePayload,
  RecentSave,
  WordSnapshot,
} from "./types";
import type { ReviewQuestionPayload, ReviewNextResult } from "./api";

export type ExtMessage =
  | { type: "WORD_LOOKUP"; headword: string }
  | { type: "TRANSLATE"; text: string; targetLang: string; sourceLang?: string }
  | { type: "SAVE"; payload: ExtensionSavePayload }
  | { type: "WHOAMI" }
  | { type: "COUNT_SAVES"; kind: "word" | "sentence"; headword: string }
  | { type: "REVIEW_NEXT" }
  | { type: "REVIEW_GRADE"; itemId: string; rating: "again" | "hard" | "good" | "easy" }
  // PING is a no-op handler used to wake the MV3 service worker before
  // the user needs it. We send a PING when the tab becomes visible
  // again after idle, so the SW is hot by the time the user clicks the
  // chip. Without this, the first message after a long idle can be
  // dropped because the SW startup races the message-port wakeup.
  | { type: "PING" };

export type WordLookupResponse =
  | { ok: true; snapshot: WordSnapshot; source: "dictionary_api" | "server" }
  | { ok: false; error: string };

export type TranslateResponse =
  | { ok: true; translated: string; source: "mymemory" }
  | { ok: false; error: string };

export type SaveResponse =
  | { ok: true; existed: boolean; recent: RecentSave }
  | { ok: false; error: string; status?: number };

export type WhoamiResponse =
  | { ok: true; email: string; name: string | null }
  | { ok: false; error: string; status?: number };

/** Dedup pre-check — "how many times has the user already saved this
 *  (kind, headword) across all pages?" The popover uses this to switch
 *  the Save footer from "Save word" to "Already saved N times" with a
 *  link to review. Failures are silent: the popover falls back to the
 *  plain Save flow. */
export type CountSavesResponse =
  | { ok: true; count: number }
  | { ok: false; error: string; status?: number };

/** Fetch the next due review item + its pre-built question. The
 *  Review tab in the popover shows nothing until this resolves; the
 *  tab is hidden entirely when the result's next is null. */
export type ReviewNextResponse =
  | { ok: true; result: ReviewNextResult }
  | { ok: false; error: string; status?: number };

/** Submit one FSRS grade and get the next question back in the same
 *  round-trip. result.next is null when the queue is empty — the
 *  extension closes the Review tab in that case. */
export type ReviewGradeResponse =
  | { ok: true; result: ReviewNextResult }
  | { ok: false; error: string; status?: number };

/** Trivial response to a PING. The exact shape doesn't matter — we
 *  only care that the handler runs (which keeps the SW alive long
 *  enough for the next real message). */
export type PingResponse = { ok: true; pong: true };

export type ExtResponse =
  | WordLookupResponse
  | TranslateResponse
  | SaveResponse
  | WhoamiResponse
  | CountSavesResponse
  | ReviewNextResponse
  | ReviewGradeResponse
  | PingResponse;

/** Re-exported for ergonomics in the SW dispatcher. */
export type { DefinitionSnapshot, ExtensionSavePayload, RecentSave, ReviewQuestionPayload, ReviewNextResult };
