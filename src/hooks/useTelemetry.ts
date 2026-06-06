"use client";

// Live telemetry — fed by useAudioMeter (real VAD) and the user's submitted
// turn text. Replaces the previous synthesized-timestamp approach.
//
// What's measured (honestly, from audio):
//   - speakingMs            ms the user actually voiced audio (from VAD)
//   - voiceActivityRatio    speakingMs / micOpenMs
//   - intraTurnPauses       silences ≥ 800 ms WITHIN a single turn (mid-thought)
//   - wpm                   words / speakingMs · 60_000 — uses real speaking time
//   - pitchHz / pitchStdDev mean and variance of fundamental frequency (monotone)
//   - rmsStdDev             volume variance (energy / engagement)
//
// Plus text-based:
//   - fillers               regex tally (Chrome strips most; we surface this caveat)
//   - hedges                tally of "i think / maybe / kind of / probably / ..."
//   - repeatedWords         doubled-word count ("I I", "the the")
//   - selfCorrections       count of "I mean", "sorry", "let me", "wait,?"
//   - vocabUniqueRatio      type-token ratio across all user turns
//
// Pauses are intra-turn only — mid-utterance hesitation, the real "thinking
// in English" signal. Inter-turn (response latency) was removed when we
// switched to push-to-talk recording.

import { useCallback, useRef, useState } from "react";
import {
  countFillers,
  computeWPM,
  mergeFillers,
  totalFillers,
} from "@/lib/telemetry/analyzer";
import type { SpeechSegment } from "./useAudioMeter";

export interface PauseEvent {
  /** Epoch ms — start of the silence. */
  atMs: number;
  /** ms — duration of the silence. */
  durationMs: number;
  /** "intra" = inside one turn (the user paused mid-thought). */
  kind: "intra";
  /** Index of the user turn this pause is associated with. */
  turnIndex: number;
}

export interface LiveTelemetry {
  // ── Text-derived ────────────────────────────────────────────────────────
  fillers: Record<string, number>;
  fillerTotal: number;
  hedges: Record<string, number>;
  hedgeTotal: number;
  repeatedWords: number;
  selfCorrections: number;
  vocabUniqueRatio: number; // 0..1, type-token ratio
  totalWords: number;
  // ── Audio-derived ───────────────────────────────────────────────────────
  speakingMs: number;
  voiceActivityRatio: number; // speakingMs / micOpenMs
  micOpenMs: number;
  wpm: number; // uses real speakingMs
  intraTurnPauses: PauseEvent[];
  lastIntraPauseMs: number;
  pitchHz: number; // mean pitch across voiced frames
  pitchStdDev: number; // 0 = monotone; ~30+ Hz = expressive
  rmsStdDev: number; // volume variance
}

const EMPTY: LiveTelemetry = {
  fillers: {},
  fillerTotal: 0,
  hedges: {},
  hedgeTotal: 0,
  repeatedWords: 0,
  selfCorrections: 0,
  vocabUniqueRatio: 0,
  totalWords: 0,
  speakingMs: 0,
  voiceActivityRatio: 0,
  micOpenMs: 0,
  wpm: 0,
  intraTurnPauses: [],
  lastIntraPauseMs: 0,
  pitchHz: 0,
  pitchStdDev: 0,
  rmsStdDev: 0,
};

const HEDGE_PATTERNS: { word: string; rx: RegExp }[] = [
  { word: "i think", rx: /\bi think\b/gi },
  { word: "maybe", rx: /\bmaybe\b/gi },
  { word: "i guess", rx: /\bi guess\b/gi },
  { word: "probably", rx: /\bprobably\b/gi },
  { word: "i'm not sure", rx: /\bi'?m not sure\b/gi },
  { word: "kind of", rx: /\bkind of\b/gi },
  { word: "sort of", rx: /\bsort of\b/gi },
];

const SELF_CORRECT_PATTERNS = [
  /\bi mean\b/gi,
  /\bsorry,?\b/gi,
  /\blet me (rephrase|try again|start over)\b/gi,
  /\bwait,?\s/gi,
];

function countHedges(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { word, rx } of HEDGE_PATTERNS) {
    const m = text.match(rx);
    if (m) out[word] = (out[word] || 0) + m.length;
  }
  return out;
}

function countRepeatedWords(text: string): number {
  // Doubled words like "I I", "the the". Case-insensitive, word-boundary.
  const matches = text.match(/\b(\w+)\s+\1\b/gi);
  return matches ? matches.length : 0;
}

function countSelfCorrections(text: string): number {
  let n = 0;
  for (const rx of SELF_CORRECT_PATTERNS) {
    const m = text.match(rx);
    if (m) n += m.length;
  }
  return n;
}

interface TextStats {
  words: number;
  unique: Set<string>;
  fillers: Record<string, number>;
  hedges: Record<string, number>;
  repeatedWords: number;
  selfCorrections: number;
}

const EMPTY_TEXT_STATS: TextStats = {
  words: 0,
  unique: new Set<string>(),
  fillers: {},
  hedges: {},
  repeatedWords: 0,
  selfCorrections: 0,
};

interface UseTelemetryApi {
  telemetry: LiveTelemetry;
  /** Call from useAudioMeter's onSpeechEnd. */
  ingestSpeechSegment: (seg: SpeechSegment) => void;
  /** Called when the user submits a finalized turn (text). */
  ingestUserTurn: (text: string, turnIndex: number) => void;
  /** Called when the mic is open vs closed; we tally micOpenMs continuously. */
  setMicOpen: (open: boolean) => void;
  reset: () => void;
}

export function useTelemetry(): UseTelemetryApi {
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(EMPTY);

  // Refs hold the source-of-truth state; setTelemetry mirrors it.
  const segmentsRef = useRef<SpeechSegment[]>([]);
  const turnTextStatsRef = useRef<TextStats>({ ...EMPTY_TEXT_STATS, unique: new Set<string>() });
  const intraTurnPausesRef = useRef<PauseEvent[]>([]);
  const turnSegmentsRef = useRef<SpeechSegment[]>([]); // segments since the start of the current user turn
  const userTurnIndexRef = useRef<number>(0);

  // micOpenMs is tallied via timestamps because the mic can be opened/closed
  // many times per turn (TTS pauses recognition, then resumes).
  const micOpenedAtRef = useRef<number | null>(null);
  const micOpenAccumRef = useRef<number>(0);

  const recompute = useCallback(() => {
    const segments = segmentsRef.current;
    const speakingMs = segments.reduce((s, x) => s + x.durationMs, 0);
    const totalWords = turnTextStatsRef.current.words;
    const wpm = computeWPM(totalWords, speakingMs);

    // Voiced-frame-weighted pitch + rms across all segments.
    let pitchSum = 0;
    let pitchCount = 0;
    let pitchSqSum = 0;
    let rmsSum = 0;
    let rmsSqSum = 0;
    for (const seg of segments) {
      if (seg.meanPitch > 0) {
        pitchSum += seg.meanPitch;
        pitchSqSum += seg.meanPitch * seg.meanPitch;
        pitchCount++;
      }
      rmsSum += seg.meanRms;
      rmsSqSum += seg.meanRms * seg.meanRms;
    }
    const pitchHz = pitchCount > 0 ? pitchSum / pitchCount : 0;
    const pitchVar = pitchCount > 0 ? Math.max(0, pitchSqSum / pitchCount - pitchHz * pitchHz) : 0;
    const rmsMean = segments.length > 0 ? rmsSum / segments.length : 0;
    const rmsVar =
      segments.length > 0 ? Math.max(0, rmsSqSum / segments.length - rmsMean * rmsMean) : 0;

    // Mic open time (rolling — add the current open span if mic is currently on).
    let micOpenMs = micOpenAccumRef.current;
    if (micOpenedAtRef.current !== null) {
      micOpenMs += Date.now() - micOpenedAtRef.current;
    }
    const voiceActivityRatio = micOpenMs > 0 ? Math.min(1, speakingMs / micOpenMs) : 0;

    const ts = turnTextStatsRef.current;
    const vocabUniqueRatio = ts.words > 0 ? ts.unique.size / ts.words : 0;
    const intraTurnPauses = intraTurnPausesRef.current;
    const lastIntraPauseMs = intraTurnPauses.length
      ? intraTurnPauses[intraTurnPauses.length - 1].durationMs
      : 0;

    setTelemetry({
      fillers: ts.fillers,
      fillerTotal: totalFillers(ts.fillers),
      hedges: ts.hedges,
      hedgeTotal: totalFillers(ts.hedges),
      repeatedWords: ts.repeatedWords,
      selfCorrections: ts.selfCorrections,
      vocabUniqueRatio,
      totalWords,
      speakingMs,
      voiceActivityRatio,
      micOpenMs,
      wpm,
      intraTurnPauses,
      lastIntraPauseMs,
      pitchHz,
      pitchStdDev: Math.sqrt(pitchVar),
      rmsStdDev: Math.sqrt(rmsVar),
    });
  }, []);

  const ingestSpeechSegment = useCallback(
    (seg: SpeechSegment) => {
      segmentsRef.current.push(seg);

      // Intra-turn pause: gap between this segment and the previous one
      // within the same user turn. Inter-turn (response latency) is no
      // longer measured — the mic only records while the user is speaking,
      // so we can't see the gap from "AI ended" to "user started".
      if (turnSegmentsRef.current.length > 0) {
        const prev = turnSegmentsRef.current[turnSegmentsRef.current.length - 1];
        const gap = seg.startedAt - prev.endedAt;
        if (gap >= 800) {
          intraTurnPausesRef.current.push({
            atMs: prev.endedAt,
            durationMs: gap,
            kind: "intra",
            turnIndex: userTurnIndexRef.current,
          });
        }
      }
      turnSegmentsRef.current.push(seg);
      recompute();
    },
    [recompute],
  );

  const ingestUserTurn = useCallback(
    (text: string, turnIndex: number) => {
      const cleaned = text.toLowerCase();
      const wordsArr = cleaned.split(/\s+/).filter(Boolean);
      const ts = turnTextStatsRef.current;
      ts.words += wordsArr.length;
      for (const w of wordsArr) ts.unique.add(w.replace(/[^a-z']/g, ""));
      ts.fillers = mergeFillers(ts.fillers, countFillers(text));
      ts.hedges = mergeFillers(ts.hedges, countHedges(text));
      ts.repeatedWords += countRepeatedWords(text);
      ts.selfCorrections += countSelfCorrections(text);

      // Rotate turn segment buffer for the next user turn.
      turnSegmentsRef.current = [];
      userTurnIndexRef.current = turnIndex + 1;
      recompute();
    },
    [recompute],
  );

  const setMicOpen = useCallback(
    (open: boolean) => {
      if (open && micOpenedAtRef.current === null) {
        micOpenedAtRef.current = Date.now();
      } else if (!open && micOpenedAtRef.current !== null) {
        micOpenAccumRef.current += Date.now() - micOpenedAtRef.current;
        micOpenedAtRef.current = null;
      }
      recompute();
    },
    [recompute],
  );

  const reset = useCallback(() => {
    segmentsRef.current = [];
    turnTextStatsRef.current = { ...EMPTY_TEXT_STATS, unique: new Set<string>() };
    intraTurnPausesRef.current = [];
    turnSegmentsRef.current = [];
    userTurnIndexRef.current = 0;
    micOpenedAtRef.current = null;
    micOpenAccumRef.current = 0;
    setTelemetry(EMPTY);
  }, []);

  return { telemetry, ingestSpeechSegment, ingestUserTurn, setMicOpen, reset };
}
