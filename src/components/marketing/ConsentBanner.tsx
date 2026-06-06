"use client";

// Cookie consent banner - pinned to the bottom of the viewport, dismissible.
//
// Shows on first visit (consent === null). After the user picks
// "Accept" or "Reject", the banner is hidden permanently for that browser
// (until they clear localStorage or visit /cookies and change their mind).
//
// We deliberately don't gate the rest of the page behind this banner -
// nothing on fluentwith requires non-essential cookies to function.
// Analytics simply don't load until consent === "accepted".

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie, X } from "lucide-react";
import { getConsent, setConsent, type ConsentValue } from "@/lib/consent";

export function ConsentBanner() {
  const [consent, setConsentState] = useState<ConsentValue>(null);
  const [hydrated, setHydrated] = useState(false);

  // Read initial consent on mount. SSR returns null so we don't render
  // the banner during hydration; the post-hydration effect either shows
  // it or doesn't based on actual storage.
  useEffect(() => {
    setConsentState(getConsent());
    setHydrated(true);
  }, []);

  if (!hydrated) return null;
  if (consent !== null) return null; // already decided

  function accept() {
    setConsent("accepted");
    setConsentState("accepted");
  }
  function reject() {
    setConsent("rejected");
    setConsentState("rejected");
  }

  return (
    <aside
      role="dialog"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-3xl items-start gap-3 rounded-t-2xl border border-b-0 border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-4 shadow-lg sm:m-3 sm:rounded-2xl sm:border sm:px-5"
    >
      <Cookie className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-coral)]" aria-hidden />
      <div className="flex flex-1 flex-col gap-3 text-sm">
        <p className="leading-snug text-[var(--color-ink)]">
          We use a cookie to keep you signed in (essential). We&apos;d like to use Google Analytics to
          measure which features people use, so we can improve the app. It&apos;s off until you accept.{" "}
          <Link href="/cookies" className="underline hover:text-[var(--color-ink-2)]">
            Details
          </Link>
          .
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={accept}
            className="rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Accept analytics
          </button>
          <button
            type="button"
            onClick={reject}
            className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-1.5 text-sm font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
          >
            Essentials only
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={reject}
        aria-label="Dismiss - essentials only"
        className="flex-shrink-0 rounded-full p-1 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
      >
        <X className="h-4 w-4" />
      </button>
    </aside>
  );
}
