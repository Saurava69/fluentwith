"use client";

// Client island for the account page. Was originally just a thin
// shell with the export + delete cards; now it also surfaces (and
// lets the user edit) the three profile answers they gave during
// onboarding — primary goal, native language, default difficulty.
//
// Same endpoint and same payload shape as the coach settings sheet
// (/api/me/onboarding accepts a partial patch). The values shown
// here, the values the coach reads on every turn, and the values
// the practice modes use as their defaults are all the same row in
// the `users` table — so editing here updates everywhere.
//
// Layout (top to bottom):
//   1. Profile card        — name + email (read-only) + 3 editable fields.
//   2. Browser extension   — link to token management.
//   3. Export your data    — email-us copy (the self-serve flow was
//                             removed).
//   4. Delete account      — danger zone, type-to-confirm.

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Mail, Puzzle, Trash2, User } from "lucide-react";
import { PageTitle } from "@/components/nav/PageTitle";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import type { Difficulty } from "@/lib/modes";

// Same set the onboarding flow ships, in the same order. Kept in sync
// manually because onboarding's copy is its own concern (e.g. it has
// "Other" as the trailing chip there for the open-ended case).
const LANGUAGES = [
  "Hindi", "Spanish", "Mandarin", "Arabic", "Portuguese", "Bengali", "Russian",
  "Japanese", "French", "German", "Korean", "Vietnamese", "Turkish", "Tamil",
  "Telugu", "Marathi", "Punjabi", "Gujarati",
];

const DIFFICULTIES: Array<{ id: Difficulty; label: string; body: string }> = [
  { id: "beginner", label: "Beginner", body: "Simple words, slow pace, lots of help." },
  { id: "intermediate", label: "Intermediate", body: "Everyday English with idioms and follow-ups." },
  { id: "advanced", label: "Advanced", body: "Idiomatic, fast, pushed harder." },
];

interface Profile {
  name: string | null;
  email: string;
  defaultDifficulty: Difficulty;
  nativeLanguage: string | null;
  primaryGoal: string | null;
}

interface Props {
  profile: Profile;
}

export function AccountSettings({ profile }: Props) {
  const router = useRouter();

  // ─── Profile editor state ─────────────────────────────────────────
  // We don't track a separate "isDirty" — Save is gated on whether
  // any field actually differs from the server-rendered initial.
  const [primaryGoal, setPrimaryGoal] = useState(profile.primaryGoal ?? "");
  const [nativeLanguage, setNativeLanguage] = useState(profile.nativeLanguage ?? "");
  const [difficulty, setDifficulty] = useState<Difficulty>(profile.defaultDifficulty);
  const [savedSnapshot, setSavedSnapshot] = useState<Profile>(profile);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isDirty =
    (primaryGoal.trim() || null) !== (savedSnapshot.primaryGoal ?? null) ||
    (nativeLanguage.trim() || null) !== (savedSnapshot.nativeLanguage ?? null) ||
    difficulty !== savedSnapshot.defaultDifficulty;

  async function onSaveProfile() {
    if (!isDirty || saving) return;
    setSaving(true);
    setSaveError(null);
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
      // Snapshot the just-saved values so isDirty resets cleanly.
      setSavedSnapshot({
        ...savedSnapshot,
        primaryGoal: primaryGoal.trim() || null,
        nativeLanguage: nativeLanguage.trim() || null,
        defaultDifficulty: difficulty,
      });
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  // ─── Delete-account state ─────────────────────────────────────────
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirm, setConfirm] = useState("");

  async function onDelete() {
    if (confirm.toLowerCase() !== "delete") return;
    setDeleting(true);
    try {
      const res = await fetch("/api/me", { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      setDeleted(true);
      // Force a reload so the session cookie is gone and middleware bounces.
      setTimeout(() => router.replace("/"), 1500);
    } catch (e) {
      console.error(e);
      setDeleting(false);
    }
  }

  if (deleted) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Account scheduled for deletion.</h1>
        <p className="text-sm text-[var(--color-ink-2)]">
          You can restore it by signing in within 30 days. After that we hard-delete everything.
          Redirecting…
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Account" />

      {/* ── Profile ─────────────────────────────────────────────────
          Read-only identity (name + email — set by the auth provider)
          followed by the three onboarding answers, each editable. The
          coach reads these on every turn and practice modes use the
          difficulty as a default, so updating here propagates everywhere
          immediately. */}
      <Card>
        <CardBody className="flex flex-col gap-5 pt-5">
          <SectionHeader icon={<User className="h-4 w-4" />} title="Profile" />

          {/* Identity row. We surface name + email as static text —
              they're owned by the auth provider (Google), not editable
              from this page. The visual hierarchy makes it clear at a
              glance who's signed in. */}
          <div className="flex flex-col gap-1 rounded-xl bg-[var(--color-paper-2)] px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold tracking-tight text-[var(--color-ink)]">
                {profile.name ?? "—"}
              </span>
              <span className="text-xs text-[var(--color-mute)]">From sign-in</span>
            </div>
            <span className="font-mono text-xs text-[var(--color-ink-2)]">{profile.email}</span>
          </div>

          {/* Onboarding answers — the three fields users gave us
              during sign-up. Same shape and same endpoint as the coach
              settings sheet (CoachSettingsSheet.tsx). */}
          <div className="flex flex-col gap-4">
            <Field label="Primary learning goal" hint="One sentence. The coach reads this on every turn and quietly tunes drills toward it.">
              <textarea
                value={primaryGoal}
                onChange={(e) => setPrimaryGoal(e.target.value)}
                rows={2}
                maxLength={280}
                placeholder="e.g. Pass my visa interview in 4 weeks. Or, sound natural in standups at work."
                className="w-full resize-none rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-ink)] focus:ring-1 focus:ring-[var(--color-ink)]"
              />
            </Field>

            <Field label="Native language" hint="Helps the coach spot interference patterns from your L1 (e.g., article use, prepositions).">
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={nativeLanguage}
                  onChange={(e) => setNativeLanguage(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Hindi, Spanish, Mandarin"
                  className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-ink)] focus:ring-1 focus:ring-[var(--color-ink)]"
                />
                {/* Quick-pick chips for the most common L1s — typing
                    works too, but most users just want to tap. */}
                <div className="flex flex-wrap gap-1.5">
                  {LANGUAGES.map((l) => {
                    const active = nativeLanguage.trim().toLowerCase() === l.toLowerCase();
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setNativeLanguage(active ? "" : l)}
                        className={`rounded-full border px-3 py-1 text-xs transition ${
                          active
                            ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                            : "border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:border-[var(--color-ink-2)]"
                        }`}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Field>

            <Field label="Default difficulty" hint="Where most sessions start. You can still pick a different difficulty per session.">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DIFFICULTIES.map((d) => {
                  const active = difficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      aria-pressed={active}
                      className={`flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                          : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:border-[var(--color-ink-2)]"
                      }`}
                    >
                      <span className="text-sm font-semibold">{d.label}</span>
                      <span className={`text-xs leading-snug ${active ? "opacity-90" : "text-[var(--color-mute)]"}`}>
                        {d.body}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Field>
          </div>

          {/* Action row — Save button on the right, transient "Saved"
              flash on success, error message inline. Save is disabled
              when nothing changed so accidental clicks don't burn the
              endpoint. */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--color-line)] pt-4">
            <div className="text-xs text-[var(--color-mute)]" aria-live="polite">
              {saveError ? (
                <span className="text-[var(--color-bad)]">Couldn&apos;t save: {saveError}</span>
              ) : savedFlash ? (
                <span className="inline-flex items-center gap-1 text-[var(--color-ink-2)]">
                  <Check className="h-3.5 w-3.5" /> Saved
                </span>
              ) : isDirty ? (
                <span>Unsaved changes</span>
              ) : null}
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={onSaveProfile}
              disabled={!isDirty || saving}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* ── Browser extension ──────────────────────────────────────── */}
      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <SectionHeader icon={<Puzzle className="h-4 w-4" />} title="Browser extension" />
          <p className="text-sm text-[var(--color-ink-2)]">
            Select any word or sentence on a webpage and save it straight into your FluentWith
            account. Generate a token here to connect the extension.
          </p>
          <div>
            <Link
              href="/account/extension"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-2 text-sm font-medium hover:bg-[var(--color-line)]"
            >
              Manage extension tokens
            </Link>
          </div>
        </CardBody>
      </Card>

      {/* ── Export ─────────────────────────────────────────────────── */}
      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <SectionHeader icon={<Mail className="h-4 w-4" />} title="Export your data" />
          <p className="text-sm text-[var(--color-ink-2)]">
            Want a copy of everything we have for you — sessions, messages, mistakes, drills,
            attempts, goals, and snapshots? Email{" "}
            <a
              href="mailto:support@fluentwith.com?subject=Data%20export%20request"
              className="font-medium underline underline-offset-4 hover:text-[var(--color-ink)]"
            >
              support@fluentwith.com
            </a>{" "}
            from your account address and we&apos;ll send you a JSON dump.
          </p>
        </CardBody>
      </Card>

      {/* ── Danger zone ────────────────────────────────────────────── */}
      <Card className="border-[var(--color-bad)]/20">
        <CardBody className="flex flex-col gap-3 pt-5">
          <SectionHeader icon={<Trash2 className="h-4 w-4" />} title="Delete account" tone="bad" />
          <p className="text-sm text-[var(--color-ink-2)]">
            This marks your account for deletion. Your sessions, messages, mistakes, drills, and snapshots
            are hard-deleted within 30 days. <strong>You can change your mind</strong> by signing in again
            within those 30 days — we&apos;ll show you a restore screen.
          </p>
          <p className="text-sm text-[var(--color-ink-2)]">
            Type{" "}
            <code className="rounded bg-[var(--color-paper-2)] px-1 py-0.5 font-mono text-xs">delete</code>{" "}
            to confirm.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="delete"
              disabled={deleting}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-bad)] focus:outline-none disabled:opacity-50"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={onDelete}
              disabled={confirm.toLowerCase() !== "delete" || deleting}
            >
              <Trash2 className="h-4 w-4" /> {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </div>
        </CardBody>
      </Card>
    </main>
  );
}

// ─── Local visual primitives ──────────────────────────────────────────────
//
// Kept in this file rather than extracted because they're tightly coupled
// to the page's typography. If a second settings-style page ever wants
// the same look, lift them into /components/ui/.

function SectionHeader({
  icon,
  title,
  tone = "default",
}: {
  icon?: React.ReactNode;
  title: string;
  tone?: "default" | "bad";
}) {
  const color = tone === "bad" ? "text-[var(--color-bad)]" : "text-[var(--color-ink)]";
  return (
    <div className={`flex items-center gap-2 ${color}`}>
      {icon}
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-[var(--color-ink-2)]">{label}</span>
      {children}
      {hint && <span className="text-xs leading-relaxed text-[var(--color-mute)]">{hint}</span>}
    </div>
  );
}
