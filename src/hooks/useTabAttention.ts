"use client";

// useTabAttention - flashes the browser tab to grab attention when
// something happens in the background.
//
// Two visual signals layered together:
//
//   1. document.title - prepends a status glyph + brand. This is the
//      ONLY signal that's reliable across every browser and every
//      platform (mobile Chrome, iOS Safari, etc.) since they all show
//      tab titles. On desktop, the user sees it in the tab strip.
//
//   2. favicon - overlays a colored dot on the bottom-right corner of
//      the existing favicon. Some browsers throttle favicon updates
//      from background tabs, but we redraw on a slow cadence (1.5 s)
//      so even throttled environments tick at least once per glance.
//
// Both effects are gated on document.hidden - when the user is back on
// the tab, we revert immediately (no point flashing what they're
// already looking at). When state goes null, we revert too.
//
// Used by:
//   /app/report/[sessionId]                - conv analyze
//   /app/reading/[sessionId]/report        - reading analyze
//
// Future callers can use the same hook for any long-running thing that
// finishes asynchronously (drill grading, weekly summary, etc.).

import { useEffect, useRef } from "react";

/**
 * - "analyzing" - work is in progress; tab pulses with a coral dot.
 * - "ready"     - done; tab shows a green checkmark until the user
 *                 returns to the tab, then reverts.
 * - null        - no attention needed; everything reverts.
 */
export type TabAttentionState = "analyzing" | "ready" | null;

interface UseTabAttentionOptions {
  state: TabAttentionState;
  /** Optional override for the title prefix. Defaults to "Analyzing…"
   *  / "✓ Report ready". The full title becomes
   *  "<prefix> · <original title>". */
  analyzingLabel?: string;
  readyLabel?: string;
}

const FAVICON_SIZE = 32;
const TICK_MS = 1500;

export function useTabAttention({
  state,
  analyzingLabel = "Analyzing…",
  readyLabel = "✓ Report ready",
}: UseTabAttentionOptions): void {
  // Snapshot the original title + favicon href on mount so we can
  // restore them on cleanup. This is per-component-instance, so two
  // pages using the hook never step on each other.
  const originalTitleRef = useRef<string | null>(null);
  const originalFaviconRef = useRef<string | null>(null);
  const tickerRef = useRef<number | null>(null);
  const tickPhaseRef = useRef<0 | 1>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Capture originals once.
    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }
    if (originalFaviconRef.current === null) {
      const link = findFaviconLink();
      originalFaviconRef.current = link?.href ?? null;
    }

    function restore() {
      if (originalTitleRef.current !== null) {
        document.title = originalTitleRef.current;
      }
      restoreFavicon(originalFaviconRef.current);
      if (tickerRef.current !== null) {
        window.clearInterval(tickerRef.current);
        tickerRef.current = null;
      }
    }

    function applyHidden() {
      // Active state but tab IS hidden - apply the flash.
      if (state === "analyzing") {
        // Pulse: alternate dot vs no-dot every TICK_MS.
        if (tickerRef.current === null) {
          tickerRef.current = window.setInterval(() => {
            tickPhaseRef.current = tickPhaseRef.current === 0 ? 1 : 0;
            const glyph = tickPhaseRef.current === 0 ? "●" : "○";
            document.title = `(${glyph}) ${analyzingLabel} · ${originalTitleRef.current}`;
            drawFaviconWithDot(originalFaviconRef.current, "var(--color-coral)", tickPhaseRef.current === 0 ? 1 : 0.6);
          }, TICK_MS);
          // Fire once immediately so the change is instant.
          document.title = `(●) ${analyzingLabel} · ${originalTitleRef.current}`;
          drawFaviconWithDot(originalFaviconRef.current, "var(--color-coral)", 1);
        }
      } else if (state === "ready") {
        // Static checkmark - no pulsing needed; the user just needs
        // to notice and come look.
        if (tickerRef.current !== null) {
          window.clearInterval(tickerRef.current);
          tickerRef.current = null;
        }
        document.title = `${readyLabel} · ${originalTitleRef.current}`;
        drawFaviconWithDot(originalFaviconRef.current, "#16a34a", 1); // hardcoded green; CSS vars don't resolve in canvas
      }
    }

    function onVisibilityChange() {
      if (state === null) {
        restore();
        return;
      }
      if (document.hidden) {
        applyHidden();
      } else {
        // Back on tab. Cancel the flash but leave state alone - the
        // page itself shows the real status. Title + favicon revert.
        restore();
      }
    }

    // Initial application based on current visibility.
    onVisibilityChange();

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      restore();
    };
  }, [state, analyzingLabel, readyLabel]);
}

/** Find the primary favicon link element (or fall back to the first
 *  link rel=icon). Used to read the current href so we can draw on
 *  top of it without losing the brand mark underneath. */
function findFaviconLink(): HTMLLinkElement | null {
  const candidates = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"], link[rel="shortcut icon"]',
  );
  return candidates[0] ?? null;
}

/** Restore the favicon href in place. We DON'T remove and re-add the
 *  link - some browsers cache aggressively if the link element changes. */
function restoreFavicon(href: string | null): void {
  if (!href) return;
  const link = findFaviconLink();
  if (!link) return;
  // Bust any cached version of our overlay-rendered data URL.
  link.href = href;
}

/**
 * Draw the existing favicon + a colored circle in the bottom-right
 * corner, then swap the link's href to the resulting data URL.
 *
 * Uses Image() to load the original source. If the source is a remote
 * URL (e.g., user uploaded their own favicon) the canvas may go
 * tainted and toDataURL would throw - we catch and revert. For our
 * own /favicon.ico that's served same-origin, no tainting issue.
 */
function drawFaviconWithDot(originalHref: string | null, color: string, opacity: number): void {
  if (!originalHref) return;
  const link = findFaviconLink();
  if (!link) return;

  const canvas = document.createElement("canvas");
  canvas.width = FAVICON_SIZE;
  canvas.height = FAVICON_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      ctx.drawImage(img, 0, 0, FAVICON_SIZE, FAVICON_SIZE);
      // Draw the alert dot in the bottom-right with a small white
      // halo so it stays visible against any favicon background.
      const r = FAVICON_SIZE * 0.32;
      const cx = FAVICON_SIZE - r - 1;
      const cy = FAVICON_SIZE - r - 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = opacity;
      ctx.fill();
      ctx.globalAlpha = 1;
      const dataUrl = canvas.toDataURL("image/png");
      link.href = dataUrl;
    } catch {
      // Tainted canvas or other draw failure - fall back to original.
      link.href = originalHref;
    }
  };
  img.onerror = () => {
    // Image didn't load (404 / CORS) - silently skip.
  };
  img.src = originalHref;
}
