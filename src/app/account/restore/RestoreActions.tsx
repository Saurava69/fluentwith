"use client";

// Client island for the /account/restore actions. The parent page is a
// server component that decides what to render; this just owns the two
// buttons + their confirm-and-fetch logic.
//
// Why a separate client component: the parent is a server component that
// can't carry useState. Splitting keeps the parent SSR-only (so the
// "you're pending deletion" check can't leak through a client cache).

import { useState } from "react";
import { CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";

type Phase = "idle" | "restoring" | "purging" | "purged" | "error";

export function RestoreActions() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [confirmingPurge, setConfirmingPurge] = useState(false);

  async function handleRestore() {
    setPhase("restoring");
    setError(null);
    try {
      const res = await fetch("/api/me/restore", { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Restore failed (${res.status})`);
      }
      // Hard navigate so all server components re-fetch (including the
      // cached deletedAt). router.refresh() alone won't bust the
      // requireAuth cache from this client view.
      window.location.href = "/app";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't restore.");
      setPhase("error");
    }
  }

  async function handlePurge() {
    setPhase("purging");
    setError(null);
    try {
      const res = await fetch("/api/me/purge-now", { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Purge failed (${res.status})`);
      }
      setPhase("purged");
      // Give the user a moment to read the success state, then send
      // them to the marketing page (signed-out flow).
      setTimeout(() => {
        window.location.href = "/";
      }, 1800);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete.");
      setPhase("error");
    }
  }

  if (phase === "purged") {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl bg-[color-mix(in_oklab,var(--color-good),white_92%)] px-4 py-3 text-center text-sm text-[var(--color-good)]">
        <CheckCircle2 className="h-5 w-5" />
        <span>Account deleted. Redirecting…</span>
      </div>
    );
  }

  return (
    <>
      {/* Primary: restore - green, prominent. */}
      <button
        type="button"
        onClick={handleRestore}
        disabled={phase === "restoring" || phase === "purging"}
        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-ink)] px-4 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)] disabled:opacity-50"
      >
        {phase === "restoring" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Restoring…
          </>
        ) : (
          <>Restore my account - keep all my data</>
        )}
      </button>

      {/* Secondary: hard-delete - needs explicit confirm to avoid
          accidental clicks. Once confirmingPurge is true, the button
          color flips to bad and the label is unambiguous. */}
      {!confirmingPurge ? (
        <button
          type="button"
          onClick={() => setConfirmingPurge(true)}
          disabled={phase === "restoring"}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 text-sm font-medium text-[var(--color-bad)] hover:bg-[color-mix(in_oklab,var(--color-bad),white_94%)] disabled:opacity-50"
        >
          Permanently delete now
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-2xl border border-[var(--color-bad)]/30 bg-[color-mix(in_oklab,var(--color-bad),white_94%)] p-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-bad)]" />
            <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
              This deletes everything immediately - every session, recording, drill, and your account
              itself. <strong>Cannot be undone.</strong>
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmingPurge(false)}
              disabled={phase === "purging"}
              className="flex-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-xs font-medium hover:bg-[var(--color-line)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handlePurge}
              disabled={phase === "purging"}
              className="flex-1 rounded-xl bg-[var(--color-bad)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {phase === "purging" ? (
                <>
                  <Loader2 className="mr-1 inline h-3 w-3 animate-spin" /> Deleting…
                </>
              ) : (
                <>Yes, delete forever</>
              )}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-3 py-2 text-xs text-[var(--color-bad)]">
          {error}
        </div>
      )}
    </>
  );
}
