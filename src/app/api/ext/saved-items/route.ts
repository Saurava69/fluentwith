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
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { savedItems } from "@/lib/db/schema";
import { addSavedItem, countRecentSaves } from "@/lib/db/queries/savedItems";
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
    headword: z.string().min(1).max(100),
    partOfSpeech: z.string().max(40).optional(),
    ipa: z.string().max(80).optional(),
    definition: z.string().min(1).max(800),
    examples: z.array(z.string().max(300)).max(5),
    // ─── Richer-lookup fields (all optional, backwards-compatible) ──────
    // Added alongside the extension's richer Meaning tab. Every field is
    // optional so older extension builds — and the webapp's existing save
    // path from /app/video — continue to validate against this schema
    // unchanged. Kept byte-identical with /api/ext/saved-items so the two
    // routes never diverge; if you edit one, edit the other.
    //
    // Sources (also enforced server-side by src/lib/vocab/freeDictionary.ts):
    //   ipaUs/ipaUk     - Free Dictionary phonetics whose audio URL ends
    //                     with -us.mp3 / -uk.mp3, or text-only phonetics
    //                     resolved by position-proximity to an audio entry.
    //   audioUs/audioUk - Free Dictionary audio URLs for the matching
    //                     accent. Must be https; the extension passes these
    //                     straight to `new Audio(url)` so a non-https URL
    //                     would silently fail on MV3 pages anyway.
    //   synonyms        - union of meaning-level and definition-level
    //                     synonyms from Free Dictionary, deduped
    //                     case-insensitively, with WordNet backfill when
    //                     Free Dictionary returned a definition but no
    //                     synonyms. Cap 8.
    //   antonyms        - same source as synonyms, cap 6. No WordNet
    //                     backfill (WordNet antonym coverage is spotty).
    //   definitionsAll  - flattened cross-POS definitions from Free
    //                     Dictionary (meanings[].definitions[]). Primary
    //                     `definition` above is always definitionsAll[0].
    //                     Cap 8 keeps the row small; longer dictionary
    //                     entries are truncated.
    //   definitionSimple- rule-based pick of the shortest, least-archaic
    //                     definition from definitionsAll. Unset when no
    //                     candidate is strictly simpler than the primary.
    //   sourceWord      - provenance tag. Used by the enrich-on-hit cache
    //                     logic in dictionary.ts to detect "thin" rows
    //                     (sourceWord undefined = pre-richer-lookup row).
    ipaUs: z.string().max(80).optional(),
    ipaUk: z.string().max(80).optional(),
    audioUs: z.string().url().max(300).optional(),
    audioUk: z.string().url().max(300).optional(),
    synonyms: z.array(z.string().max(40)).max(8).optional(),
    antonyms: z.array(z.string().max(40)).max(6).optional(),
    definitionsAll: z.array(z.object({
      partOfSpeech: z.string().max(40).optional(),
      definition: z.string().max(400),
      example: z.string().max(300).optional(),
    })).max(8).optional(),
    definitionSimple: z.string().max(400).optional(),
    sourceWord: z.enum(["dictionary_api", "dictionary_api+wordnet", "wordnet", "wiktionary"]).optional(),
    // Per-field provenance. Readers that don't care about attribution
    // can ignore this; the Tatoeba integration requires it so we can
    // trace which sentences came from them. New provider values must
    // be added to the enum here AND in the type union in
    // src/lib/db/schema/video.ts (SourceProvider), AND in the identical
    // block inside src/app/api/saved-items/route.ts.
    sources: z.object({
      definition: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      definitionsAll: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      examples: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      synonyms: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      antonyms: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      ipaUs: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      ipaUk: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      audioUs: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
      audioUk: z.enum(["dictionary_api", "wordnet", "tatoeba", "wiktionary"]).optional(),
    }).optional(),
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
  headword: z.string().trim().min(1).max(100),
  surface: z.string().trim().min(1).max(120),
  /** Best-effort page URL where the selection happened. We hash it for
   *  the clipId and store the raw value in `note` for display. Must be
   *  http(s) so a future renderer can drop it into <a href={...}> without
   *  worrying about javascript:/data: URL injection from a leaked token. */
  sourceUrl: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine(
      (s) => {
        try {
          const u = new URL(s);
          return u.protocol === "http:" || u.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "sourceUrl must be an absolute http(s) URL" },
    ),
  sourcePageTitle: z.string().trim().max(300).default(""),
  /** For words: the surrounding sentence (extracted by the content script).
   *  For sentences: the same as surface. */
  contextSentence: z.string().trim().min(1).max(1000),
  definitionSnapshot: DefinitionSnapshotSchema,
  /** Set when the save originated from a YouTube caption click. We
   *  don't add a column for this in v1; it just rides along inside the
   *  existing `note` JSON blob alongside sourceUrl/sourcePageTitle.
   *  Future SRS card renderers will read `note.videoMetadata` and show
   *  a "Jump back to 0:42" link. Bounds match the extension type:
   *  videoId is the 11-char YT id, timestampSec ≥ 0, title/channel
   *  capped to keep the JSON blob small. */
  videoMetadata: z
    .object({
      videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
      timestampSec: z.number().min(0).max(60 * 60 * 24),
      videoTitle: z.string().max(300).optional(),
      channelName: z.string().max(200).optional(),
    })
    .optional(),
}).refine(
  (b) => b.kind === b.definitionSnapshot.kind,
  { message: "kind must match definitionSnapshot.kind", path: ["definitionSnapshot"] },
);

const EXT_VIDEO_SENTINEL = "ext";

// Rolling-window cap on NEW saves per user. Rate-limit alone (20/min)
// still allows ~200k rows/week from a leaked token; this caps the
// damage at 500 rows over any rolling 7-day window. A real learner
// saving 50 words a day for two weeks doesn't come close. Re-saving an
// already-saved item is allowed past the cap (it's idempotent and
// touches an existing row, not a new one).
const SAVES_PER_WEEK_CAP = 500;
const SAVES_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function clipIdFromUrl(url: string): string {
  const h = createHash("sha1").update(url).digest("hex").slice(0, 16);
  return `ext:${h}`;
}

export async function POST(req: NextRequest): Promise<Response> {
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

  // Rolling weekly cap. We allow re-saves (already-existing tuple) past
  // the cap so a legitimate user re-tapping a word they saved 6 months
  // ago doesn't get a confusing 429. Only NEW (kind, headword, clipId)
  // tuples count against the cap.
  const clipId = clipIdFromUrl(input.sourceUrl);
  const recentCount = await countRecentSaves(auth.userId, Date.now() - SAVES_WINDOW_MS);
  if (recentCount >= SAVES_PER_WEEK_CAP) {
    const [existing] = await db
      .select({ id: savedItems.id })
      .from(savedItems)
      .where(
        and(
          eq(savedItems.userId, auth.userId),
          eq(savedItems.kind, input.kind),
          eq(savedItems.headword, input.headword),
          eq(savedItems.clipId, clipId),
        ),
      )
      .limit(1);
    if (!existing) {
      return withCors(
        Response.json(
          {
            error: "weekly-save-limit",
            message: `You've saved ${recentCount} items in the last 7 days. The limit is ${SAVES_PER_WEEK_CAP}.`,
            retryAfterMs: SAVES_WINDOW_MS,
          },
          { status: 429 },
        ),
        req,
      );
    }
    // Falls through: re-save of an existing tuple, idempotent.
  }

  try {
    const row = await addSavedItem(auth.userId, {
      kind: input.kind,
      headword: input.headword,
      surface: input.surface,
      clipId,
      videoExternalId: EXT_VIDEO_SENTINEL,
      cueIndex: 0,
      cueText: input.contextSentence.slice(0, 1000),
      cueStartMs: 0,
      cueEndMs: 0,
      definitionSnapshot: input.definitionSnapshot,
      // The note column is the only place page provenance lives in v1.
      // Store it as JSON so future readers can parse it without a schema
      // migration. v1.1 will introduce dedicated columns and migrate.
      // When the save came from a YouTube caption click, the extension
      // sends `videoMetadata`; we ride it along in the same blob so the
      // SRS UI can later render a "Jump back to 0:42" link without a
      // server-side schema change.
      note: JSON.stringify({
        source: "extension",
        sourceUrl: input.sourceUrl,
        sourcePageTitle: input.sourcePageTitle,
        ...(input.videoMetadata ? { videoMetadata: input.videoMetadata } : {}),
      }),
    });
    const existed = Date.now() - new Date(row.createdAt).getTime() > 5_000;
    return withCors(Response.json({ ok: true, existed, item: row }), req);
  } catch (e) {
    console.error("[ext/saved-items] POST failed:", e);
    return withCors(Response.json({ error: "save failed" }, { status: 500 }), req);
  }
}
