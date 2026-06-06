"use client";

// useAudioMeter - runs in parallel with Web Speech API.
//
// Owns: the user's mic MediaStream + a WebAudio graph that frame-by-frame
// computes RMS energy and fundamental-frequency (pitch) estimates. From those,
// we run voice-activity detection (VAD) with hysteresis and emit:
//
//   - speech-start  (the mic just started picking up the user's voice)
//   - speech-end    (the user just stopped speaking; carries duration)
//   - frame         (every ~50 ms while listening: { rms, pitch })
//
// The hook is intentionally separate from useSpeech so the two run on the
// same MediaStream without fighting each other. Web Speech API uses its own
// black-box mic capture, so we open a parallel one - the OS multiplexes.

import { useCallback, useEffect, useRef, useState } from "react";
import { acquireSharedMicStream } from "@/lib/audio/sharedMicStream";

export interface AudioFrame {
  /** Epoch ms (Date.now-equivalent). */
  at: number;
  /** Root-mean-square energy of the frame, 0..1-ish (depends on mic gain). */
  rms: number;
  /** Estimated fundamental frequency in Hz, or null if no clear pitch. */
  pitch: number | null;
}

export interface SpeechSegment {
  /** Epoch ms. */
  startedAt: number;
  /** Epoch ms. */
  endedAt: number;
  /** ms - endedAt - startedAt. */
  durationMs: number;
  /** Mean RMS during the segment. */
  meanRms: number;
  /** Mean pitch (Hz) over voiced frames in the segment. */
  meanPitch: number;
  /** Std-dev of pitch (Hz) - 0 = monotone. */
  pitchStdDev: number;
  /** Std-dev of RMS - 0 = flat-volume. */
  rmsStdDev: number;
}

export interface AudioEvents {
  onSpeechStart?: (atMs: number) => void;
  onSpeechEnd?: (segment: SpeechSegment) => void;
  onFrame?: (frame: AudioFrame) => void;
}

interface UseAudioMeterApi {
  /** True once the mic permission is granted and the graph is running. */
  active: boolean;
  /** Most recent frame, for live UI (RMS bar, pitch readout). */
  lastFrame: AudioFrame | null;
  /** True for the duration of a detected speech segment. */
  isVoiced: boolean;
  /** Sum of all completed speech-segment durations. Honest "speaking time". */
  totalSpeakingMs: number;
  start: (events?: AudioEvents) => Promise<void>;
  stop: () => void;
}

// ─── VAD tuning ─────────────────────────────────────────────────────────────
// Chosen to be permissive - it's worse to miss a quiet syllable than to
// over-count a half-second of breath as speech.
const FRAME_SIZE = 2048;
const RMS_THRESHOLD_ENTER = 0.012; // start voiced when RMS crosses up
const RMS_THRESHOLD_EXIT = 0.008; // exit voiced when RMS falls below
const ENTER_FRAMES = 2; // ~40 ms of energy before we call it speech
const EXIT_FRAMES = 12; // ~250 ms of silence before we end the segment
const PITCH_MIN_HZ = 70;
const PITCH_MAX_HZ = 500;

export function useAudioMeter(): UseAudioMeterApi {
  const [active, setActive] = useState(false);
  const [lastFrame, setLastFrame] = useState<AudioFrame | null>(null);
  const [isVoiced, setIsVoiced] = useState(false);
  const [totalSpeakingMs, setTotalSpeakingMs] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const eventsRef = useRef<AudioEvents>({});
  /** Set by stop() to short-circuit an in-flight start() if the user navigated
   *  away during the getUserMedia permission/init wait. */
  const cancelStartRef = useRef(false);
  /** Release fn from the shared-stream singleton. Calling it decrements the
   *  refcount; the actual mic closes only when the last consumer releases. */
  const releaseStreamRef = useRef<(() => void) | null>(null);

  // Per-segment accumulators.
  const segmentRef = useRef<{
    startedAt: number;
    rmsSum: number;
    rmsSqSum: number;
    pitchSum: number;
    pitchSqSum: number;
    voicedFrames: number;
    totalFrames: number;
  } | null>(null);

  // Hysteresis counters (frames above/below threshold, debounced).
  const aboveCountRef = useRef(0);
  const belowCountRef = useRef(0);

  const stop = useCallback(() => {
    // If a start() is in flight, signal it to discard any tracks it acquires.
    cancelStartRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceRef.current) {
      try { sourceRef.current.disconnect(); } catch { /* ignore */ }
      sourceRef.current = null;
    }
    if (analyserRef.current) {
      try { analyserRef.current.disconnect(); } catch { /* ignore */ }
      analyserRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => undefined);
      ctxRef.current = null;
    }
    // Release our share of the shared stream - the singleton tears it down
    // when no one else is using it. Don't stop tracks ourselves; another
    // consumer may still need them.
    if (releaseStreamRef.current) {
      try { releaseStreamRef.current(); } catch { /* ignore */ }
      releaseStreamRef.current = null;
    }
    streamRef.current = null;
    segmentRef.current = null;
    aboveCountRef.current = 0;
    belowCountRef.current = 0;
    setActive(false);
    setIsVoiced(false);
    setLastFrame(null);
  }, []);

  const start = useCallback(async (events: AudioEvents = {}) => {
    if (active || streamRef.current) return;
    cancelStartRef.current = false;
    eventsRef.current = events;

    // Acquire from the shared mic singleton instead of opening a fresh stream.
    // This means the recorder + meter share the same MediaStream and AEC
    // pipeline, eliminating the multi-stream echo problem.
    const { stream, release } = await acquireSharedMicStream();

    // If the component already unmounted while we were awaiting permission,
    // release immediately and bail.
    if (cancelStartRef.current) {
      release();
      cancelStartRef.current = false;
      return;
    }
    streamRef.current = stream;
    releaseStreamRef.current = release;

    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    ctxRef.current = ctx;

    const source = ctx.createMediaStreamSource(stream);
    sourceRef.current = source;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = FRAME_SIZE;
    analyser.smoothingTimeConstant = 0.0;
    analyserRef.current = analyser;
    source.connect(analyser);

    const timeData = new Float32Array(analyser.fftSize);
    setActive(true);

    const tick = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getFloatTimeDomainData(timeData);
      const now = Date.now();

      // RMS - average of squared samples → sqrt.
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) sumSq += timeData[i] * timeData[i];
      const rms = Math.sqrt(sumSq / timeData.length);

      // Pitch - only attempt when there's energy; saves CPU.
      let pitch: number | null = null;
      if (rms > RMS_THRESHOLD_EXIT) {
        pitch = estimatePitch(timeData, ctx.sampleRate);
      }

      const frame: AudioFrame = { at: now, rms, pitch };
      setLastFrame(frame);
      eventsRef.current.onFrame?.(frame);

      // ── Hysteresis VAD ────────────────────────────────────────────────────
      if (rms >= RMS_THRESHOLD_ENTER) {
        aboveCountRef.current++;
        belowCountRef.current = 0;
      } else if (rms <= RMS_THRESHOLD_EXIT) {
        belowCountRef.current++;
        aboveCountRef.current = 0;
      }

      const seg = segmentRef.current;
      if (!seg && aboveCountRef.current >= ENTER_FRAMES) {
        // Speech start. Backdate to the first frame above threshold.
        const startedAt = now - ENTER_FRAMES * 16; // approx, used only as label
        segmentRef.current = {
          startedAt,
          rmsSum: 0,
          rmsSqSum: 0,
          pitchSum: 0,
          pitchSqSum: 0,
          voicedFrames: 0,
          totalFrames: 0,
        };
        setIsVoiced(true);
        eventsRef.current.onSpeechStart?.(startedAt);
      }

      if (seg) {
        seg.totalFrames++;
        seg.rmsSum += rms;
        seg.rmsSqSum += rms * rms;
        if (pitch !== null && pitch > 0) {
          seg.voicedFrames++;
          seg.pitchSum += pitch;
          seg.pitchSqSum += pitch * pitch;
        }

        if (belowCountRef.current >= EXIT_FRAMES) {
          // Speech end - emit segment summary.
          const endedAt = now;
          const durationMs = endedAt - seg.startedAt;
          const meanRms = seg.totalFrames ? seg.rmsSum / seg.totalFrames : 0;
          const rmsVar = seg.totalFrames ? seg.rmsSqSum / seg.totalFrames - meanRms * meanRms : 0;
          const meanPitch = seg.voicedFrames ? seg.pitchSum / seg.voicedFrames : 0;
          const pitchVar = seg.voicedFrames
            ? Math.max(0, seg.pitchSqSum / seg.voicedFrames - meanPitch * meanPitch)
            : 0;

          const segment: SpeechSegment = {
            startedAt: seg.startedAt,
            endedAt,
            durationMs,
            meanRms,
            meanPitch,
            pitchStdDev: Math.sqrt(pitchVar),
            rmsStdDev: Math.sqrt(Math.max(0, rmsVar)),
          };

          // Discard segments shorter than 150 ms - those are usually mouth
          // clicks or background blips.
          if (durationMs >= 150) {
            setTotalSpeakingMs((prev) => prev + durationMs);
            eventsRef.current.onSpeechEnd?.(segment);
          }

          segmentRef.current = null;
          setIsVoiced(false);
          aboveCountRef.current = 0;
          belowCountRef.current = 0;
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [active]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return { active, lastFrame, isVoiced, totalSpeakingMs, start, stop };
}

// ─── Pitch estimation via autocorrelation ───────────────────────────────────
//
// Time-domain autocorrelation. Cheap, ~O(n × period_range), runs in the audio
// thread without dependencies. Good enough for monotone-vs-varied detection.
// Source: classic AC pitch detector, with a parabolic peak refinement.

function estimatePitch(buf: Float32Array, sampleRate: number): number | null {
  const minPeriod = Math.floor(sampleRate / PITCH_MAX_HZ);
  const maxPeriod = Math.floor(sampleRate / PITCH_MIN_HZ);

  // Bail if the buffer is too quiet or saturated.
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
  const rms = Math.sqrt(sumSq / buf.length);
  if (rms < 0.01) return null;

  // Find best correlation lag.
  let bestPeriod = -1;
  let bestCorr = 0;
  let lastCorr = 0;
  let foundPeak = false;

  for (let period = minPeriod; period <= maxPeriod; period++) {
    let corr = 0;
    for (let i = 0; i < buf.length - period; i++) {
      corr += buf[i] * buf[i + period];
    }
    corr /= buf.length - period;

    if (corr > 0.9 * bestCorr && corr > 0.05) {
      if (corr > bestCorr) {
        bestCorr = corr;
        bestPeriod = period;
      }
      foundPeak = true;
    } else if (foundPeak) {
      // We're past the peak - stop early.
      break;
    }
    lastCorr = corr;
    void lastCorr;
  }

  if (bestPeriod < 0 || bestCorr < 0.05) return null;

  // Parabolic interpolation for sub-sample precision.
  // (skipped here for simplicity; integer period is fine at our resolution)

  return sampleRate / bestPeriod;
}
