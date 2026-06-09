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

const ENV_BASE = (import.meta.env.VITE_FLUENTWITH_API_BASE as string | undefined) || "https://fluentwith.com";

export async function apiBase(): Promise<string> {
  const s = await getSettings();
  const candidate = (s.apiBaseOverride || ENV_BASE).trim();
  return candidate.replace(/\/+$/, "");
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
    const body = (await res.json()) as SavedServerErrorBody;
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
  const data = (await res.json()) as SaveServerResponse;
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
  const data = (await res.json()) as {
    ok: true;
    email: string;
    name: string | null;
    /** New post-redaction field; older servers won't include it. */
    mymemoryDe?: string;
  };
  return { email: data.email, name: data.name, mymemoryDe: data.mymemoryDe };
}

/** Optional: server-side lookup. We don't currently use it (the extension
 *  prefers Free Dictionary directly), but keeping the wrapper here makes
 *  it a one-line swap if we ever want server caching for word lookups. */
export async function lookupServer(
  token: string,
  body: { kind: "word"; headword: string } | { kind: "sentence"; text: string },
): Promise<DefinitionSnapshot> {
  const base = await apiBase();
  const res = await fetch(`${base}/api/ext/lookup`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new FluentwithApiError(res.status, await readError(res));
  return (await res.json()) as DefinitionSnapshot;
}
