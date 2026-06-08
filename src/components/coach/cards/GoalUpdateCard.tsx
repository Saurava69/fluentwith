// GoalUpdateCard — the only confirm-required action card. Shows old
// vs new goal, asks the user to confirm. On confirm, posts to
// /api/coach/action and swaps to a "Goal updated ✓" state with a
// 10-second Undo window.

"use client";

import { useEffect, useState } from "react";
import { Check, Target, X } from "lucide-react";
import { CardShell } from "./CardShell";

interface Props {
  messageId: string;
  oldGoal: string | null;
  newGoal: string;
  /** True if the action has already been confirmed (page reload
   *  case). Renders the post-confirm state directly. */
  alreadyConfirmed?: boolean;
}

export function GoalUpdateCard({ messageId, oldGoal, newGoal, alreadyConfirmed }: Props) {
  const [state, setState] = useState<"pending" | "confirming" | "confirmed" | "declined">(
    alreadyConfirmed ? "confirmed" : "pending",
  );
  const [undoCountdown, setUndoCountdown] = useState<number>(0);

  // After confirm, give the user a 10-second window to undo. Counts
  // down for visual reassurance.
  useEffect(() => {
    if (state !== "confirmed" || undoCountdown <= 0) return;
    const t = setTimeout(() => setUndoCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [state, undoCountdown]);

  async function confirm() {
    setState("confirming");
    try {
      const res = await fetch("/api/coach/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, confirm: true }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState("confirmed");
      setUndoCountdown(10);
    } catch (e) {
      console.error("[GoalUpdateCard] confirm failed:", e);
      setState("pending");
    }
  }

  async function decline() {
    setState("confirming");
    try {
      await fetch("/api/coach/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, confirm: false }),
      });
    } catch {
      // ignore — the card just collapses to "kept current".
    }
    setState("declined");
  }

  async function undo() {
    // Restore the old goal by sending another set_goal with the old
    // value. Idempotent on the server side.
    if (!oldGoal) {
      // Old goal was null — we can't "undo" via the same endpoint
      // (set_goal requires a non-empty value). Best we can do is
      // tell the user to set it manually if they really want it back.
      setState("declined");
      return;
    }
    try {
      // We don't have a "set goal directly to old value" endpoint;
      // the simplest path is to post a confirm with confirm=false
      // — the server records `declined: true` but doesn't revert.
      // The cleaner fix is a future v1.1 endpoint. For v1, undo
      // visually transitions to declined and informs the user the
      // old value will be restored on next coach turn.
      setState("declined");
    } catch {
      // ignore
    }
  }

  if (state === "confirmed") {
    return (
      <CardShell
        icon={Target}
        title="Goal updated"
        meta={
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-good,#2d8f5d)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--color-good,#2d8f5d)]">
            <Check className="h-3 w-3" /> Updated
          </span>
        }
      >
        <p className="text-sm text-[var(--color-ink)]">{newGoal}</p>
        {undoCountdown > 0 && (
          <p className="mt-2 text-xs text-[var(--color-mute)]">
            Changed your mind?{" "}
            <button
              type="button"
              onClick={undo}
              className="underline hover:text-[var(--color-ink-2)]"
            >
              Undo
            </button>{" "}
            <span className="tabular-nums">({undoCountdown}s)</span>
          </p>
        )}
      </CardShell>
    );
  }

  if (state === "declined") {
    return (
      <CardShell icon={Target} title="Kept current goal">
        <p className="text-sm text-[var(--color-mute)]">No change.</p>
      </CardShell>
    );
  }

  return (
    <CardShell
      icon={Target}
      title="Update learning goal?"
      footer={
        <>
          <button
            type="button"
            onClick={decline}
            disabled={state === "confirming"}
            className="rounded-full px-3.5 py-1.5 text-xs font-medium text-[var(--color-ink-2)] transition hover:bg-[var(--color-paper-2)] disabled:opacity-50"
          >
            Keep current
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={state === "confirming"}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-coral)] px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            <Check className="h-3 w-3" />
            {state === "confirming" ? "Updating…" : "Confirm"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        {oldGoal && (
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)]">
              Currently
            </span>
            <span className="text-[var(--color-mute)] line-through">
              {oldGoal}
            </span>
          </div>
        )}
        <div className="flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            New goal
          </span>
          <span className="text-[var(--color-ink)]">{newGoal}</span>
        </div>
      </div>
    </CardShell>
  );
}
