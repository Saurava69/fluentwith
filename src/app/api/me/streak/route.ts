// GET /api/me/streak - consecutive-day count of practice activity.
// "Activity" = at least one practice_session started OR one exercise_attempts.
// Resets when there's a gap day. Returns { current, longest }.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { db } from "@/lib/db/client";
import { exerciseAttempts, practiceSessions } from "@/lib/db/schema";
import { and, eq, gte, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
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

  // Pull the last 60 days of activity dates (truncated to date).
  const since = new Date(Date.now() - 60 * 24 * 3600_000);

  const [sessionsByDay, attemptsByDay] = await Promise.all([
    db
      .select({ d: sql<string>`to_char(${practiceSessions.startedAt}::date, 'YYYY-MM-DD')` })
      .from(practiceSessions)
      .where(and(eq(practiceSessions.userId, userId), gte(practiceSessions.startedAt, since)))
      .groupBy(sql`${practiceSessions.startedAt}::date`),
    db
      .select({ d: sql<string>`to_char(${exerciseAttempts.attemptedAt}::date, 'YYYY-MM-DD')` })
      .from(exerciseAttempts)
      .where(and(eq(exerciseAttempts.userId, userId), gte(exerciseAttempts.attemptedAt, since)))
      .groupBy(sql`${exerciseAttempts.attemptedAt}::date`),
  ]);

  const days = new Set([...sessionsByDay.map((r) => r.d), ...attemptsByDay.map((r) => r.d)]);

  // Walk back from today.
  function toDateStr(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
  const today = new Date();
  let current = 0;
  let cursor = new Date(today);
  while (days.has(toDateStr(cursor))) {
    current++;
    cursor = new Date(cursor.getTime() - 24 * 3600_000);
  }

  // Longest in the window.
  const sortedDays = Array.from(days).sort();
  let longest = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const d of sortedDays) {
    const cur = new Date(d);
    if (prev && cur.getTime() - prev.getTime() === 24 * 3600_000) {
      run++;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = cur;
  }

  return Response.json({ current, longest });
}
