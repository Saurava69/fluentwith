"use client";

// First-time mic activation shows a disclosure dialog explaining what happens
// to the user's audio. Persisted in localStorage; never shown again once
// dismissed.
//
// Why this matters: a real-time voice app should be transparent about the
// audio path before the user taps record. After our migration from Web
// Speech API to Whisper-via-Groq, the path is:
//   Mic → recorder (browser memory) → /api/transcribe (our server) →
//   Groq Whisper (transcription only) → text returned → audio dropped.
// No browser vendor in the loop. Reading mode also keeps a copy on-device
// in IndexedDB for replay.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

const STORAGE_KEY = "english-practice:voice-disclosure-ack";

interface Props {
  /** True when the user has just tried to activate the mic. */
  triggerOpen: boolean;
  onAcknowledge: () => void;
  onCancel: () => void;
}

export function VoiceDisclosureModal({ triggerOpen, onAcknowledge, onCancel }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!triggerOpen) return;
    const acked = window.localStorage.getItem(STORAGE_KEY) === "1";
    if (acked) {
      onAcknowledge();
    } else {
      setOpen(true);
    }
  }, [triggerOpen, onAcknowledge]);

  if (!open) return null;

  function ack() {
    window.localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
    onAcknowledge();
  }

  function cancel() {
    setOpen(false);
    onCancel();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-[var(--color-paper-2)] p-5 shadow-xl">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold tracking-tight">Heads up - voice input</h2>
        </div>

        <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
          We record your voice while the mic is on, send it for transcription, and use the text to
          generate replies. Audio isn&apos;t stored on our servers. You can edit the transcript
          before sending, and delete your data anytime.{" "}
          <Link href="/privacy" className="underline hover:text-[var(--color-ink)]">
            Details
          </Link>
          .
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={cancel}>
            Not now
          </Button>
          <Button variant="primary" size="sm" onClick={ack}>
            Got it
          </Button>
        </div>
      </div>
    </div>
  );
}
