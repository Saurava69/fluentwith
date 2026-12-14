// /app/saved/review - SRS drill UI.
//
// URL params:
//   ?ids=<csv>     Practice these specific items (per-row "Practice" button).
//   ?mode=daily    Auto-pick the top 5 due items.
//   (default)      Same as ?mode=daily.
//
// Server component fetches the initial item set + a pool of "other"
// items used for distractors, pre-builds each question (WordNet
// distractors run server-side; they can't ship to the client because
// wordpos pulls a ~10MB dictionary bundle), then hands off to the
// client island with the question list already resolved.

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/requireAuth";
import { db } from "@/lib/db/client";
import { savedItems } from "@/lib/db/schema";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { listDueForReview } from "@/lib/db/queries/savedItems";
import type { SavedItemRow } from "@/lib/db/schema/video";
import { buildQuestion, type ReviewQuestion } from "@/lib/srs/questions";
import { ReviewClient } from "./ReviewClient";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ ids?: string; mode?: string }>;
}

export default async function ReviewPage({ searchParams }: Props) {
  const { userId } = await requireAuth("/app/saved/review");
  const sp = await searchParams;

  let queue: SavedItemRow[] = [];
  if (sp.ids) {
    const ids = sp.ids
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 50); // cap to keep the URL bounded
    if (ids.length === 0) redirect("/app/saved");
    queue = await db
      .select()
      .from(savedItems)
      .where(and(eq(savedItems.userId, userId), inArray(savedItems.id, ids)));
  } else {
    // Default + ?mode=daily: top 5 due. If nothing is due, fall back to
    // the user's 5 most recent saves so the page never lands on an
    // empty drill (a user opening Review at midnight with no due items
    // can still practice their most recent additions).
    queue = await listDueForReview(userId, 5);
    if (queue.length === 0) {
      queue = await db
        .select()
        .from(savedItems)
        .where(eq(savedItems.userId, userId))
        .orderBy(sql`${savedItems.createdAt} desc`)
        .limit(5);
    }
  }

  if (queue.length === 0) {
    // No saves at all - redirect to the saved page which has its own
    // empty-state CTA (find a video / install the extension).
    redirect("/app/saved");
  }

  // Distractor pool: a sampling of OTHER saves. Kept as a fallback for
  // slang / proper-noun saves that WordNet can't give good siblings
  // for; capped so a user with 1000 saves doesn't ship a giant payload.
  const queueIds = queue.map((q) => q.id);
  const distractors = await db
    .select()
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        queueIds.length > 0 ? sql`${savedItems.id} not in ${queueIds}` : ne(savedItems.id, ""),
      ),
    )
    .limit(50);

  // Pre-build questions server-side. buildQuestion is async because it
  // reaches into WordNet; running it here keeps that dependency off
  // the client bundle. Build in parallel — WordNet lookups don't touch
  // DB or share mutable state. Latency budget: ~50-200ms per question
  // (dominated by the first wordpos index-load in this process; later
  // requests resolve nearly instantly thanks to the module-scoped
  // promise cache in src/lib/vocab/wordnet.ts).
  const questions: ReviewQuestion[] = await Promise.all(
    queue.map((item) => buildQuestion(item, { others: distractors })),
  );

  // Strip Date objects for client serialization.
  const toClient = (r: SavedItemRow) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    srsDueAt: r.srsDueAt.toISOString(),
    srsLastReviewedAt: r.srsLastReviewedAt ? r.srsLastReviewedAt.toISOString() : null,
  });

  return (
    <ReviewClient
      initialQueue={queue.map(toClient)}
      questions={questions}
    />
  );
}
