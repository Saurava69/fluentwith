// POST /api/saved-items/[id]/example
//
// Generates one short example sentence for a word-kind saved item using
// the cheap-model path. Idempotent: subsequent calls return the cached
// `generated_example` column without paying for another LLM call.
//
// Sentence-kind items return their own surface text - the user already
// has the "example" they cared about; we don't fabricate variants.
//
// Cost: ~1 LLM call ever per (user, saved-word). Pays off the first
// time the user reviews the word; never again.

import { NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { getSavedItem, setGeneratedExample } from "@/lib/db/queries/savedItems";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapestExplainModel } from "@/lib/aicore/modelSelect";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM = "You write one short, natural English example sentence " +
  "(8-15 words) using the given word. Plain text, no preamble, no quotes.";
// 150 tokens is enough for an 8-15 word sentence (~25 output tokens)
// PLUS the <thinking> preamble that reasoning models like Groq's
// gpt-oss-20b emit before the visible answer. The old 60-token cap
// consumed the whole budget on reasoning tokens and returned empty
// content (finish_reason=length, content=""), which this route then
// rejected as "empty generation" → HTTP 502. See the Groq simple
// provider for the broader reasoning_effort="low" fix that lets other
// callers keep tighter budgets.
const MAX_TOKENS = 150;

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;
  const { id } = await params;

  const item = await getSavedItem(auth.userId, id);
  if (!item) return Response.json({ error: "not found" }, { status: 404 });

  // Already generated? Echo back. The lazy-fetch on the saved page only
  // fires for missing rows, but a manual retry shouldn't double-bill.
  if (item.generatedExample) {
    return Response.json({ ok: true, example: item.generatedExample, cached: true });
  }

  // Sentence-kind items don't get a generated example - their cue text
  // IS the example. Surface that to the client so it can render the
  // existing field directly.
  if (item.kind === "sentence") {
    return Response.json({ ok: true, example: item.surface, cached: true });
  }

  // Word-kind: generate. Use the surface form (preserves the
  // inflection the user actually saved) rather than the lemma; learners
  // remember the form they encountered.
  const word = item.surface;
  let raw = "";
  try {
    const model = await pickCheapestExplainModel();
    raw = await callAI(
      [{ role: "user", content: `Write one example sentence using the word "${word}".` }],
      SYSTEM,
      { maxTokens: MAX_TOKENS, model },
    );
  } catch (e) {
    console.error("[saved-items/example] LLM failed:", e);
    return Response.json({ error: "generation failed" }, { status: 502 });
  }
  const example = raw
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/, "")
    .trim()
    .slice(0, 240);
  if (!example) {
    return Response.json({ error: "empty generation" }, { status: 502 });
  }

  // Persist (best-effort). The setter is a no-op if a concurrent
  // request already wrote a value.
  try {
    await setGeneratedExample(auth.userId, id, example);
  } catch (e) {
    console.warn("[saved-items/example] cache write failed (non-fatal):", e);
  }

  return Response.json({ ok: true, example, cached: false });
}
