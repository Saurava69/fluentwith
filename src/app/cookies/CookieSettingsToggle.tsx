"use client";

// Live consent toggle for the /cookies page. Reads + writes the same
// localStorage key the banner uses, so changing your mind here updates
// the banner state too. Reflects the current consent value on mount and
// listens for cross-tab changes via the storage event.

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { getConsent, setConsent, onConsentChange, type ConsentValue } from "@/lib/consent";

export function CookieSettingsToggle() {
  const [consent, setConsentLocal] = useState<ConsentValue>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setConsentLocal(getConsent());
    setHydrated(true);
    return onConsentChange((v) => setConsentLocal(v));
  }, []);

  if (!hydrated) {
    return <div className="h-10 w-full animate-pulse rounded-xl bg-[var(--color-paper-2)]" />;
  }

  function accept() {
    setConsent("accepted");
    setConsentLocal("accepted");
  }
  function reject() {
    setConsent("rejected");
    setConsentLocal("rejected");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={accept}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition ${
            consent === "accepted"
              ? "bg-[var(--color-good)] text-white"
              : "border border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
          }`}
        >
          <CheckCircle2 className="h-4 w-4" /> Accept analytics
        </button>
        <button
          type="button"
          onClick={reject}
          className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition ${
            consent === "rejected"
              ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
              : "border border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
          }`}
        >
          <XCircle className="h-4 w-4" /> Essentials only
        </button>
      </div>
      <p className="text-xs text-[var(--color-mute)]">
        {consent === "accepted" && "Google Analytics will load on your next page navigation."}
        {consent === "rejected" &&
          "No analytics cookies will be set. The auth cookie (essential) stays."}
        {consent === null && "You haven't made a choice yet. Default behavior: no analytics."}
      </p>
    </div>
  );
}
