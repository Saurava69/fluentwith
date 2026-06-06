"use client";

// useSpeech - text-to-speech only, after the migration from Web Speech
// API STT to Groq Whisper. Speech-to-text now lives in `useTranscribe`
// (server-mediated batch via Whisper). TTS via the browser's
// `SpeechSynthesis` API stays here because:
//
//   - It's local, instant, free, available in every browser.
//   - It's only used for the AI's reply ("speak this aloud"), not for
//     transcribing the user.
//   - Replacing it would mean shipping a hosted TTS API (OpenAI, ElevenLabs)
//     and adding latency + cost; the local browser voice is good enough.

import { useCallback, useEffect, useRef, useState } from "react";

interface UseSpeechApi {
  supported: { tts: boolean };
  isSpeaking: boolean;
  speak: (text: string, opts?: { rate?: number; voice?: SpeechSynthesisVoice | null }) => Promise<void>;
  cancelSpeak: () => void;
}

export function useSpeech(): UseSpeechApi {
  const [supported, setSupported] = useState<{ tts: boolean }>({ tts: false });
  const [isSpeaking, setIsSpeaking] = useState(false);
  /** Currently-speaking utterance, retained so cancelSpeak can cleanly
   *  resolve its promise without leaving callers stuck on a never-resolved
   *  await. */
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;
    setSupported({ tts: ttsSupported });
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
    };
  }, []);

  const cancelSpeak = useCallback(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      activeUtteranceRef.current = null;
    }
  }, []);

  const speak = useCallback(
    (text: string, opts: { rate?: number; voice?: SpeechSynthesisVoice | null } = {}): Promise<void> => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();

      const u = new SpeechSynthesisUtterance(text);
      u.rate = opts.rate ?? 1.0;
      u.lang = "en-US";

      if (opts.voice) {
        u.voice = opts.voice;
      } else {
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => /Google US English/i.test(v.name)) ||
          voices.find((v) => /Samantha/i.test(v.name)) ||
          voices.find((v) => v.lang.startsWith("en-US")) ||
          voices.find((v) => v.lang.startsWith("en-"));
        if (preferred) u.voice = preferred;
      }

      activeUtteranceRef.current = u;
      setIsSpeaking(true);
      return new Promise<void>((resolve) => {
        u.onend = () => {
          setIsSpeaking(false);
          if (activeUtteranceRef.current === u) activeUtteranceRef.current = null;
          resolve();
        };
        u.onerror = () => {
          setIsSpeaking(false);
          if (activeUtteranceRef.current === u) activeUtteranceRef.current = null;
          resolve();
        };
        window.speechSynthesis.speak(u);
      });
    },
    [],
  );

  return { supported, isSpeaking, speak, cancelSpeak };
}
