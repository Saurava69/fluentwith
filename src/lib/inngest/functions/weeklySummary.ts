// Inngest cron: weekly summary email.
// Runs every Sunday at 09:00 UTC. Sends one email per user who had at least
// one session in the prior 7 days.

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { mistakes, practiceSessions, users, profileSnapshots } from "@/lib/db/schema";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";
import { listQueuedExercises } from "@/lib/db/queries/exercises";
import { sendEmail } from "@/lib/email/client";
import { weeklySummaryEmail } from "@/lib/email/templates";

export const weeklySummary = inngest.createFunction(
  { id: "weekly-summary", retries: 1 },
  { cron: "0 9 * * 0" }, // Sunday 09:00 UTC
  async ({ step }) => {
    const since = new Date(Date.now() - 7 * 24 * 3600_000);

    const activeUsers = await step.run("list-users", async () => {
      const rows = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
        })
        .from(users)
        .innerJoin(
          practiceSessions,
          and(eq(practiceSessions.userId, users.id), gte(practiceSessions.startedAt, since)),
        )
        .groupBy(users.id, users.email, users.name);
      return rows;
    });

    let sent = 0;
    for (const user of activeUsers) {
      if (!user.email) continue;
      const tpl = await step.run(`compose-${user.id}`, async () => {
        const sessions = await db
          .select({
            durationSec: practiceSessions.durationSec,
            telemetry: practiceSessions.telemetry,
          })
          .from(practiceSessions)
          .where(and(eq(practiceSessions.userId, user.id), gte(practiceSessions.startedAt, since)));

        const sessionsThisWeek = sessions.length;
        const totalSpeakingMs = sessions.reduce(
          (s, x) => s + (x.telemetry?.userSpeakingMs ?? 0),
          0,
        );
        const totalSpeakingMinutes = Math.round(totalSpeakingMs / 60_000);

        // Top mistake category from last 30 days.
        const aggregates = await aggregateActiveByRule(user.id, 30);
        const topMistakeCategory = aggregates[0]?.category ?? null;

        // Biggest improvement: pull trends from the latest snapshot, find
        // any 'improving' category.
        const [snap] = await db
          .select({ trends: profileSnapshots.trends })
          .from(profileSnapshots)
          .where(eq(profileSnapshots.userId, user.id))
          .limit(1);
        let biggestImprovement: string | null = null;
        if (snap?.trends) {
          const improving = Object.entries(snap.trends).find(([, v]) => v === "improving");
          if (improving) biggestImprovement = `your ${improving[0]} is trending up`;
        }

        // Drills queued.
        const drills = await listQueuedExercises(user.id, 50);

        return weeklySummaryEmail({
          name: user.name ?? null,
          sessionsThisWeek,
          totalSpeakingMinutes,
          topMistakeCategory,
          biggestImprovement,
          drillsQueued: drills.length,
        });
      });

      const result = await step.run(`send-${user.id}`, async () => {
        return await sendEmail({
          to: user.email!,
          subject: tpl.subject,
          html: tpl.html,
          text: tpl.text,
        });
      });
      if (result.ok) sent++;
    }

    return { active: activeUsers.length, sent };
  },
);

void desc;
void mistakes;
void sql;
