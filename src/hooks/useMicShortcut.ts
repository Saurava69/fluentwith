"use client";

// useMicShortcut — keyboard binding for mic toggle.
//
// Default chord: Cmd+Shift+M (mac) / Ctrl+Shift+M (everywhere else).
// Why this combo:
//   - Matches Zoom / Slack / Teams / Discord, so muscle memory transfers
//   - Doesn't fire while typing in inputs (modifier keys ignore plain keys)
//   - Doesn't conflict with browser shortcuts: Cmd+M minimizes, Cmd+Shift+M
//     is unused in Chrome / Safari / Firefox / Edge
//
// We deliberately don't use bare Space (push-to-talk style) — it'd prevent
// users from typing space in the editable transcript textarea.
//
// `enabled` lets the caller turn it off (e.g., while a modal is open or
// while we're mid-transcription). When disabled, the listener is removed
// entirely so it can't fire stale handlers.

import { useEffect } from "react";

interface UseMicShortcutOptions {
  /** Called when the chord fires. Should be the same handler your mic
   *  button uses, so the two paths stay equivalent. */
  onToggle: () => void;
  /** Set false to suspend the shortcut (modal open, transcribing, etc.). */
  enabled: boolean;
}

export function useMicShortcut({ onToggle, enabled }: UseMicShortcutOptions): void {
  useEffect(() => {
    if (!enabled) return;
    function handler(e: KeyboardEvent) {
      // Match Cmd+Shift+M on mac, Ctrl+Shift+M elsewhere. We accept either
      // metaKey OR ctrlKey so users on either platform can use it without
      // thinking. Shift is required so plain Cmd+M (minimize on macOS)
      // still works.
      const modOk = (e.metaKey || e.ctrlKey) && e.shiftKey;
      const keyOk = e.key === "M" || e.key === "m";
      if (!modOk || !keyOk) return;
      e.preventDefault();
      onToggle();
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onToggle, enabled]);
}

/** Display string for the chord, OS-aware. Use this in tooltips so the
 *  user sees ⇧⌘M on mac and Ctrl+Shift+M on everything else. SSR-safe:
 *  returns the non-mac form on the server, swaps after hydration. */
export function micShortcutLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl+Shift+M";
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
  return isMac ? "⇧⌘M" : "Ctrl+Shift+M";
}
