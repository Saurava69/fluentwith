// GET /api/me/export
// Returns a JSON dump of all rows that reference the authenticated user.
// Lets users exercise their data-portability right (GDPR Art. 20).

import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { getRequestIp, rateLimit } from "@/lib/rateLimit";
import {
  analysisReports,
  exerciseAttempts,
  exercises,
  goals,
  messages,
  mistakes,
  practiceSessions,
  profileSnapshots,
  users,
} from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // Export is expensive - every session, message, mistake, exercise. Cap to
  // a handful per hour so a compromised account or curious user can't hammer
  // the DB.
  const rl = await rateLimit("export", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 3600_000) / 1000)) } },
    );
  }

  const [user, sessionsRows, mistakesRows, exercisesRows, attemptsRows, goalsRows, snapshotRow] =
    await Promise.all([
      db.select().from(users).where(eq(users.id, userId)).limit(1),
      db.select().from(practiceSessions).where(eq(practiceSessions.userId, userId)),
      db.select().from(mistakes).where(eq(mistakes.userId, userId)),
      db.select().from(exercises).where(eq(exercises.userId, userId)),
      db.select().from(exerciseAttempts).where(eq(exerciseAttempts.userId, userId)),
      db.select().from(goals).where(eq(goals.userId, userId)),
      db.select().from(profileSnapshots).where(eq(profileSnapshots.userId, userId)).limit(1),
    ]);

  // Pull messages + reports per session.
  const sessionIds = sessionsRows.map((s) => s.id);
  const messagesBySession: Record<string, unknown[]> = {};
  const reportBySession: Record<string, unknown> = {};
  for (const sid of sessionIds) {
    const [msgs, [report]] = await Promise.all([
      db.select().from(messages).where(eq(messages.sessionId, sid)),
      db.select().from(analysisReports).where(eq(analysisReports.sessionId, sid)).limit(1),
    ]);
    messagesBySession[sid] = msgs;
    if (report) reportBySession[sid] = report;
  }

  const dump = {
    exportedAt: new Date().toISOString(),
    schemaVersion: 1,
    user: user[0],
    practiceSessions: sessionsRows,
    messagesBySession,
    analysisReportBySession: reportBySession,
    mistakes: mistakesRows,
    exercises: exercisesRows,
    exerciseAttempts: attemptsRows,
    goals: goalsRows,
    profileSnapshot: snapshotRow,
  };

  return new Response(JSON.stringify(dump, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="english-practice-export-${userId}.json"`,
    },
  });
}
