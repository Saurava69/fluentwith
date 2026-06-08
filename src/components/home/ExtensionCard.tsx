"use client";

// Dismissible card on the home dashboard surfacing the browser
// extension. Two states:
//   - Not connected: "Save words from any webpage" CTA → /account/extension
//   - Connected:     small "Extension connected" pill (auto-hides after
//                    the user has seen it once via dismissal)
//
// Dismissal state lives in localStorage so we don't pay a DB write for
// a UI affordance.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Puzzle, X, Check } from "lucide-react";

const DISMISS_KEY = "english-practice:extension-card-dismissed";

interface Props {
  /** True if the user has at least one active extension token. Server
   *  passes this down so we don't make an extra request. */
  connected: boolean;
}

export function ExtensionCard({ connected }: Props) {
  const [dismissed, setDismissed] = useState(false);
  // Hydration-safe: localStorage isn't available during SSR. The first
  // render returns dismissed=false; the effect upgrades to the real
  // value on mount.
  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");
  }, []);

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  }

  // Connected + already dismissed → no card. Connected + not dismissed
  // → small "you're set" confirmation that the user can dismiss.
  if (connected && dismissed) return null;

  if (connected) {
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-good,#2d8f5d)]/15 text-[var(--color-good,#2d8f5d)]">
          <Check className="h-4 w-4" />
        </div>
        <p className="flex-1 text-sm text-[var(--color-ink-2)]">
          Browser extension connected. Save words from any webpage.
        </p>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="rounded-full p-1.5 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </section>
    );
  }

  // Not connected: full pitch. Don't auto-dismiss this state — losing
  // the install nudge before the user notices it would defeat the
  // purpose. Only manual dismissal applies.
  if (dismissed) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-coral-soft)] text-[var(--color-coral)]">
        <Puzzle className="h-5 w-5" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-semibold tracking-tight">Save words from any webpage</p>
        <p className="text-sm text-[var(--color-ink-2)]">
          Install the FluentWith browser extension. Select any word, save it, review it later.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Link
          href="/account/extension"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          Install
        </Link>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="rounded-full p-1.5 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}
