// Typed query helpers for profile_snapshots.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { profileSnapshots, type TopMistake } from "@/lib/db/schema/personalization";

export type ProfileSnapshotRow = typeof profileSnapshots.$inferSelect;

export async function getProfileSnapshot(userId: string): Promise<ProfileSnapshotRow | null> {
  const rows = await db
    .select()
    .from(profileSnapshots)
    .where(eq(profileSnapshots.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertProfileSnapshot(args: {
  userId: string;
  estimatedLevel: string | null;
  topMistakes: TopMistake[];
  trends: Record<string, "improving" | "stable" | "regressing">;
  brief: string;
}): Promise<void> {
  await db
    .insert(profileSnapshots)
    .values({
      userId: args.userId,
      estimatedLevel: args.estimatedLevel,
      topMistakes: args.topMistakes,
      trends: args.trends,
      brief: args.brief,
      computedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: profileSnapshots.userId,
      set: {
        estimatedLevel: args.estimatedLevel,
        topMistakes: args.topMistakes,
        trends: args.trends,
        brief: args.brief,
        computedAt: new Date(),
      },
    });
}
