// GET /api/me/sessions/[id]
// Returns one of the user's sessions including all messages and the report
// (if available). Powers the Report page.
//
// DELETE /api/me/sessions/[id]
// Removes the session (cascades to messages + report).

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { deleteSession, getSession } from "@/lib/db/queries/sessions";
import { listMessages } from "@/lib/db/queries/messages";
import { getReport } from "@/lib/db/queries/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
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
  const { id } = await ctx.params;

  const sessionRow = await getSession(userId, id);
  if (!sessionRow) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const [messages, report] = await Promise.all([
    listMessages(userId, id),
    getReport(userId, id),
  ]);

  return Response.json({
    session: sessionRow,
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
      startedAt: m.startedAt.getTime(),
      endedAt: m.endedAt.getTime(),
      position: m.position,
    })),
    report,
  });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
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
  const { id } = await ctx.params;
  await deleteSession(userId, id);
  return Response.json({ ok: true });
}
