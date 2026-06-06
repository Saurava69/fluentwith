// Onboarding helper queries.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

/** True once the user has set ANY onboarding answer. We don't require all
 *  three so they can skip any single step. */
export async function hasCompletedOnboarding(userId: string): Promise<boolean> {
  const rows = await db
    .select({
      goal: users.primaryGoal,
      lang: users.nativeLanguage,
      // defaultDifficulty has a default value ('intermediate') so it's not a
      // signal on its own. We only check the two opt-in fields.
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const u = rows[0];
  if (!u) return false;
  return Boolean(u.goal || u.lang);
}

/** Update the user's onboarding fields. */
export async function setOnboarding(
  userId: string,
  args: { primaryGoal?: string | null; nativeLanguage?: string | null; defaultDifficulty?: "beginner" | "intermediate" | "advanced" },
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (args.primaryGoal !== undefined) patch.primaryGoal = args.primaryGoal;
  if (args.nativeLanguage !== undefined) patch.nativeLanguage = args.nativeLanguage;
  if (args.defaultDifficulty) patch.defaultDifficulty = args.defaultDifficulty;
  if (Object.keys(patch).length === 0) return;
  await db.update(users).set(patch).where(eq(users.id, userId));
}
