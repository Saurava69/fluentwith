"use client";

// useAudioRecorder - captures the user's microphone to a single Blob.
//
// Uses the shared mic singleton (lib/audio/sharedMicStream) so the recorder
// and the audio meter operate on the SAME MediaStream and the SAME echo-
// cancellation pipeline. Opening parallel streams produces audible echo /
// triple-tracking, which is the bug this hook was originally exhibiting.
//
// Web Speech API still opens its own mic - that's unavoidable and harmless
// because Web Speech doesn't pipe audio back through speakers.
//
// Lifecycle:
//   const rec = useAudioRecorder();
//   await rec.start();   // requests mic permission if needed
//   ...
//   const clip = await rec.stop(); // returns the Blob + duration

import { useCallback, useEffect, useRef, useState } from "react";
import { acquireSharedMicStream } from "@/lib/audio/sharedMicStream";

export interface RecordedClip {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Wall-clock (Date.now) at recorder.start() - used by callers that need
   *  per-turn timestamps for telemetry / logging. */
  startedAtMs: number;
  /** Wall-clock (Date.now) at recorder.stop() resolution. */
  endedAtMs: number;
}

interface UseAudioRecorderApi {
  /** True once getUserMedia + MediaRecorder are wired up. */
  active: boolean;
  /** True between start() and stop(). */
  recording: boolean;
  /** Indicates whether MediaRecorder API is even available in this browser. */
  supported: boolean;
  start: () => Promise<void>;
  stop: () => Promise<RecordedClip | null>;
  /** Force-cancel without producing a clip (e.g. user navigates away). */
  cancel: () => void;
}

/** Pick the best mime type the browser can record. WebM/Opus is widely
 *  supported in Chrome/Edge/Firefox; Safari may need MP4. */
function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/mpeg",
  ];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return undefined;
}

export function useAudioRecorder(): UseAudioRecorderApi {
  const [active, setActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [supported, setSupported] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const mimeTypeRef = useRef<string>("audio/webm");
  /** Release fn from the shared-stream singleton. */
  const releaseStreamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setSupported(typeof MediaRecorder !== "undefined" && pickMimeType() !== undefined);
  }, []);

  const cleanup = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch { /* ignore */ }
    }
    recorderRef.current = null;
    // Release our share of the shared stream - we DON'T stop tracks here
    // because another consumer (the audio meter) may still be using them.
    if (releaseStreamRef.current) {
      try { releaseStreamRef.current(); } catch { /* ignore */ }
      releaseStreamRef.current = null;
    }
    chunksRef.current = [];
    setRecording(false);
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    if (!supported) return;
    if (recording) return;
    const mime = pickMimeType();
    if (!mime) return;

    const { stream, release } = await acquireSharedMicStream();
    releaseStreamRef.current = release;
    mimeTypeRef.current = mime;

    const rec = new MediaRecorder(stream, { mimeType: mime });
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    // No timeslice - let MediaRecorder emit ONE complete chunk on stop().
    // Passing `1000` here splits the recording into 1s chunks, each carrying
    // its own WebM/Opus header. Concatenating those with new Blob([...]) yields
    // a container with repeated headers/cluster offsets, which the browser
    // decoder can render as overlapping (echo-y) audio during initial buffering
    // - exactly the "echoes while it's loading the chunks, sounds fine after"
    // bug we kept hitting in the playback panel.
    rec.start();
    recorderRef.current = rec;
    startedAtRef.current = Date.now();
    setRecording(true);
    setActive(true);
  }, [recording, supported]);

  const stop = useCallback(async (): Promise<RecordedClip | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") {
      cleanup();
      return null;
    }

    const result = await new Promise<RecordedClip | null>((resolve) => {
      rec.onstop = () => {
        const chunks = chunksRef.current;
        if (chunks.length === 0) {
          resolve(null);
          return;
        }
        const blob = new Blob(chunks, { type: mimeTypeRef.current });
        const endedAtMs = Date.now();
        const startedAtMs = startedAtRef.current;
        const durationMs = endedAtMs - startedAtMs;
        resolve({ blob, mimeType: mimeTypeRef.current, durationMs, startedAtMs, endedAtMs });
      };
      try { rec.stop(); } catch { resolve(null); }
    });

    cleanup();
    return result;
  }, [cleanup]);

  const cancel = useCallback(() => {
    cleanup();
  }, [cleanup]);

  // Tear down on unmount.
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return { active, recording, supported, start, stop, cancel };
}
