"use client";

// "Today" card on the home dashboard.
//
// One recommendation, picked from a priority chain:
//   1. {N} items due for review  → /app/saved/review?mode=daily
//   2. Try {nextSuggestedMode}    → /app/practice/{mode}
//   3. Generic casual practice    → /app/practice/casual
//
// The card answers "what should I do right now?" in one glance.

import Link from "next/link";
import { ArrowRight, Bookmark, Flame, GraduationCap, MessageCircle, Music, Repeat, Sparkles, Video, type LucideIcon } from "lucide-react";
import type { ModeId } from "@/lib/modes";

interface Props {
  /** Items currently due for SRS review. 0 if none. */
  dueCount: number;
  /** The next-mode suggestion. Null when the user has tried everything
   *  or is outside the suggestion window. */
  suggestedMode: { id: ModeId; label: string; suggestionReason: string } | null;
  /** First name of the user, for the greeting. */
  firstName: string | null;
  /** The user's chosen difficulty (drives deep-link query). */
  difficulty: string;
  /** Whether the user has any sessions yet (used to soften the
   *  greeting on first arrival). */
  hasAnySessions: boolean;
  /** True if the user has ever exchanged a message with the coach.
   *  When false (and the user isn't first-time and has no due review
   *  AND no mode suggestion), we surface a "meet your coach" nudge
   *  card at priority 4. Dismissable via localStorage so the user
   *  isn't pestered after they've seen it once. */
  hasCoachActivity?: boolean;
}

interface Variant {
  /** Coral = highest-priority "today's job" (review). Neutral = lower
   *  priority recommendation (try next, or generic). */
  tone: "coral" | "neutral";
  kicker: string;
  body: React.ReactNode;
  cta: string;
  href: string;
  icon: LucideIcon;
}

export function TodayCard({ dueCount, suggestedMode, firstName, difficulty, hasAnySessions, hasCoachActivity }: Props) {
  const greeting = firstName ? `Welcome back, ${firstName}.` : "Welcome back.";
  const variant = pickVariant({ dueCount, suggestedMode, difficulty, hasAnySessions, hasCoachActivity: hasCoachActivity ?? false });

  const Icon = variant.icon;
  const isCoral = variant.tone === "coral";

  return (
    <Link
      href={variant.href}
      className={[
        "group flex flex-col overflow-hidden rounded-3xl border transition sm:flex-row sm:items-stretch",
        isCoral
          ? "border-[var(--color-coral)]/30 bg-[var(--color-coral-soft)] hover:border-[var(--color-coral)]/60"
          : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:border-[var(--color-ink-2)]",
      ].join(" ")}
    >
      <div className="flex flex-1 flex-col gap-1.5 p-5 sm:gap-1 sm:p-6">
        {/* Mobile: kicker + small icon on the same row, anchoring the
            header visually so the card doesn't feel empty. Desktop:
            kicker only — the big right-side icon does the visual work. */}
        <div className="flex items-center gap-2">
          <span
            className={[
              "text-[10px] font-semibold uppercase tracking-wider",
              isCoral ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]",
            ].join(" ")}
          >
            {variant.kicker}
          </span>
          <Icon
            className={[
              "h-4 w-4 sm:hidden",
              isCoral ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]",
            ].join(" ")}
          />
        </div>
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
          {greeting}
        </h2>
        <div className="text-sm text-[var(--color-ink-2)] sm:text-base">
          {variant.body}
        </div>
        {/* CTA: full-width on mobile (proper tap target), inline-pill
            on desktop. */}
        <span
          className={[
            "mt-3 inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition group-hover:translate-x-0.5 sm:mt-2 sm:self-start sm:py-1.5",
            isCoral
              ? "bg-[var(--color-coral)] text-white"
              : "bg-[var(--color-ink)] text-[var(--color-paper)]",
          ].join(" ")}
        >
          {variant.cta} <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
      {/* Desktop-only side art. Stacking on mobile would steal vertical
          space without adding info. */}
      <div
        className={[
          "hidden items-center justify-center px-6 sm:flex",
          isCoral ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]",
        ].join(" ")}
      >
        <Icon className="h-12 w-12" />
      </div>
    </Link>
  );
}

function pickVariant({
  dueCount, suggestedMode, difficulty, hasAnySessions, hasCoachActivity,
}: Omit<Props, "firstName"> & { hasCoachActivity: boolean }): Variant {
  // Priority 1: Review due items. Highest value when present.
  if (dueCount > 0) {
    return {
      tone: "coral",
      kicker: "Today",
      body: (
        <>
          {dueCount === 1
            ? "1 saved word is due for review."
            : `${dueCount} saved items are due for review.`}
          {" "}A few minutes now keeps them from slipping.
        </>
      ),
      cta: "Start review",
      href: "/app/saved/review?mode=daily",
      icon: Bookmark,
    };
  }

  // Priority 2: Mode suggestion. Caller passes null outside the
  // 1-4-sessions window.
  if (suggestedMode) {
    const href = suggestedMode.id === "reading"
      ? "/app/reading"
      : suggestedMode.id === "video"
        ? "/app/video"
        : `/app/practice/${suggestedMode.id}?difficulty=${difficulty}`;
    return {
      tone: "neutral",
      kicker: "Try next",
      body: (
        <>
          <strong className="text-[var(--color-ink)]">{suggestedMode.label}</strong>
          {" "}— {suggestedMode.suggestionReason}
        </>
      ),
      cta: "Start",
      href,
      icon: Sparkles,
    };
  }

  // Priority 3: "Meet your coach" nudge. Fires only when the user
  // has at least one session AND has never opened the coach. This is
  // the discovery surface for the coach — once the user actually
  // chats with it (hasCoachActivity becomes true), this card never
  // fires again. Suppressed when there's a stronger signal (review
  // due, mode suggestion). Lives between Priority 2 and the
  // day-of-week fallback so it doesn't displace either.
  if (hasAnySessions && !hasCoachActivity) {
    return {
      tone: "neutral",
      kicker: "Try this",
      body: (
        <>
          Meet your <strong className="text-[var(--color-ink)]">personal coach</strong> — they know your saved words, recent mistakes, and streak. Quizzes, flashcards, and progress reviews on demand.
        </>
      ),
      cta: "Open coach",
      href: "/app/coach",
      icon: GraduationCap,
    };
  }

  // Priority 4: Generic. The user has tried everything or has 5+
  // sessions, so we're past the suggestion window. Rotate the prompt
  // by UTC day-of-week so the same user doesn't see the same card all
  // week. All variants nudge toward concrete actions; casual practice
  // is the most-common fallback but not the only one.
  return pickFallback({ difficulty, hasAnySessions });
}

interface FallbackArgs {
  difficulty: string;
  hasAnySessions: boolean;
}

/** Day-of-week keyed fallback variants. UTC-based so the same calendar
 *  date renders the same card for every user worldwide — matches how
 *  the WOTD picker chooses words. The first-time variant (no sessions
 *  yet) is treated separately because the copy is fundamentally
 *  different ("Start your first" vs. "Keep going"). */
function pickFallback({ difficulty, hasAnySessions }: FallbackArgs): Variant {
  if (!hasAnySessions) {
    return {
      tone: "neutral",
      kicker: "Today",
      body: "Start with a short casual conversation. The first session takes about five minutes.",
      cta: "Start casual",
      href: `/app/practice/casual?difficulty=${difficulty}`,
      icon: MessageCircle,
    };
  }
  // 7 variants, one per day. Order is stable; the day index drives the
  // pick. Using UTC keeps it server-render-safe (no timezone drift
  // between SSR and client).
  const dayIdx = new Date().getUTCDay(); // 0..6
  const variants: Variant[] = [
    // Sun: review nudge — sets the week up.
    {
      tone: "neutral",
      kicker: "Today",
      body: "Sunday warm-up. Review yesterday's saved words before they slip.",
      cta: "Open review",
      href: "/app/saved/review?mode=daily",
      icon: Repeat,
    },
    // Mon: casual default — Monday energy, low-stakes.
    {
      tone: "neutral",
      kicker: "Today",
      body: "A casual chat to start the week. Five minutes, low stakes.",
      cta: "Start casual",
      href: `/app/practice/casual?difficulty=${difficulty}`,
      icon: MessageCircle,
    },
    // Tue: try a video — different texture from chat.
    {
      tone: "neutral",
      kicker: "Today",
      body: "Pick a short video and tap any word you don't know. Builds vocab from authentic speech.",
      cta: "Browse videos",
      href: "/app/video",
      icon: Video,
    },
    // Wed: workplace — mid-week, productive register.
    {
      tone: "neutral",
      kicker: "Today",
      body: "Practice a workplace scenario — standups, status updates, asking for help.",
      cta: "Start workplace",
      href: `/app/practice/workplace?difficulty=${difficulty}`,
      icon: Sparkles,
    },
    // Thu: reading aloud — pronunciation feedback.
    {
      tone: "neutral",
      kicker: "Today",
      body: "Read a passage aloud and get instant pronunciation feedback. Five minutes.",
      cta: "Start reading",
      href: "/app/reading",
      icon: Music,
    },
    // Fri: storytelling — end-of-week, expressive.
    {
      tone: "neutral",
      kicker: "Today",
      body: "Tell a 2-minute story. Trains pacing, transitions, and listener engagement.",
      cta: "Start storytelling",
      href: `/app/practice/storytelling?difficulty=${difficulty}`,
      icon: Flame,
    },
    // Sat: drills — light weekend pass.
    {
      tone: "neutral",
      kicker: "Today",
      body: "A quick drills round — fill-in-the-blanks and vocab swaps from your past mistakes.",
      cta: "Open drills",
      href: "/app/drills",
      icon: Sparkles,
    },
  ];
  return variants[dayIdx]!;
}
