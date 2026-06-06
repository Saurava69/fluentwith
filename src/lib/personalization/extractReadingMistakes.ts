// Reading-mistake extraction.
//
// Reads a finished ReadingReport, picks out the substituted-word
// pronunciation issues, classifies each into a stable pronunciation.* rule
// key, and emits Mistake-shaped rows for the mistakes table.
//
// Reuses the same pronunciation rule keys conversational mode uses, so a
// recurring "th" issue in reading and a recurring "th" issue flagged by the
// chat analyzer aggregate into ONE pattern in the personalization view.
// That's the whole point: one user, one set of weak spots, regardless of
// which mode surfaced them.

import { z } from "zod";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";
import { isKnownRuleKey, RULE_KEYS } from "./ruleKeys";
import type { PronunciationHint, WordMatch } from "@/lib/schemas/reading";

/** Subset of rule keys this extractor is allowed to assign. */
const PRONUNCIATION_KEYS = RULE_KEYS.filter((r) => r.category === "pronunciation").map((r) => r.key);

const TAXONOMY = RULE_KEYS.filter((r) => r.category === "pronunciation")
  .map((r) => `- ${r.key}: ${r.description}`)
  .join("\n");

const SYSTEM_PROMPT = `You classify pronunciation mistakes from a reading-aloud session into a fixed taxonomy.

Each input is a (target_word, heard_word) pair where speech-to-text heard the wrong word. Pick EXACTLY ONE rule key from this list per input:

${TAXONOMY}

If nothing fits, return "pronunciation.other" - but only as a last resort.

Respond with ONLY a JSON array of strings - one ruleKey per input pair, in the same order. No prose, no fences.`;

const ResultSchema = z.array(z.string());

export interface ExtractedReadingMistake {
  ruleKey: string;
  span: string;
  correction: string;
  explanation: string;
}

/**
 * Convert an array of substituted WordMatches into typed Mistake-shaped
 * objects ready for db insert. The caller supplies the userId/sessionId.
 *
 * If the report's pronunciationHints already include the same target words,
 * we reuse the LLM-generated `plain` explanation as the mistake's
 * explanation (richer than a generic line).
 */
export async function extractReadingMistakes(args: {
  wordMatches: WordMatch[];
  hints: PronunciationHint[];
}): Promise<ExtractedReadingMistake[]> {
  // Substitutions only - skipped words are usually attention/audio issues,
  // not pronunciation patterns we can drill.
  const subs = args.wordMatches.filter(
    (m): m is WordMatch & { heard: string } =>
      m.status === "substituted" && typeof m.heard === "string",
  );
  if (subs.length === 0) return [];

  // De-duplicate by target word - if "three" was misread 4 times, we still
  // only want one Mistake row this session (the recurrence detector aggregates
  // across sessions, not within one session).
  const seen = new Set<string>();
  const unique: { target: string; heard: string }[] = [];
  for (const s of subs) {
    const key = s.target.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ target: s.target, heard: s.heard });
  }

  // Classify each unique sub into a ruleKey via Haiku (or Sonnet fallback).
  const userContent =
    `Classify these ${unique.length} pronunciation mistakes:\n\n` +
    unique.map((p, i) => `${i}. "${p.target}" was heard as "${p.heard}"`).join("\n");

  const model = await pickCheapModel();
  let raw: string;
  try {
    raw = await callAI([{ role: "user", content: userContent }], SYSTEM_PROMPT, {
      maxTokens: 800,
      model,
    });
  } catch {
    // If the classifier call fails, fall back to bucketing everything as
    // "pronunciation.other" rather than dropping the data on the floor.
    return unique.map((p) => ({
      ruleKey: "pronunciation.other",
      span: p.target,
      correction: p.target,
      explanation: `Heard as "${p.heard}".`,
    }));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    const match = raw.match(/\[[\s\S]*\]/);
    parsed = match ? JSON.parse(match[0]) : null;
  }
  const validated = ResultSchema.safeParse(parsed);
  const ruleKeys = validated.success
    ? validated.data
    : unique.map(() => "pronunciation.other");

  // Build a lookup so we can pick up the richer `plain` explanation when
  // the report's hints already covered this target.
  const hintByTarget = new Map<string, PronunciationHint>();
  for (const h of args.hints) hintByTarget.set(h.word.toLowerCase(), h);

  return unique.map((p, i) => {
    const rawKey = ruleKeys[i] ?? "pronunciation.other";
    const ruleKey = isKnownRuleKey(rawKey) && PRONUNCIATION_KEYS.includes(rawKey)
      ? rawKey
      : "pronunciation.other";
    const hint = hintByTarget.get(p.target.toLowerCase());
    return {
      ruleKey,
      span: p.target,
      correction: p.target, // For reading, the "correct" version IS the target.
      explanation:
        hint?.plain ?? `Heard as "${p.heard}". Practice the highlighted sound.`,
    };
  });
}
