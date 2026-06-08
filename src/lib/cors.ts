// CORS helpers, scoped to /api/ext/* routes only.
//
// The default Next.js cross-origin posture is "same-origin or your CORS
// problem". Our extension talks from a `chrome-extension://<id>` origin,
// which is genuinely cross-origin, so the /api/ext/* routes opt in
// explicitly. We DON'T add CORS to the cookie-based /api/* routes - those
// stay first-party only, which is the whole reason the extension uses
// bearer-token auth instead of riding the session cookie.
//
// In production we only allow extension origins listed in the
// EXTENSION_ALLOWED_ORIGINS env var (comma-separated). In dev we allow
// any chrome-extension:// origin so loading-unpacked-during-iteration
// doesn't require a server restart per ID change.

import type { NextRequest } from "next/server";

const EXT_ORIGIN_PREFIX = "chrome-extension://";

function allowedOriginsFromEnv(): Set<string> {
  const raw = process.env.EXTENSION_ALLOWED_ORIGINS || "";
  return new Set(
    raw.split(",").map((s) => s.trim()).filter(Boolean),
  );
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (!origin.startsWith(EXT_ORIGIN_PREFIX)) return false;
  if (process.env.NODE_ENV !== "production") return true;
  return allowedOriginsFromEnv().has(origin);
}

/** Headers to attach to a response if `origin` is permitted. Returns
 *  an empty object when the origin is denied - the lack of an
 *  Access-Control-Allow-Origin header is exactly the right signal. */
export function corsHeaders(origin: string | null): Record<string, string> {
  if (!isAllowedOrigin(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin as string,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

/** Preflight handler. Routes export this directly: `export const OPTIONS = preflight;`. */
export function preflight(req: NextRequest): Response {
  const origin = req.headers.get("origin");
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

/** Returns a new Response with CORS headers merged in. Use this on every
 *  return path (including error returns) so 4xx/5xx responses are still
 *  readable by the extension. */
export function withCors(res: Response, req: NextRequest): Response {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);
  if (Object.keys(cors).length === 0) return res;
  // Response objects are immutable; clone-with-new-headers.
  const merged = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) merged.set(k, v);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: merged,
  });
}
