// DELETE /api/ext/saved-items/by-headword?kind&headword
//
// Removes EVERY saved_items row for the user matching (kind, headword)
// across all pages / clipIds. Used by the extension's "Remove" footer
// button when the user realizes they already saved a word and want to
// drop it from their deck entirely.
//
// Not DELETE /api/ext/saved-items/[id] because the extension never
// learns individual row ids — the dedup check at count/route.ts only
// returns a count, and asking the extension to list IDs just to delete
// them would double the round-trips. One endpoint, one call, done.
//
// The GET /api/ext/saved-items/count endpoint symmetric to this one
// returns the running count; after a DELETE call, the next GET returns
// 0. The extension's popover can then flip its footer back to "Save".

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { removeSavesForHeadword } from "@/lib/db/queries/savedItems";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

const Query = z.object({
  kind: z.enum(["word", "sentence"]),
  headword: z.string().trim().min(1).max(80),
});

export async function DELETE(req: NextRequest): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

  // Reuses the lookup bucket — this is a user-initiated write that
  // only happens from a human click, so sharing the budget with
  // reads is fine.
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
    const deleted = await removeSavesForHeadword(
      auth.userId,
      parsed.data.kind,
      parsed.data.headword,
    );
    return withCors(Response.json({ ok: true, deleted }), req);
  } catch (e) {
    console.error("[ext/saved-items/by-headword] DELETE failed:", e);
    return withCors(Response.json({ error: "delete failed" }, { status: 500 }), req);
  }
}
