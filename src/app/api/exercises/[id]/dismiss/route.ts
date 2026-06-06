// POST /api/exercises/[id]/dismiss — user dismisses a queued exercise.

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { dismissExercise } from "@/lib/db/queries/exercises";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  await dismissExercise(session.user.id, id);
  return Response.json({ ok: true });
}
