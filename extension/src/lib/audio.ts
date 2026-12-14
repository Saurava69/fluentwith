// Pronunciation playback with graceful fallback.
//
// The richer-lookup popup's accent badges play Free Dictionary audio
// URLs directly (mp3 on api.dictionaryapi.dev). When the URL is
// unavailable (CORS failure, 404, or the dictionary entry didn't
// carry audio for that accent), fall back to SpeechSynthesis so the
// user still hears something.
//
// Singleton: before any play, cancel the previous audio AND the
// SpeechSynthesis queue. A user mashing US then UK in rapid succession
// should hear the SECOND one, not both overlapping.
//
// Lives in content-script context (same as tts.ts). Must NOT be
// imported from the background SW — HTMLAudioElement doesn't exist
// in the SW global.

import { speak as ttsSpeak, isSupported as ttsSupported } from "./tts";

/** Module-level handle to the currently-playing <audio>, so a second
 *  play call can cancel the first. */
let currentAudio: HTMLAudioElement | null = null;

/**
 * Play a pronunciation. Prefers the mp3 URL when provided and
 * reachable; falls back to browser TTS with the requested locale
 * (useful when Free Dictionary didn't carry an audio variant for the
 * requested accent — "privacy" has only IPA text, no audio, in a
 * typical response).
 *
 * Returns true on success (either path played), false when nothing
 * played — e.g. no URL AND no TTS support. Callers can show a toast
 * on false but most just ignore it; silence after a click is a
 * self-explanatory failure.
 */
export async function playPronunciation(
  url: string | undefined,
  fallbackText: string,
  lang: "en-US" | "en-GB",
): Promise<boolean> {
  cancelCurrent();

  // Path A — direct mp3 playback.
  if (url && url.startsWith("https://")) {
    try {
      const audio = new Audio(url);
      // `crossOrigin = "anonymous"` is NOT set: the dictionary CDN's
      // responses don't carry CORS headers for arbitrary origins, but
      // plain `<audio>` playback doesn't need them (only canvas/
      // Web Audio processing does). `new Audio().play()` works fine
      // across origins without CORS, just like <img src>.
      currentAudio = audio;
      await audio.play();
      // Keep the reference until the audio ends so a user-driven
      // pause (via browser UI) still cancels cleanly.
      await new Promise<void>((resolve) => {
        audio.addEventListener("ended", () => resolve(), { once: true });
        audio.addEventListener("error", () => resolve(), { once: true });
      });
      if (currentAudio === audio) currentAudio = null;
      return true;
    } catch {
      // Autoplay policy / decode error / network failure. Fall
      // through to TTS so the user hears SOMETHING rather than silent
      // failure. The error rate here should be low in practice —
      // click-driven plays bypass the Chrome autoplay policy.
    }
  }

  // Path B — SpeechSynthesis fallback.
  if (!ttsSupported()) return false;
  ttsSpeak(fallbackText, { lang });
  return true;
}

/** Cancel any in-flight audio or TTS. Call before playing a new one. */
export function cancelCurrent(): void {
  if (currentAudio) {
    try { currentAudio.pause(); } catch { /* ignore */ }
    currentAudio = null;
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore — some sandboxed iframes throw on access */
  }
}
