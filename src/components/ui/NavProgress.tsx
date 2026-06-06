"use client";

// Top-of-page navigation progress bar.
//
// Sits in root layout, listens for clicks on internal <a>/<Link> elements,
// and animates a thin bar across the top while the next route is being
// fetched. Hides when the pathname or search params change (= navigation
// complete) or after a 10s safety timeout.
//
// Why we do this manually instead of using a library: nprogress is jQuery-
// era, every "next.js progress bar" npm package weighs 50–100kB for what is
// essentially a CSS animation, and we want zero hydration/SSR drama.
//
// Visual: a 2px coral bar that ramps from 0 → 70% over ~600ms, holds, then
// snaps to 100% on completion.

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const rafRef = useRef<number | null>(null);
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hide on navigation complete. The dependency on pathname+searchParams
  // means this fires whenever the URL changes - i.e. the new RSC has
  // mounted.
  useEffect(() => {
    if (!visible) return;
    setProgress(100);
    const t = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // Click listener - kicks off the animation when the user clicks an
  // internal link.
  useEffect(() => {
    function onClick(e: MouseEvent) {
      // Respect modifier-clicks / right-clicks / new-tab.
      if (e.defaultPrevented) return;
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = (e.target as Element | null)?.closest("a");
      if (!target) return;
      if (target.target && target.target !== "_self") return;

      const href = target.getAttribute("href");
      if (!href) return;

      // Only same-origin in-app links.
      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return;

      // Skip if it's just a hash on the current page.
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash !== ""
      ) return;

      // Skip downloads.
      if (target.hasAttribute("download")) return;

      kickoff();
    }

    function kickoff() {
      setVisible(true);
      setProgress(8);
      const startedAt = performance.now();
      const tick = () => {
        const elapsed = performance.now() - startedAt;
        // Asymptote toward 70% over ~600ms - feels responsive without
        // pretending to be done.
        const next = Math.min(70, 8 + (elapsed / 600) * 62);
        setProgress(next);
        if (next < 70) rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      // Safety: if the route never resolves (e.g. fetch hung), hide after 10s.
      if (safetyRef.current) clearTimeout(safetyRef.current);
      safetyRef.current = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 10_000);
    }

    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (safetyRef.current) clearTimeout(safetyRef.current);
    };
  }, []);

  if (!visible) return null;
  return (
    <div
      aria-hidden
      className="fixed inset-x-0 top-0 z-[100] h-0.5 pointer-events-none"
    >
      <div
        className="h-full bg-accent transition-[width] duration-200 ease-out shadow-[0_0_8px_rgba(244,114,86,0.5)]"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
