// POST /api/vocab/lookup
//
// Body - discriminated by `kind`:
//   { kind: "word", headword: string }
//   { kind: "sentence", text: string }
//
// Returns the same `definitionSnapshot` payload that the client should
// hand back verbatim when the user taps Save. That symmetry means the
// popover and the eventual saved_items row are byte-identical for the
// definition portion - no second lookup at save time.
//
// All paths cache through vocab_lookups, so repeat calls are free DB
// fetches. The first hit on a cold word costs one Free Dictionary API
// call (~200ms) or, on its miss, one Haiku call (~2-4s). Sentence
// lookups are always Haiku on first hit.

import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { lookupWord } from "@/lib/vocab/dictionary";
import { explainSentence } from "@/lib/vocab/sentenceExplain";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    headword: z.string().trim().min(1).max(100),
  }),
  z.object({
    kind: z.literal("sentence"),
    // 600 chars covers normal cue lengths with headroom; longer than
    // that is almost certainly a mis-tap on the wrong affordance.
    text: z.string().trim().min(1).max(600),
  }),
]);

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
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }

  try {
    if (parsed.data.kind === "word") {
      const def = await lookupWord(parsed.data.headword);
      if (!def) {
        return Response.json(
          { error: "not-found", headword: parsed.data.headword },
          { status: 404 },
        );
      }
      return Response.json({
        kind: "word" as const,
        headword: def.headword,
        partOfSpeech: def.partOfSpeech,
        ipa: def.ipa,
        definition: def.definition,
        examples: def.examples,
        // Richer-lookup fields — mirrors the extension's /api/ext/lookup
        // response. The webapp video popover (WordPopoverBody.tsx) can
        // opt into these by extending its local WordLookupResult type.
        ipaUs: def.ipaUs,
        ipaUk: def.ipaUk,
        audioUs: def.audioUs,
        audioUk: def.audioUk,
        synonyms: def.synonyms,
        antonyms: def.antonyms,
        definitionsAll: def.definitionsAll,
        definitionSimple: def.definitionSimple,
        sourceWord: def.sourceWord,
        sources: def.sources,
      });
    }
    const exp = await explainSentence(parsed.data.text);
    return Response.json({
      kind: "sentence" as const,
      explanation: exp.explanation,
      paraphrase: exp.paraphrase,
      idioms: exp.idioms,
    });
  } catch (e) {
    console.error("[vocab/lookup] failed:", e);
    return Response.json({ error: "lookup failed" }, { status: 502 });
  }
}
