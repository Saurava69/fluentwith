// GET /api/ext/saved-items/count
//
// Lightweight dedup check for the extension's Meaning tab footer.
// Returns the number of times the user has saved a given (kind, headword)
// across all pages / clips.
//
// The extension calls this when it loads the Meaning tab, before the
// user clicks Save. When the count is > 0 the footer swaps from
// "Save word" to "Already saved · N times" + a link to the review page
// on the webapp. Avoids users saving the same word three times from
// three different articles without realizing.
//
// Not merged into /api/ext/saved-items POST because:
//   - A GET is semantically right (idempotent read).
//   - The save POST already deduplicates server-side via the unique
//     index; this endpoint tells the EXTENSION so it can render a
//     different UI path BEFORE the user clicks.
//   - A separate route keeps the auth/rate-limit surface narrow and
//     lets the extension cache the result (we don't want to re-run
//     the count on every popover open — just once per headword).

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { countSavesForHeadword } from "@/lib/db/queries/savedItems";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

const Query = z.object({
  // Must match the normalization applied at save time:
  //   - word: lowercase (max 80 chars matches saved_items.headword cap)
  //   - sentence: lowercase hex of sha256(normalizedSentence), 64 chars
  // The extension's background SW computes this same form before calling.
  kind: z.enum(["word", "sentence"]),
  headword: z.string().trim().min(1).max(100),
});

export async function GET(req: NextRequest): Promise<Response> {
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

  const url = new URL(req.url);
  const parsed = Query.safeParse({
    kind: url.searchParams.get("kind"),
    headword: url.searchParams.get("headword"),
  });
  if (!parsed.success) {
    return withCors(
      Response.json({ error: "Invalid query", issues: parsed.error.flatten() }, { status: 400 }),
      req,
    );
  }

  try {
    const count = await countSavesForHeadword(
      auth.userId,
      parsed.data.kind,
      parsed.data.headword,
    );
    return withCors(Response.json({ count }), req);
  } catch (e) {
    console.error("[ext/saved-items/count] failed:", e);
    return withCors(Response.json({ error: "count failed" }, { status: 500 }), req);
  }
}
