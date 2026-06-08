"use client";

// Home dashboard body. Renders for users with 1+ ended sessions; the
// 0-session welcome path lives in <WelcomeFirstSession>.
//
// Home is the daily landing — it answers "what should I do today" with
// a single Today card, surfaces saved-words progress, and hands the
// user off to the dedicated /app/practice picker for actual mode
// selection. The mode grid no longer lives here; it lives at
// /app/practice so the mobile bottom-tab "Practice" link has a real
// destination.

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { WordOfTheDay } from "@/components/wordOfTheDay/WordOfTheDay";
import { TodayCard } from "@/components/home/TodayCard";
import { ExtensionCard } from "@/components/home/ExtensionCard";
import { RecentlySavedStrip } from "@/components/home/RecentlySavedStrip";
import { DEFAULT_DIFFICULTY, type ModeId } from "@/lib/modes";
import type { Word } from "@/lib/wordOfTheDay/words";
import type { SavedItemRow } from "@/lib/db/schema/video";

interface Props {
  /** Modes the user has at least one ENDED session in. Drives the
   *  TodayCard's mode suggestion. */
  modesCompleted?: ModeId[];
  /** Total ended sessions across all modes. */
  totalSessions?: number;
  wotdWords: Word[];
  wotdDateKey: string;
  /** First name for the Today card greeting. */
  firstName: string | null;
  /** Recently saved items, server-loaded (cap 6). */
  recentSaves: SavedItemRow[];
  /** Items currently due for SRS review. */
  dueCount: number;
  /** Most-recent last_used_at across the user's active extension tokens,
   *  or null if no token has ever been used. The card surfaces the raw
   *  "last used X ago" rather than a binary connected/not-connected. */
  extensionLastUsedAt: Date | null;
  /** True if the user has ever exchanged a message with the coach.
   *  When false, TodayCard surfaces a "meet your coach" nudge. */
  hasCoachActivity: boolean;
}

export function HomeContent({
  modesCompleted = [],
  totalSessions = 0,
  wotdWords,
  wotdDateKey,
  firstName,
  recentSaves,
  dueCount,
  extensionLastUsedAt,
  hasCoachActivity,
}: Props) {
  const suggestedMode = pickSuggestedMode(modesCompleted, totalSessions);

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* 1. Today — single recommendation. The TodayCard's CTAs go
             directly to the relevant destination (review, a specific
             mode, or casual practice), so the user can start from
             here without a detour. */}
      <TodayCard
        dueCount={dueCount}
        suggestedMode={suggestedMode}
        firstName={firstName}
        difficulty={DEFAULT_DIFFICULTY}
        hasAnySessions={totalSessions > 0}
        hasCoachActivity={hasCoachActivity}
      />

      {/* 2. Recently saved strip — surfaces ongoing progress. */}
      <RecentlySavedStrip items={recentSaves} />

      {/* 3. Practice anchor — when the Today card already pointed at a
             specific mode (suggestedMode case), this is a soft "or pick
             something else" affordance. When the Today card was a
             generic CTA, this is the primary "go pick a scenario"
             entry point. Either way, it's the discoverable path to the
             full mode grid at /app/practice. */}
      <Link
        href="/app/practice"
        className="group flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3.5 transition hover:border-[var(--color-ink-2)] sm:px-5 sm:py-4"
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold tracking-tight">
            All practice scenarios
          </span>
          <span className="text-xs text-[var(--color-ink-2)] sm:text-sm">
            Casual, interview, workplace, debate, and more.
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--color-ink)] px-3 py-1.5 text-xs font-medium text-[var(--color-paper)] transition group-hover:translate-x-0.5">
          Browse <ArrowRight className="h-3 w-3" />
        </span>
      </Link>

      {/* 4. Extension promo / status. Always shows the install pitch
             (no "you're set" auto-hide) plus the actual last-used
             timestamp, so the user sees real liveness instead of a
             guessed "connected" pill. Hidden on mobile because mobile
             users can't install a Chrome extension; the card would be
             dead weight. Desktop users still see it. */}
      <div className="hidden lg:block">
        <ExtensionCard lastUsedAt={extensionLastUsedAt} />
      </div>

      {/* 5. Word of the day — secondary content. */}
      <WordOfTheDay words={wotdWords} dateKey={wotdDateKey} variant="app" />
    </div>
  );
}

/**
 * Pick the first mode the user hasn't completed yet. Returns null when
 * the user has tried everything OR is outside the suggestion window
 * (suggestions only fire for 1–4 ended sessions, matching the prior
 * behavior).
 */
function pickSuggestedMode(
  completed: ModeId[],
  totalSessions: number,
): { id: ModeId; label: string; suggestionReason: string } | null {
  if (totalSessions < 1 || totalSessions > 4) return null;
  const completedSet = new Set(completed);
  const order: { id: ModeId; label: string; suggestionReason: string }[] = [
    { id: "reading", label: "Reading aloud", suggestionReason: "fastest way to see pronunciation feedback. 5 minutes, real audio playback." },
    { id: "video", label: "Video practice", suggestionReason: "tap any word in a real video, save its meaning. Builds vocab from authentic English." },
    { id: "workplace", label: "Workplace", suggestionReason: "real meeting scenarios — standups, status updates, asking for time off." },
    { id: "interview", label: "Interview", suggestionReason: "behavioral questions with STAR-format scoring. Best when you have a real one coming up." },
    { id: "storytelling", label: "Storytelling", suggestionReason: "tell a 2-minute story. Trains pacing, transitions, and listener engagement." },
    { id: "networking", label: "Networking", suggestionReason: "small-talk and self-introduction practice for events and coffee chats." },
    { id: "debate", label: "Debate", suggestionReason: "argue a position under pressure. Trains quick reasoning + register." },
    { id: "travel", label: "Travel", suggestionReason: "airport, hotel, and restaurant English. Useful for anyone going abroad." },
  ];
  return order.find((m) => !completedSet.has(m.id)) ?? null;
}
