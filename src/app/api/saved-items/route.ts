// POST /api/saved-items - save a word or sentence the user tapped.
// GET  /api/saved-items - list the caller's saved items, with filters.
//
// Both routes are auth-gated. POST is rate-limited under the shared
// "vocab" preset (60/min/user) - the same bucket as /api/vocab/lookup,
// because they're paired calls (the user looks up, then taps Save).
//
// The POST body carries the full save context (clipId, cueIndex, cueText,
// cueStartMs/cueEndMs, definitionSnapshot). That's verbose but it lets us
// (a) replay the cue in the saved-items list page, and (b) build SRS /
// drills from saved rows later without joining back to the source clip.
//
// The (userId, kind, headword, clipId) unique index in the table makes
// re-saves idempotent - POSTing the same word from the same clip twice
// returns the original row, status 200 + `existed: true`.

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/requireApiAuth";
import {
  addSavedItem,
  listSavedItems,
  type SavedItemKind,
} from "@/lib/db/queries/savedItems";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// definition_snapshot mirrors the response shape from /api/vocab/lookup -
// the client should hand it back verbatim. We validate the discriminator
// + the required fields per kind; we don't enforce strict equality with
// what's in vocab_lookups because (a) it'd be a wasteful extra DB read
// and (b) the user controls the save action - if they manually mutated
// the payload, the worst outcome is their own saved-list shows the
// mutation, which is fine.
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
    // block inside src/app/api/ext/saved-items/route.ts.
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
  clipId: z.string().trim().min(1).max(120),
  videoExternalId: z.string().trim().min(1).max(40),
  cueIndex: z.number().int().min(0).max(10_000),
  cueText: z.string().trim().min(1).max(1000),
  cueStartMs: z.number().int().min(0),
  cueEndMs: z.number().int().min(0),
  definitionSnapshot: DefinitionSnapshotSchema,
}).refine(
  (b) => b.cueEndMs >= b.cueStartMs,
  { message: "cueEndMs must be >= cueStartMs", path: ["cueEndMs"] },
).refine(
  (b) => b.kind === b.definitionSnapshot.kind,
  { message: "kind must match definitionSnapshot.kind", path: ["definitionSnapshot"] },
);

export async function POST(req: NextRequest): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;

  const limit = await rateLimit("vocab", { userId, ip: getRequestIp(req) });
  if (!limit.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: limit.retryAfterMs },
      { status: 429 },
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = PostBody.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const row = await addSavedItem(userId, parsed.data);
    // Heuristic for "did this already exist?" - newer than 5s old means
    // we just inserted it. Cheap and good enough for the client toast
    // ("Already saved" vs "Saved").
    const existed = Date.now() - new Date(row.createdAt).getTime() > 5_000;
    return Response.json({ ok: true, existed, item: row });
  } catch (e) {
    console.error("[saved-items] POST failed:", e);
    return Response.json({ error: "save failed" }, { status: 500 });
  }
}

// GET - query params: kind, clipId, search, limit, offset.
// Limit caps at 100 so a malformed client can't pull the entire collection
// in one go; the saved-list page paginates.
const KIND_VALUES = new Set<SavedItemKind>(["word", "sentence"]);

export async function GET(req: NextRequest): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;

  const sp = req.nextUrl.searchParams;
  const kindParam = sp.get("kind");
  const kind = kindParam && KIND_VALUES.has(kindParam as SavedItemKind)
    ? (kindParam as SavedItemKind)
    : undefined;
  const clipId = sp.get("clipId") || undefined;
  const search = sp.get("search") || undefined;
  const limit = clampInt(sp.get("limit"), 50, 1, 100);
  const offset = clampInt(sp.get("offset"), 0, 0, 100_000);

  const items = await listSavedItems(userId, { kind, clipId, search, limit, offset });
  return Response.json({ items, limit, offset });
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
