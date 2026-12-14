// GET /api/ext/review/next
//
// Returns the next due saved item plus a pre-built review question,
// or 204 when nothing is due. Used by the extension's in-popover
// Review tab — the extension can't build questions client-side
// (WordNet ships a ~10 MB dictionary bundle that doesn't belong in a
// browser context), so this route does the SRS-queue + question-build
// server-side and hands the extension a ready-to-render blob.
//
// Query:
//   (none)
//
// Response:
//   200 { item, question, dueCount } — one question ready to render.
//     `dueCount` is the TOTAL due count so the extension's tab badge
//     stays in sync without a second request.
//   204 No Content — nothing is due. The extension hides the tab.

import { NextRequest } from "next/server";
import { listDueForReview, countDueForReview } from "@/lib/db/queries/savedItems";
import { buildQuestion } from "@/lib/srs/questions";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

export async function GET(req: NextRequest): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

  // Reuses the same bucket as lookup — the extension's rate budget
  // is one user-facing surface; separate buckets per endpoint would
  // let a misbehaving client grind through its allowance one request
  // at a time. The lookup bucket is generous enough to cover an
  // occasional review-tab poll without impacting lookups.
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

  try {
    // Pull up to 6 due items so we can pass the OTHERS pool to
    // buildQuestion for its user-saves fallback distractor path.
    // WordNet is now the primary distractor source, but giving the
    // builder some fallback pool keeps a sensible shape on slang /
    // proper-noun saves where WordNet comes up empty.
    const due = await listDueForReview(auth.userId, 6);
    if (due.length === 0) {
      // Still include the count=0 signal so the extension can update
      // its cached dueCount without a second request. A 204 body is
      // technically empty, so pack the signal into a header instead.
      return withCors(
        new Response(null, { status: 204, headers: { "x-fw-due-count": "0" } }),
        req,
      );
    }

    const [item, ...others] = due;
    const dueCount = await countDueForReview(auth.userId);
    const question = await buildQuestion(item!, { others });

    return withCors(
      Response.json({
        item: {
          id: item!.id,
          kind: item!.kind,
          surface: item!.surface,
          headword: item!.headword,
        },
        question,
        dueCount,
      }),
      req,
    );
  } catch (e) {
    console.error("[ext/review/next] failed:", e);
    return withCors(Response.json({ error: "review failed" }, { status: 500 }), req);
  }
}
