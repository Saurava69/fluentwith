// Build the personalization brief - a 2-3 sentence summary the chat agent
// reads before every turn so it knows who it's talking to.

import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";
import type { TopMistake } from "@/lib/db/schema/personalization";

const SYSTEM = `You write a tight personalization brief for an English-practice partner. The partner is roleplaying (interviewer, friend, etc.) and needs to know:
1. The learner's approximate level (CEFR A1..C2).
2. Their top 2-3 recurring mistake patterns (categories - not specific spans).
3. What they're working on, if known.

Output ONE PARAGRAPH, 2-3 sentences, plain prose. Do NOT mention specific user quotes. Do NOT critique. Be useful, not clinical.`;

export interface BriefInputs {
  estimatedLevel: string | null;
  topMistakes: TopMistake[];
  primaryGoal: string | null;
  recentScores: { fluency: number; confidence: number; clarity: number; grammar: number; naturalness: number } | null;
}

export async function buildBrief(inputs: BriefInputs): Promise<string> {
  // Trivially short - write directly without an LLM call when there's no data.
  if (inputs.topMistakes.length === 0 && !inputs.primaryGoal && !inputs.estimatedLevel) {
    return "This learner is new - you don't have established patterns yet. Match their energy and let them lead.";
  }

  const parts: string[] = [];
  if (inputs.estimatedLevel) parts.push(`Estimated level: ${inputs.estimatedLevel}.`);
  if (inputs.primaryGoal) parts.push(`Stated goal: ${inputs.primaryGoal}.`);
  if (inputs.topMistakes.length > 0) {
    parts.push(
      `Recurring mistake patterns: ${inputs.topMistakes
        .slice(0, 3)
        .map((m) => `${m.category} (${m.count}×)`)
        .join(", ")}.`,
    );
  }
  if (inputs.recentScores) {
    parts.push(
      `Recent scores - fluency ${inputs.recentScores.fluency}, confidence ${inputs.recentScores.confidence}, clarity ${inputs.recentScores.clarity}, grammar ${inputs.recentScores.grammar}, naturalness ${inputs.recentScores.naturalness}.`,
    );
  }

  const model = await pickCheapModel();

  const raw = await callAI(
    [{ role: "user", content: parts.join("\n") }],
    SYSTEM,
    { maxTokens: 220, model },
  );
  return raw.trim();
}

/** Heuristic CEFR estimate from rolling-mean scores + vocab range. */
export function estimateCefr(args: {
  scoreMean: number;
  vocabUniqueRatio: number | null;
}): string | null {
  const { scoreMean, vocabUniqueRatio } = args;
  if (Number.isNaN(scoreMean) || scoreMean <= 0) return null;

  // Combine: 70% score, 30% vocab range. vocab is 0..1; map to 0..100.
  const vocabPart = vocabUniqueRatio !== null ? vocabUniqueRatio * 100 : scoreMean;
  const composite = 0.7 * scoreMean + 0.3 * vocabPart;

  if (composite < 35) return "A1";
  if (composite < 50) return "A2";
  if (composite < 65) return "B1";
  if (composite < 78) return "B2";
  if (composite < 88) return "C1";
  return "C2";
}
