// Reading analyzer.
//
// Compares a user's spoken transcript against a target passage and produces
// a ReadingReport. The math is deterministic; the only LLM call is for
// pronunciation hints (and we only fire it when there are real candidates).
//
// Word-matching is a longest-common-subsequence (LCS) walk over normalized
// tokens. A target word that's adjacent to its match is "matched"; one that
// has no match in the transcript is "skipped"; one whose neighbor in the
// transcript looks like a near-miss is "substituted". This is good enough
// for v1 - we can swap in proper edit-distance later if needed.

import { ReadingReportSchema, type PronunciationHint, type ReadingReport, type WordMatch } from "@/lib/schemas/reading";
import { callAI } from "@/lib/aicore/provider";
import { pickCheapModel } from "@/lib/aicore/modelSelect";

// ─── Tokenization ───────────────────────────────────────────────────────────

/** Normalize for matching: lowercase, strip punctuation, collapse whitespace. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split a string into normalized tokens. Punctuation already stripped. */
function tokenize(s: string): string[] {
  const norm = normalize(s);
  if (!norm) return [];
  return norm.split(" ").filter(Boolean);
}

// ─── Word-by-word matching ─────────────────────────────────────────────────

/**
 * LCS-based diff. Returns a parallel array to `targetTokens`, where each
 * element is "matched", "skipped", or "substituted" with the heard word.
 *
 * Approach: build the LCS DP table, walk back to mark which target tokens
 * were matched. Tokens that didn't get matched but have a neighbor in the
 * transcript that's similar (Levenshtein ≤ 2 OR shares a prefix ≥ 3) are
 * tagged "substituted" with the heard word; otherwise "skipped".
 */
function diffTokens(target: string[], heard: string[]): WordMatch[] {
  const m = target.length;
  const n = heard.length;

  // LCS table.
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (target[i - 1] === heard[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Walk back to find which target tokens matched, paired with their heard
  // counterparts. We also build a forward map of "next heard token after the
  // last match" so substitutions can be detected.
  const matchedTargetIdxs = new Set<number>();
  const matchedHeardIdxs = new Set<number>();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (target[i - 1] === heard[j - 1]) {
      matchedTargetIdxs.add(i - 1);
      matchedHeardIdxs.add(j - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  // For each unmatched target token, look at the adjacent unmatched heard
  // tokens (between the prior matched heard and the next matched heard) and
  // pick the most similar one as the substitution candidate.
  const result: WordMatch[] = [];
  let heardCursor = 0;
  for (let ti = 0; ti < target.length; ti++) {
    if (matchedTargetIdxs.has(ti)) {
      // Advance heardCursor past this match.
      while (heardCursor < heard.length && (heard[heardCursor] !== target[ti] || matchedHeardIdxs.has(heardCursor) === false)) {
        if (heard[heardCursor] === target[ti] && !matchedHeardIdxs.has(heardCursor)) break;
        heardCursor++;
      }
      // Step past the match.
      if (heardCursor < heard.length) heardCursor++;
      result.push({ target: target[ti], status: "matched" });
    } else {
      // Unmatched target - look ahead in heard tokens until the next matched
      // heard token, gather candidates.
      const candidates: string[] = [];
      let k = heardCursor;
      while (k < heard.length && !matchedHeardIdxs.has(k)) {
        candidates.push(heard[k]);
        k++;
      }
      const sub = pickClosestCandidate(target[ti], candidates);
      if (sub) {
        result.push({ target: target[ti], status: "substituted", heard: sub });
      } else {
        result.push({ target: target[ti], status: "skipped" });
      }
    }
  }
  return result;
}

/** Pick the candidate token most similar to the target. Returns null if none
 *  are close enough. Heuristic: Levenshtein distance ≤ 2 OR shared prefix ≥ 3. */
function pickClosestCandidate(target: string, candidates: string[]): string | null {
  let best: { word: string; dist: number } | null = null;
  for (const cand of candidates) {
    if (!cand) continue;
    if (cand === target) return cand;
    const d = levenshtein(target, cand);
    if (d <= 2 || sharedPrefix(target, cand) >= 3) {
      if (!best || d < best.dist) best = { word: cand, dist: d };
    }
  }
  return best?.word ?? null;
}

function sharedPrefix(a: string, b: string): number {
  let i = 0;
  const max = Math.min(a.length, b.length);
  while (i < max && a[i] === b[i]) i++;
  return i;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev: number[] = new Array(n + 1);
  const curr: number[] = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

// ─── Scoring ───────────────────────────────────────────────────────────────

interface ScoringInputs {
  targetText: string;
  transcript: string;
  targetWpm: number;
  durationSec: number;
  /** Optional telemetry from useTelemetry - adds confidence + fluency signals. */
  telemetry?: {
    pitchStdDev?: number;
    rmsStdDev?: number;
    intraTurnPauseCount?: number;
    fillers?: Record<string, number>;
  };
}

function scoreReading(inputs: ScoringInputs, matches: WordMatch[]) {
  const targetTokens = tokenize(inputs.targetText);
  const heardTokens = tokenize(inputs.transcript);
  const targetWords = targetTokens.length;
  const matchedWords = matches.filter((m) => m.status === "matched").length;
  const skippedWords = matches.filter((m) => m.status === "skipped").length;
  const substitutedWords = matches.filter((m) => m.status === "substituted").length;
  const spokenWords = heardTokens.length;

  // ── Accuracy: % of target words spoken (matched OR substituted; skipped is the loss)
  const accuracyRaw = targetWords > 0 ? 1 - skippedWords / targetWords : 0;
  const accuracy = Math.round(accuracyRaw * 100);

  // ── Clarity: % of words STT confidently recognized as the target
  const clarityRaw = targetWords > 0 ? matchedWords / targetWords : 0;
  const clarity = Math.round(clarityRaw * 100);

  // ── Pace: how close to target WPM. Score = 100 - (|pct_off| * 100), floored.
  const actualWpm = inputs.durationSec > 0 ? (spokenWords / inputs.durationSec) * 60 : 0;
  const wpmRatio = inputs.targetWpm > 0 ? actualWpm / inputs.targetWpm : 0;
  const wpmDeviation = Math.abs(wpmRatio - 1);
  const pace = Math.max(0, Math.round(100 - wpmDeviation * 100));

  // ── Fluency: penalize substitutions + intra-turn pauses + fillers.
  // Start at 100, deduct for each. Capped at 0.
  const subPenalty = targetWords > 0 ? (substitutedWords / targetWords) * 60 : 0;
  const pausePenalty = (inputs.telemetry?.intraTurnPauseCount ?? 0) * 5;
  const fillerCount = inputs.telemetry?.fillers ? Object.values(inputs.telemetry.fillers).reduce((a, b) => a + b, 0) : 0;
  const fillerPenalty = fillerCount * 4;
  const fluency = Math.max(0, Math.round(100 - subPenalty - pausePenalty - fillerPenalty));

  // ── Confidence: pitch std-dev + rms std-dev signal energy/expressiveness.
  // Reasonable speakers have pitchStdDev 18-40 Hz. Below that = monotone.
  const pitchStd = inputs.telemetry?.pitchStdDev ?? 25;
  const pitchScore = Math.min(100, (pitchStd / 30) * 100);
  const rmsStd = inputs.telemetry?.rmsStdDev ?? 0.02;
  const rmsScore = Math.min(100, (rmsStd / 0.04) * 100);
  const confidence = Math.round((pitchScore + rmsScore) / 2);

  return {
    scores: { pace, accuracy, fluency, confidence, clarity },
    stats: {
      targetWords,
      spokenWords,
      matchedWords,
      targetWpm: inputs.targetWpm,
      actualWpm: Math.round(actualWpm * 10) / 10,
      durationSec: inputs.durationSec,
    },
  };
}

// ─── Pronunciation hints (single LLM call) ─────────────────────────────────

const HINT_SYSTEM = `You produce ACTIONABLE pronunciation guides for an English learner who just read a passage aloud. The user's speech-to-text engine misheard certain words.

For each (target_word, heard_word) pair, decide if the substitution suggests a real pronunciation issue (versus a random STT glitch). If yes, produce a guide with FOUR fields:

1. **word** - the target word (verbatim).
2. **heard** - what STT heard (verbatim, or null if not applicable).
3. **ipa** - the standard IPA transcription, e.g. "/θriː/" for "three", "/wɪð/" for "with". Include slashes. If you're not confident in the IPA, omit this field.
4. **plain** - a plain-English mouth-shape instruction the learner can act on. This is the most important field. Use ALL-CAPS for emphasis on which sound to focus on. Examples:
   - three → "TH-ree - place your tongue between your teeth, push air, then say 'ree'"
   - with → "wi-TH - start with 'wi', then place tongue between teeth and push air for the 'th'"
   - very → "V-eh-ree - bite your bottom lip lightly with top teeth, then voice the 'V'"
   - asked → "AHSK-T - say 'ask', then add a quick 'T' at the end (don't drop it)"
   - about → "uh-BOWT - quick 'uh', stress the 'BOWT'"
5. **hint** - one short sentence on what the learner likely did (so they understand WHY it was misheard). e.g. "STT heard 'tree' - the 'th' sound was probably replaced with 't'."

Common pronunciation patterns to watch for:
- 'th' sounds (voiced /ð/ as in "this" / unvoiced /θ/ as in "three") - often replaced with 't', 'd', 'f', 's'
- 'v'/'w' confusion (Slavic, Indian L1 - top teeth on bottom lip vs lips rounded)
- Final consonant clusters dropped ('asked' → 'ast', 'films' → 'fim')
- Schwa/unstressed vowel issues (English uses /ə/ heavily)
- 'l'/'r' confusion (some East Asian L1)
- Word stress in the wrong place ('PHO-to-graph' vs 'pho-TO-graph')

Skip pairs where the substitution is just a random STT glitch (very different words, no plausible pronunciation pattern). Focus only on the ones that point to real practice.

Respond with a JSON array of {word, heard, ipa, plain, hint} objects. AT MOST 5 entries. No prose, no fences.`;

async function buildPronunciationHints(
  matches: WordMatch[],
  userId?: string,
): Promise<PronunciationHint[]> {
  const subs = matches.filter((m): m is WordMatch & { heard: string } =>
    m.status === "substituted" && typeof m.heard === "string",
  );
  // De-duplicate (target → most-recent heard).
  const dedup = new Map<string, string>();
  for (const s of subs) {
    if (!dedup.has(s.target)) dedup.set(s.target, s.heard);
  }
  const candidates = Array.from(dedup.entries()).slice(0, 12);
  if (candidates.length === 0) return [];

  void userId; // userContext could be folded in later; v1 keeps it cheap.

  const userContent = `Here are the (target → heard) pairs:\n${candidates
    .map(([t, h]) => `- "${t}" was heard as "${h}"`)
    .join("\n")}\n\nReturn the JSON array.`;

  const model = await pickCheapModel();
  let raw: string;
  try {
    raw = await callAI([{ role: "user", content: userContent }], HINT_SYSTEM, {
      maxTokens: 600,
      model,
    });
  } catch {
    return []; // Best-effort; absence of hints isn't worth failing the report.
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) return [];
    try { parsed = JSON.parse(match[0]); } catch { return []; }
  }

  if (!Array.isArray(parsed)) return [];
  const hints: PronunciationHint[] = [];
  for (const entry of parsed.slice(0, 5)) {
    if (
      typeof entry !== "object" ||
      entry === null
    ) continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.word !== "string") continue;
    // `plain` is the actionable field - require it; fall back to hint if missing.
    const plain =
      typeof e.plain === "string" && e.plain.trim()
        ? e.plain.slice(0, 180)
        : typeof e.hint === "string"
          ? e.hint.slice(0, 180)
          : null;
    if (!plain) continue;

    hints.push({
      word: e.word,
      heard: typeof e.heard === "string" ? e.heard : null,
      ipa: typeof e.ipa === "string" && e.ipa.trim() ? e.ipa.slice(0, 40) : undefined,
      plain,
      hint:
        typeof e.hint === "string" && e.hint.trim()
          ? e.hint.slice(0, 200)
          : `Try the ${e.word} pronunciation again, focusing on the highlighted sound.`,
    });
  }
  return hints;
}

// ─── Public entry point ────────────────────────────────────────────────────

export async function runReadingAnalyze(args: {
  targetText: string;
  transcript: string;
  targetWpm: number;
  durationSec: number;
  telemetry?: ScoringInputs["telemetry"];
  userId?: string;
}): Promise<ReadingReport> {
  const targetTokens = tokenize(args.targetText);
  const heardTokens = tokenize(args.transcript);
  const matches = diffTokens(targetTokens, heardTokens);
  const { scores, stats } = scoreReading(args, matches);
  const pronunciationHints = await buildPronunciationHints(matches, args.userId);

  // Compose strengths + improvements heuristically - no extra LLM call.
  const strengths: string[] = [];
  const improvements: string[] = [];

  if (scores.accuracy >= 90) strengths.push("Excellent coverage - you read nearly every word.");
  else if (scores.accuracy >= 75) strengths.push("Good coverage - most of the passage came through.");
  if (scores.pace >= 85) strengths.push("Strong pacing - you matched the target speed closely.");
  if (scores.confidence >= 75) strengths.push("Expressive delivery - good pitch and volume variation.");
  if (scores.clarity >= 85) strengths.push("Clear articulation - most words came through cleanly.");

  if (scores.accuracy < 75) {
    improvements.push(
      `Accuracy was ${scores.accuracy}% - slow down a touch and finish each word; some were skipped.`,
    );
  }
  if (scores.pace < 70) {
    if (stats.actualWpm > stats.targetWpm) {
      improvements.push("You read faster than the target. Try a slower pass to land each syllable.");
    } else {
      improvements.push("Your pace fell behind the target. Push the speed up or shrink the gap.");
    }
  }
  if (scores.fluency < 70) {
    improvements.push("Smooth out the delivery - fewer mid-sentence pauses, fewer fillers.");
  }
  if (scores.confidence < 60) {
    improvements.push("Add more vocal expression - vary your volume and pitch for emphasis.");
  }
  if (scores.clarity < 70 && pronunciationHints.length > 0) {
    improvements.push("Several words were misheard - see the pronunciation hints below.");
  }

  // Always at least one item in each.
  if (strengths.length === 0) strengths.push("You completed the reading - that's the hardest part.");
  if (improvements.length === 0) {
    improvements.push("Try a faster passage or higher difficulty level next session.");
  }

  // Compose summary.
  const overall = composeOverall(scores, stats);

  const report: ReadingReport = {
    schemaVersion: 1,
    scores,
    overall,
    strengths: strengths.slice(0, 2) as [string] | [string, string],
    improvements: improvements.slice(0, 2) as [string] | [string, string],
    wordMatches: matches.slice(0, 500),
    pronunciationHints,
    stats,
  };

  return ReadingReportSchema.parse(report);
}

function composeOverall(scores: ReadingReport["scores"], stats: ReadingReport["stats"]): string {
  const overallNum = Math.round(
    (scores.pace + scores.accuracy + scores.fluency + scores.confidence + scores.clarity) / 5,
  );
  const tier =
    overallNum >= 90
      ? "Excellent"
      : overallNum >= 75
        ? "Strong"
        : overallNum >= 60
          ? "Solid"
          : "Worth practicing";
  return `${tier} reading. You spoke ${stats.spokenWords} of ${stats.targetWords} target words at ${stats.actualWpm} WPM (target ${stats.targetWpm}). Overall score: ${overallNum}/100.`;
}
