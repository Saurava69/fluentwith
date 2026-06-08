// Per-user durable coach memory.
//
// Distinct from per-thread memoryNote (rolling summary of one
// conversation) and the per-turn signals (lean stats refreshed every
// turn). These facts are extracted by src/lib/coach/factExtractor.ts
// and re-shown to the coach on EVERY turn of EVERY thread, so a fresh
// "+ New chat" still has the user's exam date / native language /
// recurring struggles.
//
// Storage shape: one row per user. The facts column is a jsonb array
// capped at 50 entries; the extractor reads → merges → writes back.
// We use an UPSERT on insert so the first-ever extract for a user
// creates the row; subsequent extracts UPDATE.

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { coachUserMemory } from "@/lib/db/schema";
import type { CoachMemoryFact } from "@/lib/db/schema/coachMemory";

/** Hard cap on facts we'll ever persist for one user. The extractor
 *  drops oldest-by-addedAt when full. Mirrors the pre-migration
 *  setCoachMemoryFacts cap. */
const MAX_FACTS = 50;

export type { CoachMemoryFact };

/**
 * Read the user's durable facts. Returns [] for a user that's never
 * had extraction run — callers can pass that through to the prompt
 * builder, which renders no DURABLE FACTS section when empty.
 */
export async function getUserCoachFacts(userId: string): Promise<CoachMemoryFact[]> {
  const [row] = await db
    .select({ facts: coachUserMemory.facts })
    .from(coachUserMemory)
    .where(eq(coachUserMemory.userId, userId))
    .limit(1);
  return row?.facts ?? [];
}

/**
 * Replace the user's full facts array. Caller is responsible for
 * dedupe + merge (see src/lib/coach/factExtractor.ts). We enforce
 * the 50-fact cap as a defense-in-depth — if more come in, drop
 * oldest-first by addedAt.
 *
 * UPSERT pattern: writes the row if it doesn't exist, updates if it
 * does. Touches updatedAt either way so we have a freshness signal.
 */
export async function setUserCoachFacts(
  userId: string,
  facts: CoachMemoryFact[],
): Promise<void> {
  const capped = facts.length > MAX_FACTS
    ? [...facts].sort((a, b) => a.addedAt.localeCompare(b.addedAt)).slice(-MAX_FACTS)
    : facts;
  await db
    .insert(coachUserMemory)
    .values({ userId, facts: capped, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: coachUserMemory.userId,
      set: { facts: capped, updatedAt: sql`now()` },
    });
}
