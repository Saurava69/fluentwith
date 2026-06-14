"use client";

// Dismissible card on the home dashboard surfacing the browser
// extension. Always renders the install pitch (the user can install on
// a new device, on a second browser, or replace a lost token without
// hunting for the link). Below the pitch we surface the actual signal
// from extension_tokens.last_used_at:
//
//   - "Last used 2h ago"   if any token has pinged /api/ext/* recently
//   - "Last used 4d ago"   for older but real activity
//   - "Never used yet"     if a token row exists but no request has
//                          touched last_used_at, or no token row exists
//
// We deliberately do NOT show "Connected" — that was a lie when a
// token was generated but never installed, or used on a different
// browser. The raw timestamp is honest and lets the user decide.
//
// Dismissal still hides the card via localStorage; users can bring it
// back by clearing storage, but the more common path is "install on a
// new device" which goes through /account/extension directly.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Puzzle, X } from "lucide-react";
import { storeHref, storeIsExternal } from "@/lib/extension/storeUrl";

const DISMISS_KEY = "english-practice:extension-card-dismissed";

interface Props {
  /** Most recent last_used_at across the user's active tokens, or null
   *  if no token has ever been used (or no tokens exist). */
  lastUsedAt: Date | null;
}

export function ExtensionCard({ lastUsedAt }: Props) {
  const [dismissed, setDismissed] = useState(false);
  // Hydration-safe: localStorage isn't available during SSR. The first
  // render returns dismissed=false; the effect upgrades to the real
  // value on mount.
  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");
  }, []);

  // Relative time computed client-side and re-bound on mount so SSR
  // doesn't bake a stale "5 minutes ago" into the HTML. Before mount
  // we render an empty status line — same height, no layout shift.
  const [statusLine, setStatusLine] = useState<string>("");
  useEffect(() => {
    setStatusLine(formatStatus(lastUsedAt));
  }, [lastUsedAt]);

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  }

  if (dismissed) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-coral-soft)] text-[var(--color-coral)]">
        <Puzzle className="h-5 w-5" />
      </div>
      <div className="flex-1">
        <p className="text-sm font-semibold tracking-tight">Translate, explain, and save from any webpage</p>
        <p className="text-sm text-[var(--color-ink-2)]">
          Install the FluentWith browser extension. Translate any sentence, look up words, click any word in a YouTube caption — save what&apos;s worth practicing.
        </p>
        {/* Reserve a line so the card height doesn't jitter when the
            client effect upgrades the placeholder to real text. */}
        <p className="mt-1 text-xs text-[var(--color-mute)]" aria-live="polite">
          {statusLine || " "}
        </p>
      </div>
      {/* Two CTAs: "Add to Chrome" sends the user to the Web Store
          listing (external when NEXT_PUBLIC_CHROME_STORE_URL is set,
          falling back to the /extension marketing page otherwise);
          "Get token" jumps to /account/extension where the user pastes
          their personal access token into the extension's Options page.
          On narrow viewports the buttons stack vertically so two pills
          + the dismiss X don't overflow. */}
      <div className="flex items-center gap-2">
        <div className="flex flex-1 flex-col gap-2 sm:flex-none sm:flex-row sm:items-center">
          {storeIsExternal() ? (
            <a
              href={storeHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              Add to Chrome <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          ) : (
            <Link
              href={storeHref()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              Add to Chrome
            </Link>
          )}
          <Link
            href="/account/extension"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-[var(--color-ink-2)] underline decoration-[var(--color-mute)] underline-offset-4 hover:text-[var(--color-ink)] hover:decoration-[var(--color-ink)]"
          >
            Get token
          </Link>
        </div>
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

/** "Last used 2h ago" / "Never used yet" / "Last used Apr 14" for stale
 *  activity. Returned in past tense; the card already labels it as a
 *  status line. */
function formatStatus(lastUsedAt: Date | null): string {
  if (!lastUsedAt) return "Never used yet — install on this device to start saving.";
  const diffMs = Date.now() - lastUsedAt.getTime();
  if (diffMs < 0) return "Last used just now"; // clock skew safety
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return "Last used just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `Last used ${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `Last used ${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `Last used ${day}d ago`;
  // > 30 days: prefer an absolute date over "2mo ago" — at that age the
  // user is probably wondering when, not how long.
  return `Last used ${lastUsedAt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: lastUsedAt.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  })}`;
}
