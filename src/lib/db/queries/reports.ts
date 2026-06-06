// Typed query helpers for analysis_reports.

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { analysisReports, practiceSessions } from "@/lib/db/schema";
import type { AnalysisReport } from "@/lib/schemas/analysis";

/** Upsert: 1-to-1 with sessions, so we replace any prior report.
 *  Caller MUST verify session ownership before invoking — `persistReport`
 *  is a write path used by the analyze pipeline which has already verified
 *  ownership upstream. */
export async function persistReport(sessionId: string, report: AnalysisReport): Promise<void> {
  await db
    .insert(analysisReports)
    .values({ sessionId, report })
    .onConflictDoUpdate({
      target: analysisReports.sessionId,
      set: { report, createdAt: new Date() },
    });
}

/** Returns the report only if the session belongs to `userId` — defense in
 *  depth so a forgotten upstream check can't IDOR a foreign user's report. */
export async function getReport(userId: string, sessionId: string): Promise<AnalysisReport | null> {
  const ownedSessionIds = db
    .select({ id: practiceSessions.id })
    .from(practiceSessions)
    .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)));

  const rows = await db
    .select({ report: analysisReports.report })
    .from(analysisReports)
    .where(and(eq(analysisReports.sessionId, sessionId), inArray(analysisReports.sessionId, ownedSessionIds)))
    .limit(1);
  return rows[0]?.report ?? null;
}
