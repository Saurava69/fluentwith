// Typed query helpers for saved_items.
//
// Every export takes a userId so the route handler can never accidentally
// leak another user's saves. The (userId, kind, headword, clipId) unique
// index in the table makes addSavedItem idempotent - re-saving the same
// word from the same clip returns the existing row rather than creating
// a duplicate.

import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { savedItems } from "@/lib/db/schema";
import type { DefinitionSnapshot, SavedItemRow } from "@/lib/db/schema/video";

export type SavedItemKind = "word" | "sentence";

export interface AddSavedItemInput {
  kind: SavedItemKind;
  headword: string;
  surface: string;
  clipId: string;
  videoExternalId: string;
  cueIndex: number;
  cueText: string;
  cueStartMs: number;
  cueEndMs: number;
  definitionSnapshot: DefinitionSnapshot;
}

/**
 * Upsert a saved item. If (userId, kind, headword, clipId) already exists
 * we return the existing row unchanged - the user shouldn't lose their
 * earlier capture context just because they tapped the word a second
 * time. To explicitly update a saved item, route through removeSavedItem
 * + addSavedItem.
 */
export async function addSavedItem(
  userId: string,
  input: AddSavedItemInput,
): Promise<SavedItemRow> {
  // Idempotent insert: ON CONFLICT DO NOTHING. We then SELECT to get the
  // canonical row whether it was just inserted or already existed.
  await db
    .insert(savedItems)
    .values({ userId, ...input })
    .onConflictDoNothing();
  const [row] = await db
    .select()
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        eq(savedItems.kind, input.kind),
        eq(savedItems.headword, input.headword),
        eq(savedItems.clipId, input.clipId),
      ),
    )
    .limit(1);
  if (!row) {
    // Should be impossible - the insert+select happen in the same connection.
    throw new Error("addSavedItem: row missing after upsert");
  }
  return row;
}

/** Remove by id - userId scoping prevents cross-user deletes. */
export async function removeSavedItem(userId: string, id: string): Promise<void> {
  await db
    .delete(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.id, id)));
}

/** Lookup by id within the user's own items. Returns null if missing or
 *  if the row belongs to someone else. */
export async function getSavedItem(userId: string, id: string): Promise<SavedItemRow | null> {
  const [row] = await db
    .select()
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.id, id)))
    .limit(1);
  return row ?? null;
}

export interface ListSavedItemsOpts {
  kind?: SavedItemKind;
  clipId?: string;
  /** Substring match against `surface` and `cueText`. Case-insensitive. */
  search?: string;
  limit?: number;
  offset?: number;
}

/** Newest-first list of a user's saves, with optional filters. */
export async function listSavedItems(
  userId: string,
  opts: ListSavedItemsOpts = {},
): Promise<SavedItemRow[]> {
  const { kind, clipId, search, limit = 50, offset = 0 } = opts;
  const filters = [eq(savedItems.userId, userId)];
  if (kind) filters.push(eq(savedItems.kind, kind));
  if (clipId) filters.push(eq(savedItems.clipId, clipId));
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    const surfaceMatch = ilike(savedItems.surface, q);
    const cueMatch = ilike(savedItems.cueText, q);
    const orExpr = or(surfaceMatch, cueMatch);
    if (orExpr) filters.push(orExpr);
  }
  return await db
    .select()
    .from(savedItems)
    .where(and(...filters))
    .orderBy(desc(savedItems.createdAt))
    .limit(limit)
    .offset(offset);
}

/** Items saved from a single clip - used for the in-session sidebar/sheet.
 *  Sorted by cueIndex so they appear in the order they show up in the
 *  video. */
export async function listSavedForClip(
  userId: string,
  clipId: string,
): Promise<SavedItemRow[]> {
  return await db
    .select()
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.clipId, clipId)))
    .orderBy(asc(savedItems.cueIndex), asc(savedItems.createdAt));
}

/** Counts by kind for the saved-list page header. */
export async function countSavedByKind(userId: string): Promise<{ word: number; sentence: number; total: number }> {
  const rows = await db
    .select({ kind: savedItems.kind, n: sql<number>`count(*)::int` })
    .from(savedItems)
    .where(eq(savedItems.userId, userId))
    .groupBy(savedItems.kind);
  let word = 0;
  let sentence = 0;
  for (const r of rows) {
    if (r.kind === "word") word = r.n;
    else if (r.kind === "sentence") sentence = r.n;
  }
  return { word, sentence, total: word + sentence };
}
