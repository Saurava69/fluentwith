// POST /api/sessions/[id]/end-reading
//
// Body: { passageId, transcript, targetWpm, durationSec, telemetry }
// Behavior:
//   1. Verifies the session belongs to this user and is mode='reading'.
//   2. Marks the session ended (reuses endSession).
//   3. Runs the reading analyzer (deterministic + 1 LLM call for hints).
//   4. Persists the result to reading_attempts.
//   5. Sets analysisStatus on the parent session row.
//
// Skipped if the user transcript is too short (under 10 spoken words).

import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { practiceSessions, readingAttempts } from "@/lib/db/schema";
import { endSession, getSession, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { TelemetrySchema } from "@/lib/schemas/analysis";
import { runReadingAnalyze } from "@/lib/reading/runReadingAnalyze";
import { getPassage } from "@/lib/reading/passages";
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
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { id: sessionId } = await ctx.params;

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

  const sessionRow = await getSession(userId, sessionId);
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

  // Mark ended (parent session row).
  if (!sessionRow.endedAt) {
    await endSession(userId, sessionId, telemetry, durationSec);
  }

  const spokenWords = transcript.trim().split(/\s+/).filter(Boolean).length;
  if (spokenWords < MIN_SPOKEN_WORDS) {
    await setAnalysisStatus(userId, sessionId, "skipped");
    // Still persist the attempt row (no report) so it shows in history.
    await db.insert(readingAttempts).values({
      sessionId,
      passageId,
      targetWpm,
      transcript,
      report: null,
    });
    return Response.json({ ok: true, status: "skipped" });
  }

  try {
    await setAnalysisStatus(userId, sessionId, "running");
    const report = await runReadingAnalyze({
      targetText: passage.text,
      transcript,
      targetWpm,
      durationSec,
      telemetry: {
        pitchStdDev: telemetry.pitchStdDev,
        rmsStdDev: telemetry.rmsStdDev,
        intraTurnPauseCount: telemetry.intraTurnPauseCount,
        fillers: telemetry.fillers,
      },
      userId,
    });

    await db
      .insert(readingAttempts)
      .values({ sessionId, passageId, targetWpm, transcript, report })
      .onConflictDoUpdate({
        target: readingAttempts.sessionId,
        set: { passageId, targetWpm, transcript, report, createdAt: new Date() },
      });
    await setAnalysisStatus(userId, sessionId, "ready");

    // Hand off to the personalization pipeline. The Inngest function
    // extractReadingMistakes turns substituted-word patterns into Mistake
    // rows, then fans into the same recurring-pattern detector + exercise
    // generator the conversational pipeline uses.
    //
    // Best-effort: a missing/invalid INNGEST_EVENT_KEY (common in local dev
    // without `inngest-cli` running) must NOT fail the user's session — the
    // report is already persisted above. Log and move on.
    try {
      await inngest.send({
        name: "reading/analyzed",
        data: { sessionId, userId },
      });
    } catch (e) {
      console.warn(`[end-reading] inngest dispatch failed for ${sessionId}:`, e);
    }

    return Response.json({ ok: true, status: "ready" });
  } catch (e) {
    console.error(`[end-reading] analyze failed for ${sessionId}:`, e);
    await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    const detail = e instanceof Error ? e.message : String(e);
    return Response.json({ error: "analyze failed", detail }, { status: 502 });
  }
}

void eq;
void practiceSessions;
