"use client";

// useTranscribe - sends a recorded audio blob to /api/transcribe and returns
// the transcript text. Stateless apart from the in-flight flag and last
// error, so multiple call sites can each have their own instance.
//
// Pairs with useAudioRecorder: recorder.stop() returns a Blob, this hook
// uploads it. They don't share state - they compose at the call site.

import { useCallback, useState } from "react";

export interface UseTranscribeApi {
  /**
   * Upload `blob` to /api/transcribe and resolve with the transcript.
   * `sessionId` is forwarded to the server as a free-form correlation token
   * (used in log lines only - not validated). `mimeType` is used to pick
   * a sensible filename for the multipart upload (Groq sniffs by extension).
   *
   * Throws on non-2xx responses with a message lifted from the server's
   * `{error, detail}` body. Callers decide whether to surface or swallow.
   */
  transcribe: (blob: Blob, sessionId: string, mimeType?: string) => Promise<string>;
  isTranscribing: boolean;
  error: string | null;
  reset: () => void;
}

function filenameForMime(mime?: string): string {
  if (!mime) return "audio.webm";
  if (mime.startsWith("audio/webm")) return "audio.webm";
  if (mime === "audio/mp4") return "audio.m4a";
  if (mime === "audio/mpeg") return "audio.mp3";
  return "audio.webm";
}

export function useTranscribe(): UseTranscribeApi {
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transcribe = useCallback(async (blob: Blob, sessionId: string, mimeType?: string): Promise<string> => {
    setIsTranscribing(true);
    setError(null);
    try {
      const file = new File([blob], filenameForMime(mimeType ?? blob.type), {
        type: mimeType ?? blob.type ?? "audio/webm",
      });
      const form = new FormData();
      form.set("audio", file);
      form.set("sessionId", sessionId);

      // Don't set Content-Type - the browser fills the multipart boundary.
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      if (!res.ok) {
        let body: { error?: string; detail?: unknown } = {};
        try { body = await res.json(); } catch { /* non-JSON */ }
        const msg = body.error || `Transcription failed (${res.status})`;
        setError(msg);
        throw new Error(msg);
      }
      const { transcript } = (await res.json()) as { transcript: string };
      return transcript;
    } finally {
      setIsTranscribing(false);
    }
  }, []);

  const reset = useCallback(() => setError(null), []);

  return { transcribe, isTranscribing, error, reset };
}
