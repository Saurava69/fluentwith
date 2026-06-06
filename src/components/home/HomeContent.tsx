"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { ModeCard } from "@/components/home/ModeCard";
import { DifficultyPicker } from "@/components/home/DifficultyPicker";
import { WordOfTheDay } from "@/components/wordOfTheDay/WordOfTheDay";
import { MODES, DEFAULT_DIFFICULTY, type Difficulty, type ModeId } from "@/lib/modes";
import type { Word } from "@/lib/wordOfTheDay/words";

const STORAGE_KEY = "english-practice:difficulty";
const DISMISSED_SUGGESTION_KEY = "english-practice:dismissed-suggestion";

interface Props {
  /** Modes the user has at least one ENDED session in. Used to recommend
   *  a mode they haven't tried yet. Empty array OK (treated as "no
   *  suggestion shown"). */
  modesCompleted?: ModeId[];
  /** Total ended sessions across all modes. Drives whether the
   *  suggestion banner shows (1–4 sessions) or hides (5+, returning regular). */
  totalSessions?: number;
  /** Today's word-of-the-day picks + the UTC date key they were chosen
   *  for. Server pre-picks via pickWordsForDate so client and server
   *  agree. */
  wotdWords: Word[];
  wotdDateKey: string;
}

export function HomeContent({ modesCompleted = [], totalSessions = 0, wotdWords, wotdDateKey }: Props) {
  const [difficulty, setDifficulty] = useState<Difficulty>(DEFAULT_DIFFICULTY);
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "beginner" || stored === "intermediate" || stored === "advanced") {
      setDifficulty(stored);
    }
    setDismissedSuggestion(window.localStorage.getItem(DISMISSED_SUGGESTION_KEY) === "1");
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, difficulty);
  }, [difficulty]);

  // Suggestion logic: show only between session 1 and 4. Pick the first
  // mode in our recommended order that the user HASN'T completed yet.
  // Order is intentional - Reading is suggested early because it's the
  // fastest way to feel the app's pronunciation feedback loop.
  const suggestedMode = pickSuggestedMode(modesCompleted);
  const showSuggestion =
    !dismissedSuggestion && totalSessions >= 1 && totalSessions <= 4 && suggestedMode !== null;

  function dismiss() {
    window.localStorage.setItem(DISMISSED_SUGGESTION_KEY, "1");
    setDismissedSuggestion(true);
  }

  return (
    <>
      <section className="bg-grain -mx-4 px-4 py-8 sm:-mx-6 sm:px-6 sm:py-10">
        <div className="flex flex-col items-center gap-5 text-center sm:gap-6">
          <h1 className="max-w-2xl text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl sm:leading-[1.05]">
            Speak English with confidence - one real conversation at a time.
          </h1>
          <p className="max-w-xl text-sm text-[var(--color-ink-2)] sm:text-base">
            Voice-to-voice practice with a coach who actually listens. Live signals on pace and fillers. A
            structured report after every session, so you know exactly what to fix next.
          </p>
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        </div>
      </section>

      {showSuggestion && suggestedMode && (
        <section className="flex items-center gap-3 rounded-2xl border border-[var(--color-coral)]/30 bg-[var(--color-coral-soft)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex flex-1 flex-col gap-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-coral)]">
              {totalSessions === 1 ? "Try this next" : "Haven't tried yet"}
            </span>
            <p className="text-sm leading-snug text-[var(--color-ink)]">
              <strong>{suggestedMode.label}</strong> - {suggestedMode.suggestionReason}
            </p>
          </div>
          <Link
            href={suggestedMode.id === "reading"
              ? "/app/reading"
              : `/app/practice/${suggestedMode.id}?difficulty=${difficulty}`}
            className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-3 py-1.5 text-xs font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Try <ArrowRight className="h-3 w-3" />
          </Link>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss suggestion"
            className="flex-shrink-0 rounded-full p-1.5 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      <WordOfTheDay words={wotdWords} dateKey={wotdDateKey} variant="app" />

      <section className="flex flex-col gap-5">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)] sm:text-sm">
              Pick a scenario
            </h2>
            <p className="text-sm text-[var(--color-ink-2)] sm:text-base">
              Each one trains a different muscle. Switch often.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {MODES.map((m) => (
            <ModeCard key={m.id} mode={m} difficulty={difficulty} />
          ))}
        </div>
      </section>
    </>
  );
}

/**
 * Pick the first mode the user hasn't completed yet, in a curated order.
 * Reading goes first because it's the most differentiated feature - it
 * shows the user concrete pronunciation feedback fast, which converts them
 * into believers. Workplace + Interview come next because they map to
 * real-life stakes most learners care about.
 */
function pickSuggestedMode(completed: ModeId[]): { id: ModeId; label: string; suggestionReason: string } | null {
  const completedSet = new Set(completed);
  const suggestionOrder: { id: ModeId; label: string; suggestionReason: string }[] = [
    {
      id: "reading",
      label: "Reading aloud",
      suggestionReason: "fastest way to see pronunciation feedback. 5 minutes, real audio playback.",
    },
    {
      id: "video",
      label: "Video practice",
      suggestionReason: "tap any word in a real video, save its meaning. Builds vocab from authentic English.",
    },
    {
      id: "workplace",
      label: "Workplace",
      suggestionReason: "real meeting scenarios - standups, status updates, asking for time off.",
    },
    {
      id: "interview",
      label: "Interview",
      suggestionReason: "behavioral questions with STAR-format scoring. Best when you have a real one coming up.",
    },
    {
      id: "storytelling",
      label: "Storytelling",
      suggestionReason: "tell a 2-minute story. Trains pacing, transitions, and listener engagement.",
    },
    {
      id: "networking",
      label: "Networking",
      suggestionReason: "small-talk and self-introduction practice for events and coffee chats.",
    },
    {
      id: "debate",
      label: "Debate",
      suggestionReason: "argue a position under pressure. Trains quick reasoning + register.",
    },
    {
      id: "travel",
      label: "Travel",
      suggestionReason: "airport, hotel, and restaurant English. Useful for anyone going abroad.",
    },
  ];
  return suggestionOrder.find((m) => !completedSet.has(m.id)) ?? null;
}
