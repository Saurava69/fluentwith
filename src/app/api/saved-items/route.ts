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
import { auth } from "@/lib/auth";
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
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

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
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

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
