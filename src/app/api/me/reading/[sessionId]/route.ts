// GET /api/me/reading/[sessionId] - fetch a reading attempt + its report.
// Powers the reading report page. Auth-gated, scoped to the user.

import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { db } from "@/lib/db/client";
import { practiceSessions, readingAttempts } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ sessionId: string }> }): Promise<Response> {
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
  const { sessionId } = await ctx.params;

  const [row] = await db
    .select({
      session: practiceSessions,
      attempt: readingAttempts,
    })
    .from(readingAttempts)
    .innerJoin(practiceSessions, eq(practiceSessions.id, readingAttempts.sessionId))
    .where(and(eq(readingAttempts.sessionId, sessionId), eq(practiceSessions.userId, userId)))
    .limit(1);

  if (!row) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  return Response.json({
    session: row.session,
    attempt: row.attempt,
  });
}
