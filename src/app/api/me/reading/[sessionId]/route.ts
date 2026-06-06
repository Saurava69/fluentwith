// GET /api/me/reading/[sessionId] — fetch a reading attempt + its report.
// Powers the reading report page. Auth-gated, scoped to the user.

import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { practiceSessions, readingAttempts } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { sessionId } = await ctx.params;

  const [row] = await db
    .select({
      session: practiceSessions,
      attempt: readingAttempts,
    })
    .from(readingAttempts)
    .innerJoin(practiceSessions, eq(practiceSessions.id, readingAttempts.sessionId))
    .where(and(eq(readingAttempts.sessionId, sessionId), eq(practiceSessions.userId, session.user.id)))
    .limit(1);

  if (!row) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  return Response.json({
    session: row.session,
    attempt: row.attempt,
  });
}
