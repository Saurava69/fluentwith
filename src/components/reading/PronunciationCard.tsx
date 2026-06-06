"use client";

// Per-hint card for the reading report's pronunciation section.
//
// Renders the actionable info (mouth-shape instruction, IPA, why STT
// misheard) and a "Hear it" button that uses the browser's SpeechSynthesis
// API to speak the target word slowly. No server cost, no extra deps.
//
// Falls back gracefully when SpeechSynthesis isn't available (Safari with
// some accessibility configs, headless browsers).

import { useEffect, useRef, useState } from "react";
import { Volume2, Loader2 } from "lucide-react";
import type { PronunciationHint } from "@/lib/schemas/reading";

interface Props {
  hint: PronunciationHint;
}

export function PronunciationCard({ hint }: Props) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  /** Voice we picked at mount, cached so we don't re-search on every play. */
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    setSupported(true);

    // Voice picking: prefer en-US natural voices. The voices list isn't
    // always populated immediately - it loads asynchronously on some browsers.
    function pickVoice() {
      const voices = window.speechSynthesis.getVoices();
      voiceRef.current =
        voices.find((v) => /Google US English/i.test(v.name)) ||
        voices.find((v) => /Samantha|Karen|Daniel/i.test(v.name)) ||
        voices.find((v) => v.lang.startsWith("en-US")) ||
        voices.find((v) => v.lang.startsWith("en-")) ||
        null;
    }
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
    return () => {
      // Cleanup: cancel any in-flight playback on unmount + clear the listener.
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  function speak(rate: number) {
    if (!supported || speaking) return;
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    const u = new SpeechSynthesisUtterance(hint.word);
    u.rate = rate;
    u.lang = "en-US";
    if (voiceRef.current) u.voice = voiceRef.current;
    setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold tracking-tight">{hint.word}</span>
        {hint.ipa && (
          <span className="font-mono text-xs text-[var(--color-mute)]">{hint.ipa}</span>
        )}
        {hint.heard && (
          <span className="text-xs text-[var(--color-mute)]">heard as &quot;{hint.heard}&quot;</span>
        )}
        {supported && (
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => speak(0.85)}
              disabled={speaking}
              aria-label={`Hear ${hint.word}`}
              title="Hear it (normal speed)"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-2.5 text-[11px] font-medium hover:bg-[var(--color-line)] disabled:opacity-50"
            >
              {speaking ? <Loader2 className="h-3 w-3 animate-spin" /> : <Volume2 className="h-3 w-3" />}
              Hear it
            </button>
            <button
              type="button"
              onClick={() => speak(0.55)}
              disabled={speaking}
              aria-label={`Hear ${hint.word} slowly`}
              title="Hear it slowly"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-2.5 text-[11px] font-medium hover:bg-[var(--color-line)] disabled:opacity-50"
            >
              <Volume2 className="h-3 w-3" />
              Slow
            </button>
          </div>
        )}
      </div>
      <p className="text-[var(--color-ink)]">{hint.plain}</p>
      <p className="text-xs text-[var(--color-mute)]">{hint.hint}</p>
    </li>
  );
}
