// POST /api/sessions/[id]/end
//   Body: { telemetry, durationSec }
//   Behavior:
//     1. Marks the session ended.
//     2. Synchronously calls the analyze pipeline so the report is ready by
//        the time the client lands on /report/[id]. (Phase 3 will move this
//        to an Inngest job to free the request.)
//
// The analyze call may take 15–40 s on long sessions. We don't `await` it;
// instead we kick it off and return immediately. The client polls
// /api/me/sessions/:id which surfaces analysisStatus.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { endSession, getSession, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { TelemetrySchema } from "@/lib/schemas/analysis";
import { runAnalyzeFor } from "@/lib/analyze/runAnalyze";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  telemetry: TelemetrySchema,
  durationSec: z.number().int().nonnegative(),
});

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

  const sessionRow = await getSession(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "session not found" }, { status: 404 });
  }
  if (sessionRow.endedAt) {
    return Response.json({ ok: true, alreadyEnded: true });
  }

  await endSession(userId, sessionId, parsed.data.telemetry, parsed.data.durationSec);

  // Fire-and-forget the analyze pipeline. On Vercel this works because the
  // Inngest event below is durable; on long-lived hosts the in-process
  // analyze still runs synchronously.
  void (async () => {
    try {
      await setAnalysisStatus(userId, sessionId, "running");
      const result = await runAnalyzeFor(userId, sessionId);
      await setAnalysisStatus(userId, sessionId, result.status);
      if (result.status === "ready") {
        // Hand off to Inngest only when there's a real report to mine.
        await inngest.send({
          name: "session/analyzed",
          data: { sessionId, userId, mode: sessionRow.mode },
        });
      }
    } catch (e) {
      console.error(`[sessions/end] analyze failed for ${sessionId}:`, e);
      await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    }
  })();

  return Response.json({ ok: true });
}
