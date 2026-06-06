// POST /api/me/onboarding
// Body: { primaryGoal?, nativeLanguage?, defaultDifficulty? }
// Updates the user's onboarding fields. The /app layout treats any non-null
// goal/language as completed onboarding.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { setOnboarding } from "@/lib/db/queries/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  primaryGoal: z.string().max(280).optional().nullable(),
  nativeLanguage: z.string().max(40).optional().nullable(),
  defaultDifficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
});

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "unauthorized" }, { status: 401 });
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
  await setOnboarding(session.user.id, parsed.data);
  return Response.json({ ok: true });
}
