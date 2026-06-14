// GET /api/me/sessions
//
// Returns the authenticated user's recent (non-video) sessions, newest
// first, joined with any persisted analysis report. Powers the History
// page list.
//
// Cursor-paginated. The cursor is the `startedAt` ISO string of the
// last row of the previous page; passing it back as `?cursor=…` returns
// the next page. The response carries `nextCursor` (the next cursor to
// pass) when more rows likely exist, or null when the page came back
// short of `limit`.
//
// Hero stats (Sessions / Minutes / Modes tried) live at /api/me/stats —
// they're SQL aggregates over the full history and are NOT computed
// from this paginated payload.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { listSessions } from "@/lib/db/queries/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(req: Request): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("read_user", { userId });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  const url = new URL(req.url);
  const limit = clampLimit(url.searchParams.get("limit"));
  const cursor = parseCursor(url.searchParams.get("cursor"));

  const rows = await listSessions(userId, { limit, cursor });
  // If we got a full page back, there MAY be more — return the last
  // row's startedAt as the next cursor. If we got fewer than `limit`,
  // we know we hit the tail; return null so the client can hide
  // "Load more". Standard cursor-pagination contract.
  const nextCursor = rows.length === limit && rows.length > 0
    ? rows[rows.length - 1].startedAt.toISOString()
    : null;

  return Response.json({ sessions: rows, nextCursor });
}

function clampLimit(raw: string | null): number {
  if (!raw) return DEFAULT_LIMIT;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

function parseCursor(raw: string | null): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}
