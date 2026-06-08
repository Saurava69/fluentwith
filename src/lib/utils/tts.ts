// Browser-built-in text-to-speech helper.
//
// Wraps `window.speechSynthesis.speak(new SpeechSynthesisUtterance(...))`
// with three behavior tweaks:
//
//   1. Cancel any in-flight utterance before starting a new one. Without
//      this, rapid clicks queue up and play sequentially - confusing
//      when the user just wants the latest pronunciation.
//
//   2. Pin language to en-US (default). Without an explicit `lang`,
//      browsers can pick a non-English voice if the user's system
//      default is something else (a German Chrome speaking "frequency"
//      with a German accent is not what we want here).
//
//   3. Feature-detect: returns `false` when speechSynthesis is
//      undefined (older browsers, some locked-down corporate envs).
//      Callers can hide the speaker icon when isSupported() returns
//      false.
//
// SSR + hydration:
//   Calling isSupported() during SSR returns false (no window), but the
//   first client render returns true on most browsers. That mismatch
//   causes "hydration failed" errors when used directly in JSX.
//   `useTtsSupported()` defers the check to a useEffect, so the SSR
//   pass and the FIRST client render both see false (matching), and
//   only the second client render flips to true. Use the hook from any
//   component whose render is shipped via SSR.

import { useEffect, useState } from "react";

export function isSupported(): boolean {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";
}

/** Hydration-safe support check. Always returns `false` during SSR and
 *  on the very first client render; flips to the real value on the
 *  second render (after `useEffect` fires). */
export function useTtsSupported(): boolean {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(isSupported());
  }, []);
  return supported;
}

interface SpeakOptions {
  /** BCP-47 language tag, e.g. "en-US". Defaults to "en-US". */
  lang?: string;
  /** 0.1-10, defaults to 1. We rarely want to deviate. */
  rate?: number;
}

/** Speak `text` using the browser's TTS. Cancels any prior utterance
 *  first. No-op on unsupported browsers. Returns true if the call was
 *  dispatched (not a guarantee that audio actually plays - the user
 *  may have muted the tab). */
export function speak(text: string, opts: SpeakOptions = {}): boolean {
  if (!isSupported()) return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(trimmed);
    utter.lang = opts.lang ?? "en-US";
    utter.rate = opts.rate ?? 1;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    // Some embedded contexts (sandboxed iframes, restricted webviews)
    // throw on speak() rather than reporting unsupported. Swallow.
    return false;
  }
}

/** Stop whatever is currently being spoken. Safe to call when nothing
 *  is in flight. */
export function cancel(): void {
  if (!isSupported()) return;
  try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
}
