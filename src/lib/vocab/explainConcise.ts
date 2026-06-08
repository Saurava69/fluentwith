// Concise sentence explanation for the browser-extension server fallback.
//
// When the Chrome built-in Prompt API isn't available (most users today),
// the extension routes its "Explain" tab through this helper. We optimize
// hard for cost:
//   - Cheapest deployed model (gpt-4o-mini → gpt-5-nano → gemini-2.0-flash
//     → gpt-3.5-turbo, with SAP_MODEL fallback) via pickCheapestExplainModel.
//   - 80-token output cap (≈ 60 words, two short sentences).
//   - Cached in vocab_lookups under a distinct "explain_v1" source, keyed
//     by sha256 of the normalized text. The same sentence saved by
//     multiple users is a single LLM call.
//
// Distinct from explainSentence (sentenceExplain.ts) on purpose:
//   - Output style: terse plain-text paraphrase, NOT a {explanation,
//     paraphrase, idioms} JSON object. The extension popover renders it
//     verbatim.
//   - Cache namespace: separate source string + key prefix, so a future
//     prompt-engineering tweak can be rolled out by bumping the version
//     without invalidating sentenceExplain rows.

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { vocabLookups } from "@/lib/db/schema";
import type { DefinitionSnapshot } from "@/lib/db/schema/video";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapestExplainModel } from "@/lib/aicore/modelSelect";

const SYSTEM = "You are an English tutor for non-native speakers. " +
  "Given a sentence, reply with one or two short, plain-English sentences " +
  "paraphrasing what it means. No preamble, no quotes, no markdown - just " +
  "the explanation. Maximum two sentences.";

const MAX_TOKENS = 80;
const VERSION = "explain_v1";

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function explainKey(text: string): string {
  // Prefix the version into the key itself so a future bump (explain_v2)
  // routes around the old cached rows without a migration.
  return `${VERSION}:${createHash("sha256").update(normalize(text)).digest("hex").slice(0, 32)}`;
}

export interface ConciseExplanation {
  /** The plain-English paraphrase. Same string also stored as `paraphrase`
   *  so the existing DefinitionSnapshot {kind:"sentence"} contract holds. */
  explanation: string;
}

/** Generate or fetch a cached concise explanation. Throws on LLM error
 *  (the route handler maps to 502). */
export async function explainConcise(rawText: string): Promise<ConciseExplanation> {
  const text = rawText.trim();
  if (!text) throw new Error("explainConcise: empty text");

  const key = explainKey(text);

  // 1. DB cache. We persist the full DefinitionSnapshot shape, but the
  // payload is just {kind: "sentence", explanation, paraphrase} - paraphrase
  // mirrors explanation so the popover (which expects either field) renders
  // the same string regardless.
  const cached = await db
    .select({ payload: vocabLookups.payload })
    .from(vocabLookups)
    .where(and(eq(vocabLookups.key, key), eq(vocabLookups.kind, "sentence")))
    .limit(1);
  if (cached[0]?.payload && cached[0].payload.kind === "sentence") {
    return { explanation: cached[0].payload.explanation };
  }

  // 2. LLM call. Pick cheapest deployed model; fall back to SAP_MODEL via
  // `model: undefined` if no candidates are deployed.
  const model = await pickCheapestExplainModel();
  const raw = await callAI(
    [{ role: "user", content: text }],
    SYSTEM,
    { maxTokens: MAX_TOKENS, model },
  );
  // Strip any stray quoting / fences a chatty model might add despite the
  // prompt, then clamp to a safe upper bound (DefinitionSnapshot.explanation
  // is capped at 800 by the route Zod, but we cap earlier so the cache row
  // is also bounded).
  const explanation = raw
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/, "")
    .trim()
    .slice(0, 600);

  if (!explanation) {
    // Degrade rather than 500: better to show the user the original
    // sentence than a hard error.
    return { explanation: text };
  }

  // 3. Persist. Best-effort - a write failure shouldn't fail the request,
  // since we already have the explanation in hand.
  const payload: DefinitionSnapshot = {
    kind: "sentence",
    explanation,
    paraphrase: explanation,
  };
  try {
    await db
      .insert(vocabLookups)
      .values({ key, kind: "sentence", payload, source: VERSION })
      .onConflictDoNothing();
  } catch (e) {
    console.warn("[explainConcise] cache write failed (non-fatal):", e);
  }

  return { explanation };
}
