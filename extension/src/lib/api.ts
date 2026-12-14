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
 *  Sentence lookups (kind="sentence") still throw on 404 — the caller
 *  there is the Explain-fallback flow, which doesn't have a local
 *  fallback, so a null from a transient 404 would be worse than an
 *  error. Sentence LLM path is out of scope for the richer-lookup
 *  refactor; it keeps its existing behavior. */
export async function lookupServer(
  token: string,
  body: { kind: "word"; headword: string } | { kind: "sentence"; text: string },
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
  if (res.status === 404 && body.kind === "word") return null;
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  return (await readBoundedJson(res)) as DefinitionSnapshot;
}
