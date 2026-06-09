// POST /api/exercises/[id]/dismiss - user dismisses a queued exercise.

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { dismissExercise } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const { id } = await ctx.params;
  await dismissExercise(userId, id);
  return Response.json({ ok: true });
}
