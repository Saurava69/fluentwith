// POST /api/sessions/[id]/analyze
//
// Re-runs the analyzer for an existing session. Used by the report page's
// Retry button after a failed analysis. Server looks up everything by
// sessionId - no payload required from the client.
//
// IMPORTANT: this route does NOT run runAnalyzeFor inline. The analyze
// pipeline can take 2-4 minutes (one Sonnet call with up to 14k output
// tokens), which exceeds Vercel Hobby's 60s function cap. Instead we
// fire a "session/analyze-requested" event and let the analyzeSession
// Inngest function handle the heavy work in the background.
//
// Client experience: this route returns ~200ms with status="running".
// The report page polls /api/me/sessions/[id] (or refreshes) to see
// when analysisStatus flips to "ready" / "failed".

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { getSessionHead, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const { id: sessionId } = await ctx.params;

  // `export` bucket (5/hour/user) — analyze is the manual-retry button,
  // each press dispatches a long Sonnet job. If it's failing 5x/hour the
  // system has a real problem; more retries won't help. Strict by design.
  const rl = await rateLimit("export", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  const sessionRow = await getSessionHead(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  if (!sessionRow.endedAt) {
    return Response.json({ error: "session is still open" }, { status: 409 });
  }

  // Mark running BEFORE firing the event so the UI sees the running
  // state instantly. analyzeSession.ts re-asserts this defensively.
  await setAnalysisStatus(userId, sessionId, "running");

  // Best-effort dispatch. If Inngest is misconfigured (missing event key
  // in dev, network blip), surface that as a 502 so the user knows the
  // retry didn't actually start - different from "analysis pending".
  try {
    await inngest.send({
      name: "session/analyze-requested",
      data: { sessionId, userId, mode: sessionRow.mode },
    });
  } catch (e) {
    await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    const detail = e instanceof Error ? e.message : String(e);
    return Response.json({ error: "couldn't queue analysis", detail }, { status: 502 });
  }

  return Response.json({ ok: true, status: "running" });
}
