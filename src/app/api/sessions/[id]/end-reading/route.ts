// POST /api/sessions/[id]/end-reading
//
// Body: { passageId, transcript, targetWpm, durationSec, telemetry }
//
// Behavior:
//   1. Verify session ownership + mode='reading'.
//   2. Mark the session ended (writes telemetry blob to practiceSessions).
//   3. Insert a STUB reading_attempts row with the transcript (no report
//      yet). This makes the attempt visible in /history immediately and
//      gives the Inngest function something to load.
//   4. If the transcript is too short (< MIN_SPOKEN_WORDS), short-circuit
//      with status='skipped' - no AI call needed.
//   5. Otherwise: setAnalysisStatus='running', fire reading/analyze-requested,
//      return. The analyzeReading Inngest function picks it up, runs the
//      Haiku call out-of-band, persists the report, and fans out
//      reading/analyzed to the mistake-extraction pipeline.
//
// Why no inline AI work: same architecture as /api/sessions/[id]/analyze
// - see analyzeReading.ts. The Haiku call is normally fast (3-8s), but
// keeping it out of the request path is consistent with the conversational
// path and gives headroom for slower future models (phoneme-level scoring).

import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { db } from "@/lib/db/client";
import { readingAttempts } from "@/lib/db/schema";
import { endSession, getSessionHead, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { TelemetrySchema } from "@/lib/schemas/analysis";
import { getPassage } from "@/lib/reading/passages";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  passageId: z.string().min(1),
  transcript: z.string().max(10_000),
  targetWpm: z.number().int().min(30).max(300),
  durationSec: z.number().int().nonnegative(),
  telemetry: TelemetrySchema,
});

const MIN_SPOKEN_WORDS = 10;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const { id: sessionId } = await ctx.params;

  // `sessions` bucket — analyzeReading dispatches an Inngest job that
  // calls Haiku + downstream extraction. Same backstop as /end.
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
  const { passageId, transcript, targetWpm, durationSec, telemetry } = parsed.data;

  const sessionRow = await getSessionHead(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "session not found" }, { status: 404 });
  }
  if (sessionRow.mode !== "reading") {
    return Response.json({ error: "session is not a reading session" }, { status: 409 });
  }

  const passage = getPassage(passageId);
  if (!passage) {
    return Response.json({ error: "passage not found" }, { status: 404 });
  }

  // Mark ended (writes telemetry to practice_sessions). The Inngest
  // analyzeReading function reads telemetry back from there.
  if (!sessionRow.endedAt) {
    await endSession(userId, sessionId, telemetry, durationSec);
  }

  // Always upsert a reading_attempts row with the transcript. Two reasons:
  //   (a) Visible in /history immediately, even before analyze finishes.
  //   (b) analyzeReading reads transcript back from this row instead of
  //       carrying it in the event payload (events should be small).
  // ON CONFLICT keeps idempotency: if the user double-submits or the
  // route is retried, we don't create duplicate rows.
  await db
    .insert(readingAttempts)
    .values({ sessionId, passageId, targetWpm, transcript, report: null })
    .onConflictDoUpdate({
      target: readingAttempts.sessionId,
      set: { passageId, targetWpm, transcript, createdAt: new Date() },
    });

  // Skip the analyze for trivially-short transcripts. No AI call, no event.
  const spokenWords = transcript.trim().split(/\s+/).filter(Boolean).length;
  if (spokenWords < MIN_SPOKEN_WORDS) {
    await setAnalysisStatus(userId, sessionId, "skipped");
    return Response.json({ ok: true, status: "skipped" });
  }

  // Set running BEFORE the dispatch so the report page sees a running
  // state immediately. analyzeReading.ts re-asserts this defensively.
  await setAnalysisStatus(userId, sessionId, "running");

  try {
    await inngest.send({
      name: "reading/analyze-requested",
      data: { sessionId, userId, passageId, targetWpm, durationSec },
    });
  } catch (e) {
    console.error(`[end-reading] couldn't queue analysis for ${sessionId}:`, e);
    await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    // Don't fail the request - the session WAS ended, the transcript
    // IS persisted. The user can retry analyze from the report page.
  }

  return Response.json({ ok: true, status: "running" });
}

void eq;
