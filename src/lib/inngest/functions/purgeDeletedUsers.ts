// Inngest cron: hard-delete users that have been soft-deleted for ≥30 days.
//
// Runs daily at 03:00 UTC. The cascade in our schema (every domain table
// references users.id with onDelete: "cascade") makes a single DELETE
// sufficient to wipe everything.

import { and, isNotNull, lt } from "drizzle-orm";
import { inngest } from "../client";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

export const purgeDeletedUsers = inngest.createFunction(
  { id: "purge-deleted-users", retries: 1 },
  { cron: "0 3 * * *" },
  async ({ step }) => {
    const cutoff = new Date(Date.now() - 30 * 24 * 3600_000);
    const purged = await step.run("delete", async () => {
      const result = await db
        .delete(users)
        .where(and(isNotNull(users.deletedAt), lt(users.deletedAt, cutoff)))
        .returning({ id: users.id });
      return result.map((r) => r.id);
    });
    return { purged: purged.length };
  },
);
