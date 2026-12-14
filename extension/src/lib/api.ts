// FluentWith /api/ext/* client.
//
// Centralizes:
//   - Where the API lives (build-time env, with a chrome.storage override)
//   - Authorization header construction
//   - Error normalization (HTTP 401/410/429 mapped to readable messages)
//
// Used from the background SW (for Save and Whoami) and the Options page
// (for the Verify button).

import type {
  DefinitionSnapshot,
  ExtensionSavePayload,
  RecentSave,
} from "./types";
import { getSettings } from "./storage";
import { readBoundedJson } from "./safeJson";

const ENV_BASE = (import.meta.env.VITE_FLUENTWITH_API_BASE as string | undefined) || "https://fluentwith.com";

/**
 * Validate that a candidate API base URL is safe to use as the destination
 * for authenticated requests carrying the user's Bearer token.
 *
 * Accepts:
 *   - https:// (any host)
 *   - http://localhost or http://127.0.0.1 (dev only — explicit loopback,
 *     not other RFC1918 ranges, to keep the surface tight)
 *
 * Rejects everything else, including:
 *   - http:// to a non-loopback host (would ship the bearer token in the
 *     clear; also bypasses MV3 host_permissions in most cases)
 *   - javascript:, data:, blob:, file:, vbscript: (would XSS Options/Popup
 *     when the value is later interpolated into <a href=…> or
 *     chrome.tabs.create)
 *   - Anything that doesn't parse as a URL
 *
 * Falls back to ENV_BASE on any rejection. The Options UI surfaces an
 * error in the "Verify" flow when the user pastes an unsupported override,
 * but the fallback here is the last line of defense.
 */
export function isSafeApiBase(candidate: string): boolean {
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return false;
  }
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) {
    return true;
  }
  return false;
}

export async function apiBase(): Promise<string> {
  const s = await getSettings();
  const raw = (s.apiBaseOverride || "").trim().replace(/\/+$/, "");
  if (raw && isSafeApiBase(raw)) return raw;
  return ENV_BASE.replace(/\/+$/, "");
}

/**
 * Synchronous resolver for UI surfaces (Options, Popup) that need to
 * render a fluentwith.com link without an async round-trip through
 * chrome.storage. Pass the cached settings; we re-validate the override
 * on every call so a poisoned storage entry can't slip a `javascript:`
 * URL into an <a href=…> on this very page.
 */
export function resolveSafeApiBase(apiBaseOverride: string | undefined): string {
  const raw = (apiBaseOverride || "").trim().replace(/\/+$/, "");
  if (raw && isSafeApiBase(raw)) return raw;
  return ENV_BASE.replace(/\/+$/, "");
}

export type ApiError = { status: number; message: string };

export class FluentwithApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "FluentwithApiError";
  }
}

interface SaveServerResponse {
  ok: true;
  existed: boolean;
  item: {
    id: string;
    kind: "word" | "sentence";
    surface: string;
    headword: string;
    createdAt: string;
  };
}

interface SavedServerErrorBody {
  error?: string;
  retryAfterMs?: number;
}

async function readError(res: Response): Promise<string> {
  try {
    // Bound the error body too — a malicious server could try to OOM
    // us via the error path. 1 MB is well above any genuine error JSON.
    const body = (await readBoundedJson(res)) as SavedServerErrorBody;
    return body.error || res.statusText || `HTTP ${res.status}`;
  } catch {
    return res.statusText || `HTTP ${res.status}`;
  }
}

export async function saveItem(
  token: string,
  payload: ExtensionSavePayload,
): Promise<{ existed: boolean; recent: RecentSave; sourceUrl: string }> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/saved-items`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const data = (await readBoundedJson(res)) as SaveServerResponse;
  return {
    existed: data.existed,
    sourceUrl: payload.sourceUrl,
    recent: {
      id: data.item.id,
      kind: data.item.kind,
      surface: data.item.surface,
      headword: data.item.headword,
      createdAt: data.item.createdAt,
      sourceUrl: payload.sourceUrl,
    },
  };
}

export async function whoami(
  token: string,
): Promise<{ email: string; name: string | null; mymemoryDe: string | undefined }> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/whoami`, {
    method: "GET",
    headers: { "Authorization": `Bearer ${token}` },
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const data = (await readBoundedJson(res)) as {
    ok: true;
    email: string;
    name: string | null;
    /** New post-redaction field; older servers won't include it. */
    mymemoryDe?: string;
  };
  return { email: data.email, name: data.name, mymemoryDe: data.mymemoryDe };
}

/** Server-side word lookup via the richer multi-provider fan-out at
 *  /api/ext/lookup. Returns the richer snapshot shape (including US/UK
 *  audio, synonyms, antonyms, definitionsAll, etc) when the server
 *  response carries those fields.
 *
 *  Maps HTTP 404 to `null` so the background SW can transparently fall
 *  through to the local Free Dictionary path for unsigned-in users
 *  (install-and-use-immediately parity). All other HTTP errors throw
 *  FluentwithApiError so the Options "verify" flow can surface them.
 *
 *  This client only exposes the word-lookup path. The sentence-lookup
 *  path existed when the extension had an Explain tab backed by the
 *  server's cheap-model endpoint; that tab was removed (Dec 2026) when
 *  the extension dropped all LLM dependencies. The route still accepts
 *  kind="sentence" for the webapp's video popover, but the extension
 *  no longer calls it. */
export async function lookupServer(
  token: string,
  body: { kind: "word"; headword: string },
): Promise<DefinitionSnapshot | null> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/lookup`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  return (await readBoundedJson(res)) as DefinitionSnapshot;
}

/** Query how many times the user has already saved a given
 *  (kind, headword) across all pages. Powers the Meaning tab's dedup
 *  footer: when the count is > 0 the UI shows "Already saved N times"
 *  instead of a plain "Save word" button.
 *
 *  `headword` must be in the normalized form the save path writes —
 *  lowercase for words. The caller (background SW) applies this
 *  normalization before sending.
 *
 *  Any auth / network error throws; the popover's dedup UI renders
 *  only when this resolves successfully, so a transient failure
 *  silently degrades to the plain save button. */
export async function countSaves(
  token: string,
  kind: "word" | "sentence",
  headword: string,
): Promise<number> {
  const base = await apiBase();
  const url = new URL(`${base}/api/ext/saved-items/count`);
  url.searchParams.set("kind", kind);
  url.searchParams.set("headword", headword);
  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { "Authorization": `Bearer ${token}` },
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const body = (await readBoundedJson(res)) as { count: number };
  return typeof body.count === "number" ? body.count : 0;
}

/** Delete EVERY save of (kind, headword) from the user's deck. Used
 *  by the Meaning footer's "Remove" button. Returns the number of
 *  rows deleted — 0 means the word was already absent (benign). */
export async function removeSavesByHeadword(
  token: string,
  kind: "word" | "sentence",
  headword: string,
): Promise<number> {
  const base = await apiBase();
  const url = new URL(`${base}/api/ext/saved-items/by-headword`);
  url.searchParams.set("kind", kind);
  url.searchParams.set("headword", headword);
  const res = await fetch(url.toString(), {
    method: "DELETE",
    headers: { "Authorization": `Bearer ${token}` },
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const body = (await readBoundedJson(res)) as { ok: true; deleted: number };
  return typeof body.deleted === "number" ? body.deleted : 0;
}

/** Shape of ONE review question handed to the extension by
 *  /api/ext/review/next and /api/ext/review/[id]/grade. Kept in sync
 *  manually with src/lib/srs/questions.ts's ReviewQuestion type.
 *  The extension never builds questions itself — the server runs the
 *  WordNet distractor generator and hands the finished payload here. */
export interface ReviewQuestionPayload {
  itemId: string;
  type: "recall" | "recognize" | "cloze" | "paraphrase";
  prompt: string;
  options: string[];
  correctAnswer: string;
}

export interface ReviewNextResult {
  /** Null when nothing is due; the extension hides the Review tab. */
  next: {
    item: { id: string; kind: "word" | "sentence"; surface: string; headword: string };
    question: ReviewQuestionPayload;
  } | null;
  /** Total currently-due count (BEFORE this grade, for review/next;
   *  AFTER this grade, for review/grade). Used by the tab badge. */
  dueCount: number;
}

/** Fetch the next due item + its pre-built question. Returns
 *  `{ next: null, dueCount: 0 }` when nothing is due. Any failure
 *  throws — callers show the Review tab only on success. */
export async function reviewNext(token: string): Promise<ReviewNextResult> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/review/next`, {
    method: "GET",
    headers: { "Authorization": `Bearer ${token}` },
  });
  if (res.status === 204) {
    // 204 means nothing's due. The server packs the count into a
    // header so we don't need a second round-trip.
    const header = res.headers.get("x-fw-due-count");
    const dueCount = header ? parseInt(header, 10) || 0 : 0;
    return { next: null, dueCount };
  }
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const body = (await readBoundedJson(res)) as {
    item: ReviewNextResult["next"] extends { item: infer T } ? T : never;
    question: ReviewQuestionPayload;
    dueCount: number;
  };
  return {
    next: { item: body.item, question: body.question },
    dueCount: typeof body.dueCount === "number" ? body.dueCount : 0,
  };
}

/** Submit a grade for one review item. Returns the next question (or
 *  null when the queue is empty) plus the updated due count — the UI
 *  can advance without a second round-trip. */
export async function reviewGrade(
  token: string,
  itemId: string,
  rating: "again" | "hard" | "good" | "easy",
): Promise<ReviewNextResult> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/review/${encodeURIComponent(itemId)}/grade`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ rating }),
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  const body = (await readBoundedJson(res)) as {
    ok: true;
    next: ReviewNextResult["next"];
    dueCount: number;
  };
  return {
    next: body.next,
    dueCount: typeof body.dueCount === "number" ? body.dueCount : 0,
  };
}
