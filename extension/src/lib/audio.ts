// Pronunciation playback with graceful fallback.
//
// The richer-lookup popup's accent badges play Free Dictionary audio
// URLs. Strict-CSP pages (Wikipedia, GitHub, many news sites) block
// cross-origin <audio src=https://api.dictionaryapi.dev/...>, so a
// naive in-page `new Audio(url).play()` fails silently on those pages.
//
// Fix: route the fetch through the background service worker, which
// runs under the extension's CSP (not the page's) and has a matching
// host_permission for api.dictionaryapi.dev. The SW downloads the
// bytes, returns a `data:audio/mpeg;base64,...` URL. The content
// script plays that data URL — nearly every strict CSP allows `data:`
// in default-src, so playback works uniformly across sites.
//
// The SW also caches per-URL for its lifetime (~5min idle before
// Chrome unloads the SW), so repeated clicks on the same accent badge
// are nearly instant after the first.
//
// Fallback chain:
//   1. SW fetch → data URL → <audio>.play()
//   2. SpeechSynthesis TTS with the requested locale (en-US / en-GB)
//
// We no longer attempt in-page https:// playback — the SW path is
// just as fast on first use (the SW fetches from the same CDN the
// content script would have), faster on re-plays (cache), and works
// everywhere. One code path is cleaner than two.
//
// Singleton: before any play, cancel the previous audio AND the
// SpeechSynthesis queue. A user mashing US then UK in rapid succession
// should hear the SECOND one, not both overlapping.
//
// Lives in content-script context (same as tts.ts). Must NOT be
// imported from the background SW — HTMLAudioElement doesn't exist
// in the SW global.

import { speak as ttsSpeak, isSupported as ttsSupported } from "./tts";
import type { ExtMessage, ExtResponse, FetchAudioResponse } from "./messages";

/** Module-level handle to the currently-playing <audio>, so a second
 *  play call can cancel the first. */
let currentAudio: HTMLAudioElement | null = null;

/**
 * Play a pronunciation. Prefers the mp3 (via SW fetch to bypass page
 * CSP); falls back to TTS when the URL is missing, the SW fetch fails,
 * or the browser refuses to play the data URL.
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

  // Path A — SW-fetched mp3 as data URL.
  if (url && url.startsWith("https://")) {
    const dataUrl = await fetchAudioViaSw(url);
    if (dataUrl) {
      const played = await tryPlayAudio(dataUrl);
      if (played) return true;
    }
    // Fall through to TTS if the SW fetch failed, the data URL was
    // rejected, or playback stalled. The TTS path uses the per-accent
    // locale so the US badge still SOUNDS American even without the
    // real recording.
  }

  // Path B — SpeechSynthesis fallback.
  if (!ttsSupported()) return false;
  ttsSpeak(fallbackText, { lang });
  return true;
}

/** Ask the background SW to fetch the audio URL and hand back a
 *  data URL. Returns null on any failure — caller falls through to TTS. */
async function fetchAudioViaSw(url: string): Promise<string | null> {
  try {
    const res = (await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
      type: "FETCH_AUDIO",
      url,
    })) as FetchAudioResponse;
    if (res.ok) return res.dataUrl;
    return null;
  } catch {
    // Extension context invalidated / SW unreachable. Let the caller
    // fall back to TTS.
    return null;
  }
}

/**
 * Play a prepared data URL. Resolves to:
 *   - true  when playback started cleanly (we wait for the `ended`
 *           event to settle currentAudio before resolving).
 *   - false when the browser refused to play (decode error, autoplay
 *           policy, etc.). Caller falls through to TTS.
 *
 * Races play() against the error event so CSP-adjacent failures
 * (data: URL rejected by a pathological CSP) are observable.
 */
async function tryPlayAudio(dataUrl: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let audio: HTMLAudioElement;
    try {
      audio = new Audio(dataUrl);
    } catch {
      resolve(false);
      return;
    }
    currentAudio = audio;

    let settled = false;
    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (!ok && currentAudio === audio) currentAudio = null;
      resolve(ok);
    };

    audio.addEventListener("error", () => settle(false), { once: true });
    audio.addEventListener("ended", () => {
      if (currentAudio === audio) currentAudio = null;
      settle(true);
    }, { once: true });

    // Time-box the whole attempt — a stuck decode (very rare on
    // data: URLs we fetched successfully) shouldn't block the next
    // click forever. 3 seconds is longer than any real pronunciation.
    const timeoutId = window.setTimeout(() => settle(false), 3000);
    audio.addEventListener("error", () => window.clearTimeout(timeoutId), { once: true });
    audio.addEventListener("ended", () => window.clearTimeout(timeoutId), { once: true });

    audio.play().catch(() => settle(false));
  });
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
