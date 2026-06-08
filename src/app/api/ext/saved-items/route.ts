// POST /api/ext/saved-items
//
// Token-authed save endpoint for the browser extension. The /api/saved-items
// route was designed for video mode and requires clip/cue/timing context
// that doesn't exist when the user selects text on a generic webpage. We
// don't bend that route to fit; we accept a smaller body here and synthesize
// the canonical AddSavedItemInput before calling the same addSavedItem
// helper. This way:
//
//   - The saved_items table schema is unchanged. v1.1 work that adds SRS
//     state on top still applies to extension saves.
//   - Idempotency via (userId, kind, headword, clipId) still works:
//     clipId = `ext:<sha1(sourceUrl)>` makes "same word from same page" a
//     no-op, while saving the same word from a different page produces a
//     new row (the multi-context-per-word feature is preserved).
//   - Page provenance ({sourceUrl, sourcePageTitle}) goes into the existing
//     `note` column as JSON. The column was reserved for v1.1 user-authored
//     notes; we earmark this as ext-source-metadata for now and document it
//     here so the v1.1 work knows to preserve it.
//
// videoExternalId = "ext" sentinel makes "all extension-sourced rows"
// trivially queryable: `WHERE video_external_id = 'ext'`.

import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { addSavedItem } from "@/lib/db/queries/savedItems";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

// Mirrors the same shape /api/saved-items uses, kept in sync deliberately.
const DefinitionSnapshotSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    headword: z.string().min(1).max(80),
    partOfSpeech: z.string().max(40).optional(),
    ipa: z.string().max(80).optional(),
    definition: z.string().min(1).max(800),
    examples: z.array(z.string().max(300)).max(5),
  }),
  z.object({
    kind: z.literal("sentence"),
    explanation: z.string().min(1).max(800),
    paraphrase: z.string().min(1).max(600),
    idioms: z.array(z.string().max(120)).max(10).optional(),
  }),
]);

const PostBody = z.object({
  kind: z.enum(["word", "sentence"]),
  headword: z.string().trim().min(1).max(80),
  surface: z.string().trim().min(1).max(120),
  /** Best-effort page URL where the selection happened. We hash it for
   *  the clipId and store the raw value in `note` for display. */
  sourceUrl: z.string().trim().min(1).max(2000),
  sourcePageTitle: z.string().trim().max(300).default(""),
  /** For words: the surrounding sentence (extracted by the content script).
   *  For sentences: the same as surface. */
  contextSentence: z.string().trim().min(1).max(1000),
  definitionSnapshot: DefinitionSnapshotSchema,
}).refine(
  (b) => b.kind === b.definitionSnapshot.kind,
  { message: "kind must match definitionSnapshot.kind", path: ["definitionSnapshot"] },
);

const EXT_VIDEO_SENTINEL = "ext";

function clipIdFromUrl(url: string): string {
  const h = createHash("sha1").update(url).digest("hex").slice(0, 16);
  return `ext:${h}`;
}

export async function POST(req: NextRequest): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

  const limit = await rateLimit("vocab", { userId: auth.userId, ip: getRequestIp(req) });
  if (!limit.allowed) {
    return withCors(
      Response.json(
        { error: "rate-limited", retryAfterMs: limit.retryAfterMs },
        { status: 429 },
      ),
      req,
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return withCors(Response.json({ error: "Invalid JSON" }, { status: 400 }), req);
  }
  const parsed = PostBody.safeParse(raw);
  if (!parsed.success) {
    return withCors(
      Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 }),
      req,
    );
  }
  const input = parsed.data;

  try {
    const row = await addSavedItem(auth.userId, {
      kind: input.kind,
      headword: input.headword,
      surface: input.surface,
      clipId: clipIdFromUrl(input.sourceUrl),
      videoExternalId: EXT_VIDEO_SENTINEL,
      cueIndex: 0,
      cueText: input.contextSentence.slice(0, 1000),
      cueStartMs: 0,
      cueEndMs: 0,
      definitionSnapshot: input.definitionSnapshot,
      // The note column is the only place page provenance lives in v1.
      // Store it as JSON so future readers can parse it without a schema
      // migration. v1.1 will introduce dedicated columns and migrate.
      note: JSON.stringify({
        source: "extension",
        sourceUrl: input.sourceUrl,
        sourcePageTitle: input.sourcePageTitle,
      }),
    });
    const existed = Date.now() - new Date(row.createdAt).getTime() > 5_000;
    return withCors(Response.json({ ok: true, existed, item: row }), req);
  } catch (e) {
    console.error("[ext/saved-items] POST failed:", e);
    return withCors(Response.json({ error: "save failed" }, { status: 500 }), req);
  }
}
