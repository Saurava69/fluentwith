// Coach settings sheet — slide-up modal hosting the three onboarding
// fields (primaryGoal, nativeLanguage, defaultDifficulty) so the user
// can edit them without leaving the coach surface.
//
// Posts to the existing /api/me/onboarding endpoint (which already
// accepts these fields as optional patches). On success, closes and
// triggers an `onSaved` callback so the parent can refresh — the new
// values feed the next coach turn's system prompt.
//
// Visual: dim backdrop + bottom-sheet on mobile, centered-card on
// desktop. Matches the muted typography of the rest of the coach
// surface (no coral, no heavy chrome).

"use client";

import { useEffect, useState } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initial: {
    primaryGoal: string | null;
    nativeLanguage: string | null;
    defaultDifficulty: "beginner" | "intermediate" | "advanced";
  };
}

export function CoachSettingsSheet({ open, onClose, onSaved, initial }: Props) {
  const [primaryGoal, setPrimaryGoal] = useState(initial.primaryGoal ?? "");
  const [nativeLanguage, setNativeLanguage] = useState(initial.nativeLanguage ?? "");
  const [difficulty, setDifficulty] = useState<Props["initial"]["defaultDifficulty"]>(
    initial.defaultDifficulty,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-sync local state when the parent re-opens with fresh values
  // (e.g. after a save round-trip). Guarded on `open` so typing isn't
  // clobbered mid-edit.
  useEffect(() => {
    if (!open) return;
    setPrimaryGoal(initial.primaryGoal ?? "");
    setNativeLanguage(initial.nativeLanguage ?? "");
    setDifficulty(initial.defaultDifficulty);
    setError(null);
  }, [open, initial.primaryGoal, initial.nativeLanguage, initial.defaultDifficulty]);

  // Esc-to-close — matches the rest of the app's modal pattern.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/me/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryGoal: primaryGoal.trim() || null,
          nativeLanguage: nativeLanguage.trim() || null,
          defaultDifficulty: difficulty,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Coach settings"
    >
      <div
        className="w-full max-w-lg rounded-t-2xl border border-[var(--color-line)] bg-[var(--color-paper)] p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">
          Coach preferences
        </h2>
        <p className="mt-1 text-sm text-[var(--color-mute)]">
          Your coach reads these on every turn. Update anytime.
        </p>

        <div className="mt-5 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-[var(--color-ink-2)]">
              Primary learning goal
            </span>
            <textarea
              value={primaryGoal}
              onChange={(e) => setPrimaryGoal(e.target.value)}
              rows={2}
              maxLength={280}
              placeholder="e.g. pass IELTS speaking, sound natural in tech interviews"
              className="resize-none rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-ink)] focus:ring-1 focus:ring-[var(--color-ink)]"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-[var(--color-ink-2)]">
              Native language
            </span>
            <input
              type="text"
              value={nativeLanguage}
              onChange={(e) => setNativeLanguage(e.target.value)}
              maxLength={40}
              placeholder="e.g. Hindi, Spanish, Mandarin"
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-ink)] focus:ring-1 focus:ring-[var(--color-ink)]"
            />
            <span className="text-xs text-[var(--color-mute)]">
              Helps the coach spot interference patterns from your L1.
            </span>
          </label>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-sm font-medium text-[var(--color-ink-2)]">
              Difficulty
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {(["beginner", "intermediate", "advanced"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDifficulty(opt)}
                  className={`rounded-lg border px-3 py-2 text-sm capitalize transition ${
                    difficulty === opt
                      ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                      : "border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:border-[var(--color-ink-2)]"
                  }`}
                  aria-pressed={difficulty === opt}
                >
                  {opt}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {error && (
          <p className="mt-3 text-sm text-[var(--color-coral)]">
            Couldn&apos;t save: {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg px-3 py-2 text-sm text-[var(--color-ink-2)] hover:text-[var(--color-ink)] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-[var(--color-coral)] px-4 py-2 text-sm font-medium text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
