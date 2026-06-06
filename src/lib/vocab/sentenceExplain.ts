// Sentence-level explanation lookup. Used when the user taps a whole
// caption line ("explain this") rather than a single word.
//
// Cache strategy: sha256 of the normalized text as the key. Same lookup
// table as words (vocab_lookups) since the discriminator is the `kind`
// column. Sentence cache hits are rare in practice (each sentence is
// fairly unique) but still pays off when multiple users hit the same
// curated clip.
//
// Single Haiku call. No external API tier - there's no good free
// "explain this English sentence to a learner" service like there is
// for individual word definitions.

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { vocabLookups } from "@/lib/db/schema";
import type { DefinitionSnapshot } from "@/lib/db/schema/video";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";

export interface SentenceExplanation {
  /** A 1-2 sentence learner-friendly meaning. */
  explanation: string;
  /** A simpler way to say the same thing. */
  paraphrase: string;
  /** Idioms or non-literal usage spotted in the sentence. */
  idioms?: string[];
}

const HAIKU_SYSTEM = `You explain English sentences to a learner. Reply with a JSON object: {"explanation": "1-2 short sentences explaining what the speaker means", "paraphrase": "a simpler way to say the same thing", "idioms": ["idiom or non-literal phrase from the sentence", ...]}. The idioms array is optional and may be omitted or empty if there are none. No prose, no fences, JSON only.`;

/** Normalize a sentence so the same content (different whitespace / case)
 *  hits the same cache key. Lowercases, collapses whitespace, trims. */
function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Stable cache key for a sentence. */
export function sentenceKey(text: string): string {
  return createHash("sha256").update(normalize(text)).digest("hex").slice(0, 32);
}

export async function explainSentence(rawText: string): Promise<SentenceExplanation> {
  const key = sentenceKey(rawText);
  if (!key) throw new Error("explainSentence: empty text");

  // 1. DB cache.
  const cached = await db
    .select({ payload: vocabLookups.payload })
    .from(vocabLookups)
    .where(eq(vocabLookups.key, key))
    .limit(1);
  if (cached[0]?.payload && cached[0].payload.kind === "sentence") {
    return {
      explanation: cached[0].payload.explanation,
      paraphrase: cached[0].payload.paraphrase,
      idioms: cached[0].payload.idioms,
    };
  }

  // 2. Haiku call.
  const model = await pickCheapModel();
  const raw = await callAI(
    [{ role: "user", content: rawText }],
    HAIKU_SYSTEM,
    { maxTokens: 350, model },
  );
  const trimmed = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  type HaikuShape = { explanation?: string; paraphrase?: string; idioms?: string[] };
  let parsed: HaikuShape = {};
  try {
    parsed = JSON.parse(trimmed) as HaikuShape;
  } catch {
    // Degrade: never throw at the caller. Use the raw text as the
    // explanation and skip paraphrase/idioms.
    return {
      explanation: trimmed.slice(0, 400) || rawText,
      paraphrase: rawText,
    };
  }

  const result: SentenceExplanation = {
    explanation: typeof parsed.explanation === "string" && parsed.explanation.trim()
      ? parsed.explanation
      : rawText,
    paraphrase: typeof parsed.paraphrase === "string" && parsed.paraphrase.trim()
      ? parsed.paraphrase
      : rawText,
    idioms: Array.isArray(parsed.idioms)
      ? parsed.idioms.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : undefined,
  };

  // 3. Persist (best-effort; cache miss next time is OK).
  const payload: DefinitionSnapshot = {
    kind: "sentence",
    explanation: result.explanation,
    paraphrase: result.paraphrase,
    idioms: result.idioms,
  };
  await db
    .insert(vocabLookups)
    .values({ key, kind: "sentence", payload, source: "haiku_sentence" })
    .onConflictDoNothing();

  return result;
}
