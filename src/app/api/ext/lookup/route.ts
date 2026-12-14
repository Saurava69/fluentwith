// POST /api/ext/lookup
//
// Token-authed lookup endpoint for the browser extension.
//
// Word kind: mirrors /api/vocab/lookup (Free Dictionary → vocab_lookups
// cache → Haiku/Sonnet fallback via the existing helper).
//
// Sentence kind: explicitly DIVERGES from /api/vocab/lookup. The video-mode
// endpoint runs a Haiku-flavored explainSentence() that returns a richer
// {explanation, paraphrase, idioms} object suited to the in-app popover.
// The browser extension only renders one paragraph, and most extension
// users hit this path because the on-device Chrome AI is unavailable -
// every call costs us money. So we route through explainConcise(),
// which:
//   - picks the cheapest model deployed in the tenant (gpt-4o-mini etc.)
//   - caps output at 80 tokens
//   - caches separately under "explain_v1"
// The response shape stays the same so existing extension code keeps
// working: paraphrase mirrors explanation, idioms is omitted.

import { NextRequest } from "next/server";
import { z } from "zod";
import { lookupWord } from "@/lib/vocab/dictionary";
import { explainConcise } from "@/lib/vocab/explainConcise";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

const Body = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    headword: z.string().trim().min(1).max(100),
  }),
  z.object({
    kind: z.literal("sentence"),
    text: z.string().trim().min(1).max(600),
  }),
]);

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
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return withCors(
      Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 }),
      req,
    );
  }

  try {
    if (parsed.data.kind === "word") {
      const def = await lookupWord(parsed.data.headword);
      if (!def) {
        return withCors(
          Response.json({ error: "not-found", headword: parsed.data.headword }, { status: 404 }),
          req,
        );
      }
      return withCors(
        Response.json({
          kind: "word" as const,
          headword: def.headword,
          partOfSpeech: def.partOfSpeech,
          ipa: def.ipa,
          definition: def.definition,
          examples: def.examples,
          // Richer-lookup fields — all optional; older extension builds
          // ignore anything they don't know about. See plan §2f and the
          // DefinitionSnapshot type in src/lib/db/schema/video.ts for
          // the full documentation of each field.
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
        }),
        req,
      );
    }
    const exp = await explainConcise(parsed.data.text);
    return withCors(
      Response.json({
        kind: "sentence" as const,
        explanation: exp.explanation,
        // Echo into paraphrase so existing extension code (which checks
        // either field) doesn't need to change. The concise helper
        // produces a single paraphrase-like string by design.
        paraphrase: exp.explanation,
      }),
      req,
    );
  } catch (e) {
    console.error("[ext/lookup] failed:", e);
    return withCors(Response.json({ error: "lookup failed" }, { status: 502 }), req);
  }
}
