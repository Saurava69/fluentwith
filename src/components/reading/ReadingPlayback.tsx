"use client";

// Reading-report playback panel.
//
// Two side-by-side cards:
//   - Hear yourself  → loads the recorded blob from local AudioStorage and
//                       renders a native <audio controls> element so the
//                       user gets a real progress bar + volume slider.
//   - Correct version → browser SpeechSynthesis reading the target passage
//                       at the target WPM.
//
// Native <audio controls> is more reliable than custom buttons across
// browsers - Safari especially is picky about blob playback unless it's
// driven by a real media element.

import { useEffect, useRef, useState } from "react";
import { Loader2, Play, Square, Volume2 } from "lucide-react";
import { audioStorage, readingAudioKey, type StoredAudio } from "@/lib/audio/storage";

interface Props {
  sessionId: string;
  /** The target passage text (full, with newlines). */
  targetText: string;
  /** Target WPM - used to pick a TTS rate that matches. */
  targetWpm: number;
}

const AVG_WPM_AT_RATE_1 = 175; // browser TTS at rate=1 ≈ 175 wpm. Empirically OK.

type ClipState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "ready"; url: string; clip: StoredAudio };

export function ReadingPlayback({ sessionId, targetText, targetWpm }: Props) {
  const [clipState, setClipState] = useState<ClipState>({ kind: "loading" });

  const [ttsSupported, setTtsSupported] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const ttsVoiceRef = useRef<SpeechSynthesisVoice | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);

  // ── Load user clip on mount ─────────────────────────────────────────────
  // Build the blob URL and stash it in state. The <audio> element binds to
  // it via the `src` prop - so the URL exists BEFORE the element mounts.
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    const storage = audioStorage();
    if (!storage.available()) {
      setClipState({ kind: "missing" });
      return;
    }

    void storage
      .load(readingAudioKey(sessionId))
      .then((c) => {
        if (cancelled) return;
        if (!c) {
          setClipState({ kind: "missing" });
          return;
        }
        const url = URL.createObjectURL(c.blob);
        createdUrl = url;
        setClipState({ kind: "ready", url, clip: c });
      })
      .catch((e) => {
        console.warn("[playback] storage.load failed:", e);
        setClipState({ kind: "missing" });
      });

    return () => {
      cancelled = true;
      // Revoke the URL we created in this run, if any. Don't read from
      // clipState here - closure would be stale.
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [sessionId]);

  // ── TTS setup ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    setTtsSupported(true);
    function pickVoice() {
      const voices = window.speechSynthesis.getVoices();
      ttsVoiceRef.current =
        voices.find((v) => /Google US English/i.test(v.name)) ||
        voices.find((v) => /Samantha|Karen|Daniel/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en-US")) ||
        voices.find((v) => v.lang.startsWith("en-")) ||
        null;
    }
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
    return () => {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  // ── Mutual exclusivity: starting one stops the other ────────────────────
  function stopUserAudio() {
    const a = audioElRef.current;
    if (a && !a.paused) {
      a.pause();
      a.currentTime = 0;
    }
  }
  function stopTts() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    setTtsPlaying(false);
  }

  function toggleTts() {
    if (!ttsSupported) return;
    if (ttsPlaying) {
      stopTts();
      return;
    }
    stopUserAudio();
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }

    const lines = targetText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    const rate = Math.max(0.5, Math.min(1.4, targetWpm / AVG_WPM_AT_RATE_1));
    let remaining = lines.length;

    setTtsPlaying(true);
    for (const line of lines) {
      const u = new SpeechSynthesisUtterance(line);
      u.rate = rate;
      u.lang = "en-US";
      if (ttsVoiceRef.current) u.voice = ttsVoiceRef.current;
      u.onend = () => {
        remaining--;
        if (remaining <= 0) setTtsPlaying(false);
      };
      u.onerror = () => {
        remaining--;
        if (remaining <= 0) setTtsPlaying(false);
      };
      window.speechSynthesis.speak(u);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {/* ── Hear yourself ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[var(--color-coral)]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
              Hear yourself
            </span>
          </div>
          {clipState.kind === "ready" && clipState.clip.durationMs && (
            <span className="font-mono text-[11px] text-[var(--color-mute)]">
              {Math.round(clipState.clip.durationMs / 1000)}s
            </span>
          )}
        </div>

        {clipState.kind === "loading" && (
          <p className="text-sm text-[var(--color-mute)]">Loading recording…</p>
        )}

        {clipState.kind === "missing" && (
          <p className="text-sm leading-snug text-[var(--color-mute)]">
            No recording on this device. Audio is stored locally for now -
            it&apos;ll sync across devices once cloud storage is enabled.
          </p>
        )}

        {clipState.kind === "ready" && (
          <audio
            ref={audioElRef}
            src={clipState.url}
            controls
            preload="metadata"
            className="w-full"
            onPlay={stopTts}
          />
        )}
      </div>

      {/* ── Correct version (TTS) ─────────────────────────────────────── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[var(--color-good)]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
              Correct version
            </span>
          </div>
          <span className="font-mono text-[11px] text-[var(--color-mute)]">
            {targetWpm} wpm
          </span>
        </div>
        {!ttsSupported ? (
          <p className="text-sm text-[var(--color-mute)]">
            Audio playback isn&apos;t supported in this browser.
          </p>
        ) : (
          <button
            type="button"
            onClick={toggleTts}
            className="inline-flex items-center justify-center gap-2 self-start rounded-full bg-[var(--color-good)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            {ttsPlaying ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" /> Stop
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> Play reference
              </>
            )}
            {ttsPlaying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          </button>
        )}
      </div>
    </div>
  );
}
