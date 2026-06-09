// /api/coach/threads
//   GET  - list user's non-deleted threads, newest first.
//   POST - create a new (empty) thread; returns it.
//
// Both share the existing "coach" rate-limit bucket (30/min/user) —
// creating 30 empty threads in a minute is the same rough cost as
// chatting 30 times, so they share the budget intentionally.

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import {
  createCoachThread,
  listCoachThreads,
} from "@/lib/db/queries/coach";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  // Light rate limit shared with chat — listing threads is cheap but
  // a runaway client could still spam it.
  const rl = await rateLimit("coach", { userId: userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429 },
    );
  }
  const threads = await listCoachThreads(userId);
  // Serialize Date → ISO so the response survives JSON.
  return Response.json({
    threads: threads.map((t) => ({
      id: t.id,
      title: t.title,
      startedAt: t.startedAt.toISOString(),
      lastMessageAt: t.lastMessageAt?.toISOString() ?? null,
      preview: t.preview,
    })),
  });
}

export async function POST(req: NextRequest): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("coach", { userId: userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429 },
    );
  }
  const row = await createCoachThread(userId);
  return Response.json({
    thread: {
      id: row.id,
      title: row.title,
      startedAt: row.startedAt.toISOString(),
      lastMessageAt: null,
      preview: null,
    },
  }, { status: 201 });
}
