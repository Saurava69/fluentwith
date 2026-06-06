// Pure, dependency-free telemetry helpers. Run in both browser and Node.

export interface FillerPattern {
  word: string;
  rx: RegExp;
}

export const FILLER_PATTERNS: FillerPattern[] = [
  { word: "um", rx: /\b(um+|uhm+|umm+)\b/gi },
  { word: "uh", rx: /\buh+\b/gi },
  { word: "like", rx: /\blike\b/gi },
  { word: "basically", rx: /\bbasically\b/gi },
  { word: "you know", rx: /\byou know\b/gi },
  { word: "actually", rx: /\bactually\b/gi },
  { word: "literally", rx: /\bliterally\b/gi },
  { word: "sort of", rx: /\bsort of\b/gi },
  { word: "kind of", rx: /\bkind of\b/gi },
  { word: "i mean", rx: /\bi mean\b/gi },
];

export function countFillers(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { word, rx } of FILLER_PATTERNS) {
    const matches = text.match(rx);
    if (matches && matches.length > 0) out[word] = (out[word] || 0) + matches.length;
  }
  return out;
}

export function totalFillers(counts: Record<string, number>): number {
  let sum = 0;
  for (const k in counts) sum += counts[k];
  return sum;
}

export function mergeFillers(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const k in b) out[k] = (out[k] || 0) + b[k];
  return out;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function computeWPM(words: number, durationMs: number): number {
  if (durationMs < 1000) return 0;
  return Math.round((words / durationMs) * 60_000);
}

/**
 * Detect pauses from a sorted list of word-end timestamps (epoch ms).
 * A pause is any gap larger than `thresholdMs` between consecutive words.
 */
export function detectPauses(
  timestamps: number[],
  thresholdMs = 1500,
): { atMs: number; durationMs: number }[] {
  const pauses: { atMs: number; durationMs: number }[] = [];
  for (let i = 1; i < timestamps.length; i++) {
    const gap = timestamps[i] - timestamps[i - 1];
    if (gap >= thresholdMs) {
      pauses.push({ atMs: timestamps[i - 1], durationMs: gap });
    }
  }
  return pauses;
}

export function topFillers(counts: Record<string, number>, n = 3): { word: string; count: number }[] {
  return Object.entries(counts)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, n);
}
