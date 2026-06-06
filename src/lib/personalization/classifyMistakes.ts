// Helper used by extractMistakes: given a list of analyzer annotations,
// classify each into a stable ruleKey from RULE_KEY_LIST.
//
// One LLM call per batch (cheap when Haiku is deployed; falls back to Sonnet
// transparently via pickCheapModel). Annotations that don't fit any key get
// the special "word_choice.other" fallback so we never lose data.

import { z } from "zod";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";
import { RULE_KEYS, isKnownRuleKey } from "./ruleKeys";
import type { TranscriptAnnotation } from "@/lib/schemas/analysis";

const TAXONOMY_BLURB = RULE_KEYS.map(
  (r) => `- ${r.key} (${r.category}): ${r.description}`,
).join("\n");

const SYSTEM_PROMPT = `You classify English-learner mistakes into a fixed taxonomy.

For each annotation, pick EXACTLY ONE rule key from this list:

${TAXONOMY_BLURB}

If nothing fits well, return "word_choice.other".

Respond with ONLY a JSON array of strings — one ruleKey per input annotation, in the same order. No prose, no fences.`;

const ResultSchema = z.array(z.string());

export async function classifyAnnotations(
  annotations: TranscriptAnnotation[],
): Promise<string[]> {
  if (annotations.length === 0) return [];

  // Compact input — one annotation per line.
  const lines = annotations.map((a, i) => {
    return `${i}. [${a.issue}] said="${a.span.replace(/"/g, '\\"')}" → better="${a.better.replace(/"/g, '\\"')}"`;
  });
  const userContent = `Classify these ${annotations.length} mistakes:\n\n${lines.join("\n")}`;

  const model = await pickCheapModel();

  const raw = await callAI(
    [{ role: "user", content: userContent }],
    SYSTEM_PROMPT,
    { maxTokens: 1500, model },
  );

  // Robust parse: try direct, then extract array if wrapped in prose.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) throw new Error(`classifyAnnotations: no JSON array in response: ${raw.slice(0, 200)}`);
    parsed = JSON.parse(match[0]);
  }
  const validated = ResultSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error(`classifyAnnotations: invalid response shape: ${validated.error.message}`);
  }

  // Normalize: unknown keys → fallback.
  return validated.data.map((k) => (isKnownRuleKey(k) ? k : "word_choice.other"));
}

/** Map issue enum → mistakeCategory enum. Used as a fallback when the
 *  classifier returns a fallback ruleKey but we still want a useful category. */
export function categoryFromIssue(issue: TranscriptAnnotation["issue"]): string {
  switch (issue) {
    case "grammar":
      return "grammar";
    case "tense":
      return "tense";
    case "preposition":
      return "preposition";
    case "article":
      return "article";
    case "word-choice":
      return "word_choice";
    case "filler":
      return "filler";
    case "awkward-phrasing":
      return "awkward_phrasing";
    case "pronunciation-likely":
      return "pronunciation";
    default:
      return "word_choice";
  }
}
