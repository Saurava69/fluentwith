// User-row queries for account-lifecycle paths (deletion / restoration).
//
// We keep these separate from onboarding.ts so the imports don't tangle -
// the deletion gate runs in requireAuth.ts on every request, so its
// helpers stay tiny and dependency-free.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

/**
 * Returns the soft-delete sentinel timestamp (or null). Called on every
 * authenticated request via requireAuth's deletion gate, so it must be a
 * single indexed lookup. `users.id` is the primary key.
 */
export async function getDeletedAt(userId: string): Promise<Date | null> {
  const rows = await db
    .select({ deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0]?.deletedAt ?? null;
}

/** Clear the soft-delete sentinel. Idempotent - calling on a non-deleted
 *  user is a no-op. */
export async function restoreUser(userId: string): Promise<void> {
  await db.update(users).set({ deletedAt: null }).where(eq(users.id, userId));
}

/**
 * Hard-delete the user immediately. The schema cascade (every domain table
 * references users.id with onDelete: "cascade") wipes everything - sessions,
 * messages, mistakes, exercises, attempts, profile snapshots, recordings.
 * Used by the "permanently delete now" path on /account/restore so a user
 * who really meant it doesn't have to wait 30 days for the cron.
 */
export async function purgeUserNow(userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}
