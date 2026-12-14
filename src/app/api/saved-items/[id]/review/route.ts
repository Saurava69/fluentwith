// POST /api/saved-items/[id]/review
//
// Body: { rating: "again" | "hard" | "good" | "easy" }
//
// Looks up the user's saved item, applies the FSRS-7 algorithm to
// compute the new SRS state, and writes it back along with
// correct/incorrect counter bumps. Returns the updated row + the next
// due item (so the drill UI can stream into the next question without a
// second round trip).
//
// Auth: cookie-gated via requireApiAuth (consistent with the existing
// /api/saved-items routes; the extension never calls this endpoint -
// review happens inside the app, where session cookies work).

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { getSavedItem, applySavedItemReview, listDueForReview } from "@/lib/db/queries/savedItems";
import { applyReview, srsStateFromRow, type SrsRating } from "@/lib/srs/fsrs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  rating: z.enum(["again", "hard", "good", "easy"]),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await params;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }
  const rating: SrsRating = parsed.data.rating;

  const item = await getSavedItem(auth.userId, id);
  if (!item) return Response.json({ error: "not found" }, { status: 404 });

  const prev = srsStateFromRow(item);
  const { state: next, wasLapse } = await applyReview(prev, rating);
  const correct = !wasLapse;

  const updated = await applySavedItemReview(auth.userId, id, {
    stability: next.stability,
    stabilityFast: next.stabilityFast,
    difficulty: next.difficulty,
    state: next.state,
    scheduledDays: next.scheduledDays,
    repetitions: next.repetitions,
    lapses: next.lapses,
    dueAt: next.dueAt,
    lastReviewedAt: next.lastReviewedAt!,
    correct,
  });
  if (!updated) {
    // Race: row was deleted between getSavedItem and the UPDATE.
    return Response.json({ error: "not found" }, { status: 404 });
  }

  // Hand the client the next-due item so it can render the next
  // question without a follow-up GET. Skip the just-reviewed one — it
  // won't be due again for at least one scheduled interval, but be
  // defensive.
  const upcoming = await listDueForReview(auth.userId, 6);
  const nextItem = upcoming.find((i) => i.id !== id) ?? null;

  return Response.json({
    ok: true,
    item: updated,
    next: nextItem,
  });
}
