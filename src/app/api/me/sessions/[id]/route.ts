// GET /api/me/sessions/[id]
// Returns one of the user's sessions including all messages and the report
// (if available). Powers the Report page.
//
// DELETE /api/me/sessions/[id]
// Removes the session (cascades to messages + report).

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { deleteSession, getSession } from "@/lib/db/queries/sessions";
import { listMessages } from "@/lib/db/queries/messages";
import { getReport } from "@/lib/db/queries/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;

  const sessionRow = await getSession(session.user.id, id);
  if (!sessionRow) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  const [messages, report] = await Promise.all([
    listMessages(session.user.id, id),
    getReport(session.user.id, id),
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
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  await deleteSession(session.user.id, id);
  return Response.json({ ok: true });
}
