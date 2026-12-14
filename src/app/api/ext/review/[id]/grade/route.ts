// POST /api/ext/review/[id]/grade
//
// Extension-side counterpart to /api/saved-items/[id]/review. Applies
// one FSRS grade to a saved item and returns the NEXT due question
// so the extension can keep looping without a follow-up GET.
//
// Body: { rating: "again" | "hard" | "good" | "easy" }
//
// Auth: bearer-token (extension), not session-cookie (webapp). The
// webapp route only accepts session auth because the extension never
// hits it — review inside the browser extension needs its own route
// with the right auth model.
//
// Response:
//   200 { ok: true, next: { item, question } | null, dueCount }
//     `next` is null when there are no more due items; the extension
//     closes the Review tab in that case. `dueCount` is the AFTER
//     count so the badge updates in the same round-trip.
//   404 — item not found (race with delete)
//   429 — rate-limited

import { NextRequest } from "next/server";
import { z } from "zod";
import {
  getSavedItem,
  applySavedItemReview,
  listDueForReview,
  countDueForReview,
} from "@/lib/db/queries/savedItems";
import { applyReview, srsStateFromRow, type SrsRating } from "@/lib/srs/fsrs";
import { buildQuestion } from "@/lib/srs/questions";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

const Body = z.object({
  rating: z.enum(["again", "hard", "good", "easy"]),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

  const limit = await rateLimit("vocab_ext", { userId: auth.userId, ip: getRequestIp(req) });
  if (!limit.allowed) {
    return withCors(
      Response.json(
        { error: "rate-limited", retryAfterMs: limit.retryAfterMs },
        { status: 429 },
      ),
      req,
    );
  }

  const { id } = await params;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return withCors(Response.json({ error: "Invalid JSON" }, { status: 400 }), req);
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return withCors(
      Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 }),
      req,
    );
  }
  const rating: SrsRating = parsed.data.rating;

  const item = await getSavedItem(auth.userId, id);
  if (!item) {
    return withCors(Response.json({ error: "not found" }, { status: 404 }), req);
  }

  try {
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
      return withCors(Response.json({ error: "not found" }, { status: 404 }), req);
    }

    // Fetch the next due item + build its question, skipping the one
    // we just graded (it won't be due again for at least the first
    // scheduled interval, but be defensive against clock skew).
    const upcoming = await listDueForReview(auth.userId, 6);
    const nextItems = upcoming.filter((i) => i.id !== id);
    const nextItem = nextItems[0] ?? null;
    const dueCount = await countDueForReview(auth.userId);

    if (!nextItem) {
      return withCors(
        Response.json({ ok: true, next: null, dueCount }),
        req,
      );
    }

    const nextQuestion = await buildQuestion(nextItem, { others: nextItems.slice(1) });

    return withCors(
      Response.json({
        ok: true,
        next: {
          item: {
            id: nextItem.id,
            kind: nextItem.kind,
            surface: nextItem.surface,
            headword: nextItem.headword,
          },
          question: nextQuestion,
        },
        dueCount,
      }),
      req,
    );
  } catch (e) {
    console.error("[ext/review/grade] failed:", e);
    return withCors(Response.json({ error: "grade failed" }, { status: 500 }), req);
  }
}
