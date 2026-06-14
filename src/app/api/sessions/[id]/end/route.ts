// POST /api/sessions/[id]/end
//
// Body: { telemetry, durationSec }
// Behavior:
//   1. Marks the session ended (writes the final telemetry blob to the
//      practiceSessions row).
//   2. Sets analysisStatus = "running".
//   3. Fires "session/analyze-requested" - analyzeSession.ts (Inngest)
//      picks it up and runs the long Sonnet call out-of-band.
//   4. Returns immediately. The client polls /api/me/sessions/[id]
//      to see when analysisStatus flips to "ready".
//
// Why the analyze isn't run inline: it can take 2–4 minutes on long
// sessions (one Sonnet call with up to 14k output tokens, sometimes
// retried for schema repair). Vercel's Hobby plan caps function
// duration at 60s, so the analyze MUST live in an Inngest function
// (which can run for hours) rather than the HTTP request path.
//
// Earlier versions of this route used a "void (async () => {})()"
// IIFE to fake background execution. That works on a long-lived host
// but on Vercel the function is killed when the response returns,
// so the IIFE was being aborted partway through the analyze call.
// The Inngest dispatch fixes this for real.

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { endSession, getSessionHead, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { TelemetrySchema } from "@/lib/schemas/analysis";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  telemetry: TelemetrySchema,
  durationSec: z.number().int().nonnegative(),
});

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const { id: sessionId } = await ctx.params;

  // Reuse the `sessions` bucket — every end-of-session call dispatches a
  // long Sonnet analyze job via Inngest. POST /api/sessions (create) is
  // already on this bucket; without a matching cap on the end routes,
  // a user could create one session and end it 1000x to flood the
  // analyze queue.
  const rl = await rateLimit("sessions", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }

  const sessionRow = await getSessionHead(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "session not found" }, { status: 404 });
  }
  if (sessionRow.endedAt) {
    return Response.json({ ok: true, alreadyEnded: true });
  }

  await endSession(userId, sessionId, parsed.data.telemetry, parsed.data.durationSec);
  await setAnalysisStatus(userId, sessionId, "running");

  // Hand off to Inngest. If the dispatch itself fails (missing event
  // key in dev, network blip), mark the session failed so the report
  // page shows "Retry" rather than spinning indefinitely.
  try {
    await inngest.send({
      name: "session/analyze-requested",
      data: { sessionId, userId, mode: sessionRow.mode },
    });
  } catch (e) {
    console.error(`[sessions/end] couldn't queue analysis for ${sessionId}:`, e);
    await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    // Still return 200 - the session WAS ended successfully. The
    // analyze step is a separate concern and the client can retry
    // it via /api/sessions/[id]/analyze.
  }

  return Response.json({ ok: true, status: "running" });
}
