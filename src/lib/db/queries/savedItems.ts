// Typed query helpers for saved_items.
//
// Every export takes a userId so the route handler can never accidentally
// leak another user's saves. The (userId, kind, headword, clipId) unique
// index in the table makes addSavedItem idempotent - re-saving the same
// word from the same clip returns the existing row rather than creating
// a duplicate.

import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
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
  /** Optional. The column was reserved for v1.1 user-authored notes; the
   *  extension hijacks it for source-page metadata (JSON-encoded) until
   *  v1.1 introduces dedicated columns. The video-mode call sites omit
   *  this and the column stays NULL, preserving existing behavior. */
  note?: string | null;
}

/**
 * Upsert a saved item. If (userId, kind, headword, clipId) already exists
 * we return the existing row unchanged - the user shouldn't lose their
 * earlier capture context just because they tapped the word a second
 * time. To explicitly update a saved item, route through removeSavedItem
 * + addSavedItem.
 *
 * Atomic: a single `INSERT ... ON CONFLICT DO UPDATE SET id = id RETURNING *`
 * round-trip handles both the "new row" and "row already existed" cases.
 * The DO UPDATE is a no-op (id = id) but is required because Postgres'
 * RETURNING clause only emits a row when the statement actually performs
 * an INSERT or UPDATE — DO NOTHING returns nothing on conflict, which
 * forced the previous version to do a follow-up SELECT and exposed a
 * race window between the two statements.
 */
export async function addSavedItem(
  userId: string,
  input: AddSavedItemInput,
): Promise<SavedItemRow> {
  const [row] = await db
    .insert(savedItems)
    .values({ userId, ...input })
    .onConflictDoUpdate({
      target: [
        savedItems.userId,
        savedItems.kind,
        savedItems.headword,
        savedItems.clipId,
      ],
      // No-op update so the existing row is returned unchanged via
      // RETURNING. Setting id = id is the canonical Postgres trick
      // for "give me the row back without modifying it".
      set: { id: sql`${savedItems.id}` },
    })
    .returning();
  if (!row) {
    // Should be impossible — RETURNING always emits a row when the
    // statement performs an INSERT or UPDATE.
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
 *  video. The 500-row cap is a safety bound; a clip with more than 500
 *  saved cues from one user would be exceptional, and rendering a list
 *  bigger than that in the sidebar is unhelpful regardless. The
 *  `(userId, clipId)` lookup is bounded by data shape (saves per clip
 *  per user) but is not formally indexed today; the existing
 *  `saved_items_user_created_idx` narrows to one user before the
 *  clipId filter runs. */
export async function listSavedForClip(
  userId: string,
  clipId: string,
): Promise<SavedItemRow[]> {
  return await db
    .select()
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.clipId, clipId)))
    .orderBy(asc(savedItems.cueIndex), asc(savedItems.createdAt))
    .limit(500);
}

/** Headwords-only projection of saves under a given clipId. The coach's
 *  flashcard-save action uses this to short-circuit duplicates: it only
 *  needs the lowercase headword set, not the full row payload (cue
 *  text, definition snapshot, SRS state, etc.). Materially cheaper
 *  than `listSavedForClip` for the dedupe path. */
export async function listSavedHeadwordsForClip(
  userId: string,
  clipId: string,
): Promise<string[]> {
  const rows = await db
    .select({ headword: savedItems.headword })
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.clipId, clipId)))
    .limit(2000);
  return rows.map((r) => r.headword);
}

/**
 * Count how many times the user has saved the same (kind, headword)
 * across ALL pages / clips. Used by the extension's pre-save dedup
 * surface: the Meaning tab footer shows "Already saved N times" with
 * a link to review the item, instead of just a plain "Save" button.
 *
 * Returns 0 for no matches. Uses the existing composite PK index
 * (userId, kind, headword, clipId) for the lookup, so this is an O(log n)
 * count even on large decks.
 *
 * `headword` MUST be in the normalized form the save path writes —
 * lowercase for words, sha256-hex of normalized cue for sentences.
 * The extension's background SW computes the same form before calling,
 * so symmetry is preserved.
 */
export async function countSavesForHeadword(
  userId: string,
  kind: SavedItemKind,
  headword: string,
): Promise<number> {
  const rows = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(
      eq(savedItems.userId, userId),
      eq(savedItems.kind, kind),
      eq(savedItems.headword, headword),
    ))
    .limit(100); // 100 is already far past what the UI will ever show
  return rows.length;
}

/**
 * Delete EVERY saved_items row matching (userId, kind, headword) —
 * i.e., every instance of this word the user saved, across all the
 * pages / clips they saved it from. Used by the extension's "Remove"
 * footer button when the user decides they don't want this word in
 * their deck.
 *
 * Returns the number of rows deleted. 0 is fine; no-op if the word
 * was already absent (another tab beat us to the delete).
 */
export async function removeSavesForHeadword(
  userId: string,
  kind: SavedItemKind,
  headword: string,
): Promise<number> {
  const result = await db
    .delete(savedItems)
    .where(and(
      eq(savedItems.userId, userId),
      eq(savedItems.kind, kind),
      eq(savedItems.headword, headword),
    ))
    .returning({ id: savedItems.id });
  return result.length;
}

/**
 * Counts by source — "where did this save come from?" — for the
 * /app/saved page's tab badges. The classification mirrors the
 * client-side `rowSource()` helper in SavedListClient.tsx exactly:
 *
 *   web   = videoExternalId === "ext"             (extension save)
 *   wotd  = clipId LIKE "wotd:%"                   (word of the day)
 *   video = everything else                        (real video session)
 *
 * Pushed into SQL because the previous version computed counts in JS
 * over the (capped-at-100) loaded window — a user with many video
 * saves and a handful of older web saves would see "From the web: 0"
 * because the loaded window happened to contain only video rows. The
 * indexed `(userId, kind)` filter narrows scanning to one user before
 * the FILTER clauses run.
 */
export async function countSavedBySource(userId: string): Promise<{
  total: number;
  web: number;
  wotd: number;
  video: number;
}> {
  const [row] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      web: sql<number>`COUNT(*) FILTER (WHERE ${savedItems.videoExternalId} = 'ext')::int`,
      wotd: sql<number>`COUNT(*) FILTER (WHERE ${savedItems.clipId} LIKE 'wotd:%')::int`,
      video: sql<number>`COUNT(*) FILTER (WHERE ${savedItems.videoExternalId} <> 'ext' AND ${savedItems.clipId} NOT LIKE 'wotd:%')::int`,
    })
    .from(savedItems)
    .where(eq(savedItems.userId, userId));
  return {
    total: row?.total ?? 0,
    web: row?.web ?? 0,
    wotd: row?.wotd ?? 0,
    video: row?.video ?? 0,
  };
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

/**
 * Count saves a user has made since a given epoch ms. Used to enforce a
 * rolling-window write cap on the extension save endpoint - rate limiting
 * alone bounds requests-per-minute, but a leaked extension token grinding
 * at the per-minute ceiling could still create ~70k rows per week. This
 * gives the route handler a cheap "have they exceeded their weekly
 * allowance?" check before calling addSavedItem.
 */
export async function countRecentSaves(userId: string, sinceMs: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        gte(savedItems.createdAt, new Date(sinceMs)),
      ),
    );
  return row?.n ?? 0;
}

/**
 * Items currently due for SRS review, oldest-due first.
 *
 * "Due" means srs_due_at <= now(). Newly-saved rows are due immediately
 * (the column defaults to now() at insert time), so they show up
 * naturally in the user's first review session.
 *
 * Tiebreak by srs_repetitions asc - cards the user has reviewed less
 * float to the top of the daily session, so weak items get attention
 * before mature ones. Limit defaults to 5 (one daily session); pass a
 * larger value if you're rendering a "all due" page.
 */
export async function listDueForReview(
  userId: string,
  limit: number = 5,
): Promise<SavedItemRow[]> {
  return await db
    .select()
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        // Sentence-kind saves are skipped by the review queue entirely.
        // They're more bookmarks than vocab — the user already
        // understood the sentence enough to save it, and the previous
        // "paraphrase" quiz showed the saved text as both prompt AND
        // correct answer (since the LLM paraphrase pipeline was
        // removed). Word-kind SRS is the whole point.
        eq(savedItems.kind, "word"),
        lte(savedItems.srsDueAt, new Date()),
      ),
    )
    .orderBy(asc(savedItems.srsDueAt), asc(savedItems.srsRepetitions))
    .limit(limit);
}

/** Count of items currently due. Used by the "Review N due" pill on
 *  /app/saved without paying for a full row fetch. Skips sentence-kind
 *  (matches listDueForReview) so the badge and the queue stay in sync. */
export async function countDueForReview(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        eq(savedItems.kind, "word"),
        lte(savedItems.srsDueAt, new Date()),
      ),
    );
  return row?.n ?? 0;
}

/** Persist a new SRS state + bump correct/incorrect counters. Used by
 *  /api/saved-items/[id]/review. The function is intentionally narrow —
 *  the caller computed the new state via applyReview() and we just
 *  write it back. Carries the FSRS-7 memory-model fields (stability,
 *  difficulty, state) alongside the schedule-level fields. */
export async function applySavedItemReview(
  userId: string,
  id: string,
  patch: {
    stability: number;
    stabilityFast: number;
    difficulty: number;
    state: number;
    scheduledDays: number;
    repetitions: number;
    lapses: number;
    dueAt: Date;
    lastReviewedAt: Date;
    correct: boolean;
  },
): Promise<SavedItemRow | null> {
  const [row] = await db
    .update(savedItems)
    .set({
      srsStability: patch.stability,
      srsStabilityFast: patch.stabilityFast,
      srsDifficulty: patch.difficulty,
      srsState: patch.state,
      srsScheduledDays: patch.scheduledDays,
      srsRepetitions: patch.repetitions,
      srsLapses: patch.lapses,
      srsDueAt: patch.dueAt,
      srsLastReviewedAt: patch.lastReviewedAt,
      srsCorrectCount: patch.correct
        ? sql`${savedItems.srsCorrectCount} + 1`
        : savedItems.srsCorrectCount,
      srsIncorrectCount: patch.correct
        ? savedItems.srsIncorrectCount
        : sql`${savedItems.srsIncorrectCount} + 1`,
    })
    .where(and(eq(savedItems.userId, userId), eq(savedItems.id, id)))
    .returning();
  return row ?? null;
}

/** Persist the on-demand generated example for a row. No-op if the row
 *  already has one (idempotent). */
export async function setGeneratedExample(
  userId: string,
  id: string,
  example: string,
): Promise<void> {
  await db
    .update(savedItems)
    .set({ generatedExample: example })
    .where(
      and(
        eq(savedItems.userId, userId),
        eq(savedItems.id, id),
        // Only set if currently NULL - prevents a second concurrent
        // request from overwriting the first one's value.
        sql`${savedItems.generatedExample} IS NULL`,
      ),
    );
}
