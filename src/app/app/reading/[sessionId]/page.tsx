// /app/reading/[sessionId]?passage=… - the active reading session.
//
// The user lands here right after picking a passage (we created the
// practice_session row at /app/reading). The teleprompter scrolls; the
// audio recorder captures; on completion (or manual stop) we transcribe
// the recorded clip via /api/transcribe, POST to /end-reading, and bounce
// to the report.
//
// Failure path: if Whisper fails, the recorded clip is already in
// IndexedDB (persisted before the transcribe call). The page surfaces a
// "Retry transcription" button that re-reads the clip and re-tries -
// the user never has to re-read the passage.

"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, StopCircle, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Teleprompter } from "@/components/reading/Teleprompter";
import { useTelemetry } from "@/hooks/useTelemetry";
import { useAudioMeter } from "@/hooks/useAudioMeter";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useTranscribe } from "@/hooks/useTranscribe";
import { getPassage } from "@/lib/reading/passages";
import { audioStorage, readingAudioKey } from "@/lib/audio/storage";
import type { ReadingPassage } from "@/lib/reading/passages";

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

/** Phase of the post-recording pipeline. Drives the Finish-button label. */
type Phase = "idle" | "transcribing" | "analyzing";

export default function ReadingSessionPage({ params }: PageProps) {
  const { sessionId } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const passageId = search.get("passage") ?? "";

  const audio = useAudioMeter();
  const recorder = useAudioRecorder();
  const { transcribe } = useTranscribe();
  const { telemetry, ingestSpeechSegment, ingestUserTurn, setMicOpen } = useTelemetry();

  const [passage, setPassage] = useState<ReadingPassage | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  /** Set when transcription has failed but the clip is in IndexedDB. The
   *  Retry button reads this to know whether to render. */
  const [retryAvailable, setRetryAvailable] = useState(false);

  const sessionStartRef = useRef<number>(Date.now());
  const finalWpmRef = useRef<number>(0);

  useEffect(() => {
    if (!passageId) {
      setMissing(true);
      return;
    }
    const p = getPassage(passageId);
    if (!p) {
      setMissing(true);
      return;
    }
    setPassage(p);
    finalWpmRef.current = p.targetWpm;
  }, [passageId]);

  // Audio meter slaved to the recorder. We start the meter when we start
  // recording (so VAD-derived telemetry - pauses, RMS std-dev, pitch - is
  // captured during the read) and stop it when we stop recording. The shared
  // mic stream is refcounted so both consumers can release independently.
  useEffect(() => {
    if (recorder.recording) {
      void audio.start({ onSpeechEnd: (seg) => ingestSpeechSegment(seg) });
    } else {
      audio.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording]);

  useEffect(() => {
    setMicOpen(recorder.recording);
  }, [recorder.recording, setMicOpen]);

  // Tear down on unmount / page-leave.
  useEffect(() => {
    const tearDown = () => {
      audio.stop();
      try { recorder.cancel(); } catch { /* ignore */ }
    };
    window.addEventListener("pagehide", tearDown);
    window.addEventListener("beforeunload", tearDown);
    return () => {
      window.removeEventListener("pagehide", tearDown);
      window.removeEventListener("beforeunload", tearDown);
      tearDown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPlayingChange(playing: boolean) {
    if (playing) {
      // Capture audio for the whole session. MediaRecorder doesn't have
      // native pause; we accept a small gap if the user pauses+resumes.
      if (recorder.supported && !recorder.recording) {
        void recorder.start().catch((e) => {
          console.warn("[reading] audio recorder failed to start:", e);
        });
      }
    }
    // Pause: keep the recorder running so we end with a single clip across
    // pauses. Stopping the recorder here would split the recording into
    // multiple blobs and we'd lose continuity.
  }

  /**
   * Run the post-recording pipeline against an already-persisted clip.
   * Used both by the happy path (after recorder.stop()) and by the Retry
   * button (which re-reads the clip from IndexedDB).
   */
  async function runPostRecordingPipeline(args: {
    blob: Blob;
    mimeType: string;
    durationMs: number;
  }): Promise<void> {
    if (!passage) return;
    setError(null);
    setRetryAvailable(false);

    // ── Transcribe via Groq Whisper ───────────────────────────────────────
    setPhase("transcribing");
    let transcriptText = "";
    try {
      transcriptText = await transcribe(args.blob, sessionId, args.mimeType);
    } catch (e) {
      console.warn("[reading] transcription failed:", e);
      setError(
        e instanceof Error ? e.message : "Transcription failed.",
      );
      setRetryAvailable(true);
      setPhase("idle");
      return;
    }

    if (transcriptText) {
      ingestUserTurn(transcriptText, 0);
    }

    // ── Analyze + persist ─────────────────────────────────────────────────
    setPhase("analyzing");
    const durationSec = Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000));

    const telemetryPayload = {
      wpm: telemetry.wpm,
      fillers: telemetry.fillers,
      pauses: telemetry.intraTurnPauses.map((p) => ({ atMs: p.atMs, durationMs: p.durationMs })),
      durationSec,
      userSpeakingMs: Math.round(telemetry.speakingMs),
      voiceActivityRatio: telemetry.voiceActivityRatio,
      intraTurnPauseCount: telemetry.intraTurnPauses.length,
      pitchHz: telemetry.pitchHz,
      pitchStdDev: telemetry.pitchStdDev,
      rmsStdDev: telemetry.rmsStdDev,
      hedges: telemetry.hedges,
      repeatedWords: telemetry.repeatedWords,
      selfCorrections: telemetry.selfCorrections,
      vocabUniqueRatio: telemetry.vocabUniqueRatio,
      totalWords: telemetry.totalWords,
    };

    try {
      const res = await fetch(`/api/sessions/${sessionId}/end-reading`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passageId: passage.id,
          transcript: transcriptText,
          targetWpm: finalWpmRef.current,
          durationSec,
          telemetry: telemetryPayload,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `End-session failed (${res.status})`);
      }
      router.push(`/app/reading/${sessionId}/report`);
    } catch (e) {
      console.error("Failed to end reading session", e);
      setError(e instanceof Error ? e.message : "Couldn't finish the session.");
      // The clip is still in IndexedDB and we have the transcript - the
      // retry path here is "Try again" on the analyze step. We surface that
      // through the same retry button (which will re-transcribe + re-analyze
      // from scratch - slightly wasteful but simple and correct).
      setRetryAvailable(true);
      setPhase("idle");
    }
  }

  async function finishAndSubmit() {
    if (!passage || phase !== "idle") return;

    audio.stop();

    // Stop the recorder and persist the clip BEFORE transcribing so a
    // Groq failure doesn't lose the audio. The retry path below reads
    // back from IndexedDB.
    let clip: { blob: Blob; mimeType: string; durationMs: number } | null = null;
    try {
      const stopped = await recorder.stop();
      if (stopped) {
        clip = stopped;
        const storage = audioStorage();
        if (storage.available()) {
          await storage.save(readingAudioKey(sessionId), {
            blob: stopped.blob,
            mimeType: stopped.mimeType,
            createdAt: Date.now(),
            durationMs: stopped.durationMs,
          });
        }
      }
    } catch (e) {
      console.warn("[reading] failed to persist audio:", e);
    }

    if (!clip) {
      setError("No audio captured. Try recording again.");
      return;
    }

    await runPostRecordingPipeline(clip);
  }

  /**
   * Re-read the clip from IndexedDB and re-run transcribe + analyze.
   * Triggered by the "Retry transcription" button after a Whisper failure.
   */
  async function retryTranscription() {
    if (phase !== "idle") return;
    const storage = audioStorage();
    if (!storage.available()) {
      setError("Local storage isn't available; can't retry.");
      return;
    }
    const stored = await storage.load(readingAudioKey(sessionId)).catch(() => null);
    if (!stored) {
      setError("Recorded clip not found. Try reading again.");
      setRetryAvailable(false);
      return;
    }
    await runPostRecordingPipeline({
      blob: stored.blob,
      mimeType: stored.mimeType,
      durationMs: stored.durationMs ?? 0,
    });
  }

  if (missing) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <p>Passage not found.</p>
        <Button onClick={() => router.push("/app/reading")}>Back to passages</Button>
      </main>
    );
  }

  if (!passage) {
    return <main className="m-auto px-4 text-sm text-[var(--color-mute)]">Loading…</main>;
  }

  const busy = phase !== "idle";
  const buttonLabel =
    phase === "transcribing" ? "Transcribing…"
      : phase === "analyzing" ? "Analyzing…"
        : "Finish";

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <button
          onClick={() => router.push("/app/reading")}
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Back</span>
        </button>
        <div className="flex items-center gap-2">
          <Badge tone="coral">{passage.title}</Badge>
        </div>
        <Button variant="danger" size="sm" onClick={finishAndSubmit} disabled={busy}>
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <StopCircle className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">{buttonLabel}</span>
        </Button>
      </header>

      <Teleprompter
        text={passage.text}
        initialWpm={passage.targetWpm}
        onComplete={() => {
          // When the teleprompter scrolls past the end, auto-submit.
          void finishAndSubmit();
        }}
        onPlayingChange={onPlayingChange}
      />

      {!recorder.supported && (
        <div className="rounded-xl border border-[var(--color-warn)]/30 bg-[color-mix(in_oklab,var(--color-warn),white_88%)] px-3 py-2 text-sm text-[var(--color-ink-2)]">
          Audio recording isn&apos;t supported in this browser. Please open
          in a recent Chrome, Edge, Firefox, or Safari.
        </div>
      )}

      {error && (
        <div className="flex flex-col gap-2 rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-3 py-2 text-sm text-[var(--color-bad)]">
          <span>{error}</span>
          {retryAvailable && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => void retryTranscription()}
              disabled={busy}
              className="self-start"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry transcription
            </Button>
          )}
        </div>
      )}
    </main>
  );
}
