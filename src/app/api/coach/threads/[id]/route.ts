// /api/coach/threads/[id]
//   PATCH  - rename. Body: { title }.
//   DELETE - soft-delete. Sets deletedAt; nightly cron purges.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  getCoachThread,
  renameCoachThread,
  softDeleteCoachThread,
} from "@/lib/db/queries/coach";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PatchBody = z.object({
  title: z.string().min(1).max(80),
});

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  // Ownership check — return 404 (not 403) so we don't leak whether
  // the id exists at all.
  const existing = await getCoachThread(session.user.id, id);
  if (!existing) {
    return Response.json({ error: "thread-not-found" }, { status: 404 });
  }
  let body: unknown;
  try { body = await req.json(); } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = PatchBody.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }
  await renameCoachThread(session.user.id, id, parsed.data.title);
  return Response.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const existing = await getCoachThread(session.user.id, id);
  if (!existing) {
    return Response.json({ error: "thread-not-found" }, { status: 404 });
  }
  await softDeleteCoachThread(session.user.id, id);
  return Response.json({ ok: true });
}
