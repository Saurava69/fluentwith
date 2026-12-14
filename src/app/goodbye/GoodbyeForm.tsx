"use client";

// Client island for the uninstall survey. Keeps page.tsx a server
// component so the shell renders instantly; this form hydrates after.

import { use, useState } from "react";

/** Keep the labels + values in sync with UNINSTALL_REASONS in
 *  src/lib/db/schema/extensionFeedback.ts. The server validates
 *  against that list and rejects mismatches, so adding a new reason
 *  is a two-file change (here + the schema). */
const REASONS: Array<{ value: string; label: string }> = [
  { value: "didnt_use_enough", label: "I didn't use it enough" },
  { value: "missing_feature", label: "It was missing a feature I need" },
  { value: "found_better_alternative", label: "I found a better alternative" },
  { value: "performance_or_bugs", label: "It was slow or buggy" },
  { value: "privacy_concern", label: "I had a privacy concern" },
  { value: "temporary_only", label: "I only needed it briefly" },
  { value: "other", label: "Something else" },
];

export function GoodbyeForm({
  searchParams,
}: {
  searchParams: Promise<{ v?: string }>;
}) {
  // The uninstall URL carries ?v=<extension-version> so we know which
  // version the user was on when they left. React's use() hook unwraps
  // the promise cleanly in the client island.
  const params = use(searchParams);
  const extensionVersion = params?.v?.slice(0, 32) || null;

  const [reason, setReason] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "submitting" }
    | { kind: "done" }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return;
    setState({ kind: "submitting" });
    try {
      const res = await fetch("/api/ext-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason,
          note: note.trim() || null,
          extensionVersion,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setState({ kind: "error", message: body?.error || `Failed (${res.status})` });
        return;
      }
      setState({ kind: "done" });
    } catch (err) {
      setState({
        kind: "error",
        message: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  if (state.kind === "done") {
    return (
      <div
        className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6"
      >
        <p className="text-lg font-medium">Thanks — got it.</p>
        <p className="mt-2 text-[var(--color-ink-2)]">
          Your note will shape what we build next. If you change your mind, the
          extension is always here:{" "}
          <a
            className="underline underline-offset-4"
            href={process.env.NEXT_PUBLIC_CHROME_STORE_URL || "https://chromewebstore.google.com/"}
            target="_blank"
            rel="noopener"
          >
            reinstall from the Chrome Web Store
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium text-[var(--color-ink-2)]">
          Why did you uninstall?
        </legend>
        {REASONS.map((r) => (
          <label
            key={r.value}
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-4 py-3 transition hover:border-[var(--color-coral)]"
          >
            <input
              type="radio"
              name="reason"
              value={r.value}
              checked={reason === r.value}
              onChange={() => setReason(r.value)}
              required
              className="mt-1 h-4 w-4 accent-[var(--color-coral)]"
            />
            <span className="text-sm">{r.label}</span>
          </label>
        ))}
      </fieldset>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium text-[var(--color-ink-2)]">
          Anything else? (optional)
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          maxLength={500}
          placeholder="If there's one thing we should have done differently…"
          className="w-full resize-y rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-4 py-3 text-sm outline-none transition focus:border-[var(--color-coral)]"
        />
        <span className="text-xs text-[var(--color-mute)]">
          {note.length}/500
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!reason || state.kind === "submitting"}
          className="rounded-xl bg-[var(--color-coral)] px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state.kind === "submitting" ? "Sending…" : "Send feedback"}
        </button>
        {state.kind === "error" && (
          <span className="text-sm text-red-600">{state.message}</span>
        )}
      </div>

      <p className="text-xs text-[var(--color-mute)]">
        Anonymous — this form never asks for your name or email. The extension
        version{extensionVersion ? ` (${extensionVersion})` : ""} is included
        so we can tell which release the feedback came from.
      </p>
    </form>
  );
}
