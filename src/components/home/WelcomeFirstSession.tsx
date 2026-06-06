"use client";

// Welcome screen for users who have ZERO finished sessions.
//
// Goal: get them into their first session in under 60 seconds with a
// clear understanding of (a) what to do, (b) what they'll get back.
// One primary CTA, one escape hatch. Nothing else competes for attention.
//
// Why Casual mode for the first session: it's the lowest-pressure
// scenario. Interview / Workplace are too high-stakes for someone who
// hasn't even spoken yet. Casual lets them warm up.
//
// We don't store a "dismissed" flag - once they finish their first
// session, this component never renders again (the server-side
// endedSessionCount becomes ≥ 1).

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Mic, FileText, Sparkles, MessageCircle, ChevronDown } from "lucide-react";
import type { Difficulty } from "@/lib/modes";

interface Props {
  /** From users.defaultDifficulty (set during onboarding). The CTA
   *  deep-links to Casual mode at this level. */
  difficulty: Difficulty;
  /** First name from auth (split off the OAuth display name). Used in the
   *  greeting; null on email-only accounts is fine. */
  firstName: string | null;
  /** Goal text the user typed during onboarding. Echoed back so they see
   *  the app remembered. Sanitized in formatUserContextBlock - but we
   *  also defensively cap length here for display safety. */
  primaryGoal: string | null;
}

const STEPS: { icon: typeof Mic; title: string; body: string }[] = [
  {
    icon: Mic,
    title: "Tap the mic and speak",
    body: "Don't worry about being perfect. Just talk. The AI replies in voice; you respond. 5–10 minutes is plenty for a first session.",
  },
  {
    icon: FileText,
    title: "Read your report",
    body: "Pace, fluency, vocabulary upgrades, recurring patterns - all specific. No generic 'good job'.",
  },
  {
    icon: Sparkles,
    title: "Try a drill",
    body: "Two-minute exercises generated from your weak spots. Repeat tomorrow and you'll feel the improvement.",
  },
];

export function WelcomeFirstSession({ difficulty, firstName, primaryGoal }: Props) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const ctaHref = `/app/practice/casual?difficulty=${difficulty}`;

  // Trim the goal for display - formatUserContextBlock already sanitizes
  // it for the LLM; this is just for visual safety in case a user typed
  // a paragraph during onboarding.
  const displayGoal = primaryGoal ? primaryGoal.replace(/\s+/g, " ").trim().slice(0, 120) : null;

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="flex flex-col items-center gap-4 pt-4 text-center sm:gap-6 sm:pt-6">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-coral-soft)] px-3 py-1 text-xs font-medium text-[var(--color-coral)]">
          <Sparkles className="h-3.5 w-3.5" /> Welcome
        </div>
        <h1 className="max-w-2xl text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl sm:leading-[1.05]">
          {firstName ? `Welcome, ${firstName}.` : "Welcome."} Your first session is one tap away.
        </h1>
        <p className="max-w-xl text-base text-[var(--color-ink-2)] sm:text-lg">
          We&apos;ll start with a casual conversation - the lowest-pressure way to warm up. About 5 minutes.
          Speak naturally, even if your sentences are messy. The report afterward will tell you exactly what to fix.
        </p>

        {displayGoal && (
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 text-sm text-[var(--color-ink-2)]">
            <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">Your goal</span>
            <p className="mt-1 leading-snug">{displayGoal}</p>
          </div>
        )}

        <Link
          href={ctaHref}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-7 py-3.5 text-base font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          Start your first session <ArrowRight className="h-4 w-4" />
        </Link>
        <p className="text-xs text-[var(--color-mute)]">
          Allow microphone access when your browser asks. We don&apos;t share recordings.
        </p>
      </section>

      {/* ── What to expect (3 steps) ─────────────────────────────────── */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {STEPS.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.title}
              className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-paper-2)]">
                <Icon className="h-4 w-4 text-[var(--color-coral)]" />
              </div>
              <h3 className="text-sm font-semibold tracking-tight">{s.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{s.body}</p>
            </div>
          );
        })}
      </section>

      {/* ── Tips for the first session ────────────────────────────────── */}
      <section className="rounded-2xl bg-[var(--color-paper-2)] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <MessageCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-coral)]" />
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold tracking-tight">Three tips before you start</h3>
            <ul className="flex flex-col gap-1.5 text-sm text-[var(--color-ink-2)]">
              <li>
                <strong>Don&apos;t plan in advance.</strong> Speak whatever comes out. Hesitations are the data we
                need - the report is built around fixing them.
              </li>
              <li>
                <strong>Use headphones if you have them.</strong> Stops the AI&apos;s voice from bleeding into your
                recording.
              </li>
              <li>
                <strong>Edit the textarea before sending.</strong> If transcription mishears a word, just fix it -
                takes a second and keeps the conversation accurate.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ── Skip the warm-up ──────────────────────────────────────────── */}
      <section className="flex flex-col items-center gap-3 text-center">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          Or pick a different starting point
          <ChevronDown className={`h-4 w-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
        </button>
        {showAdvanced && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5">
            <p className="max-w-md text-sm text-[var(--color-ink-2)]">
              We recommend Casual mode for your first session, but if you have something specific coming up
              this week, jump straight in:
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href={`/app/practice/interview?difficulty=${difficulty}`}
                className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--color-line)]"
              >
                Interview
              </Link>
              <Link
                href={`/app/practice/workplace?difficulty=${difficulty}`}
                className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--color-line)]"
              >
                Workplace
              </Link>
              <Link
                href="/app/reading"
                className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--color-line)]"
              >
                Reading aloud
              </Link>
              <Link
                href={`/app/practice/storytelling?difficulty=${difficulty}`}
                className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--color-line)]"
              >
                Storytelling
              </Link>
            </div>
            <p className="text-[11px] text-[var(--color-mute)]">
              You can switch modes anytime from the home dashboard.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}