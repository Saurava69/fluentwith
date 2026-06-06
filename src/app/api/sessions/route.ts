// POST /api/sessions
//   Body: { mode, difficulty }
//   Returns: { id }
//
// Creates a practice_sessions row owned by the authenticated user. The client
// uses the returned id for all subsequent /api/chat calls and at end-of-session.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { createSession } from "@/lib/db/queries/sessions";
import { DifficultySchema, ModeSchema } from "@/lib/schemas/analysis";
import { getRequestIp, rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  mode: ModeSchema,
  difficulty: DifficultySchema,
});

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const rl = await rateLimit("sessions", { userId: session.user.id, ip: getRequestIp(req) });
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

  const { id } = await createSession(session.user.id, parsed.data.mode, parsed.data.difficulty);
  return Response.json({ id });
}
