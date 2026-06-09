// /api/coach/threads/[id]
//   PATCH  - rename. Body: { title }.
//   DELETE - soft-delete. Sets deletedAt; nightly cron purges.

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/requireApiAuth";
import {
  getCoachThread,
  renameCoachThread,
  softDeleteCoachThread,
} from "@/lib/db/queries/coach";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PatchBody = z.object({
  title: z.string().min(1).max(80),
});

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("coach", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }
  const { id } = await ctx.params;
  // Ownership check — return 404 (not 403) so we don't leak whether
  // the id exists at all.
  const existing = await getCoachThread(userId, id);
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
  await renameCoachThread(userId, id, parsed.data.title);
  return Response.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("coach", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }
  const { id } = await ctx.params;
  const existing = await getCoachThread(userId, id);
  if (!existing) {
    return Response.json({ error: "thread-not-found" }, { status: 404 });
  }
  await softDeleteCoachThread(userId, id);
  return Response.json({ ok: true });
}
