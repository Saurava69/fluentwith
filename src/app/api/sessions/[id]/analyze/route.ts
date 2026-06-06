// POST /api/sessions/[id]/analyze
// Re-runs the analyzer for an existing session. Used by the report page's
// Retry button after a failed analysis. Server looks up everything by
// sessionId — no payload required from the client.

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { getSession, setAnalysisStatus } from "@/lib/db/queries/sessions";
import { runAnalyzeFor } from "@/lib/analyze/runAnalyze";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { id: sessionId } = await ctx.params;

  const sessionRow = await getSession(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "not found" }, { status: 404 });
  }
  if (!sessionRow.endedAt) {
    return Response.json({ error: "session is still open" }, { status: 409 });
  }

  try {
    await setAnalysisStatus(userId, sessionId, "running");
    const result = await runAnalyzeFor(userId, sessionId);
    await setAnalysisStatus(userId, sessionId, result.status);
    if (result.status === "ready") {
      // Best-effort: a missing/invalid INNGEST_EVENT_KEY (common in local
      // dev) must NOT fail this request — the analysis already succeeded
      // and was persisted above.
      try {
        await inngest.send({
          name: "session/analyzed",
          data: { sessionId, userId, mode: sessionRow.mode },
        });
      } catch (e) {
        console.warn(`[analyze] inngest dispatch failed for ${sessionId}:`, e);
      }
    }
    return Response.json({ ok: true, status: result.status });
  } catch (e) {
    await setAnalysisStatus(userId, sessionId, "failed").catch(() => undefined);
    const detail = e instanceof Error ? e.message : String(e);
    return Response.json({ error: "analyze failed", detail }, { status: 502 });
  }
}
