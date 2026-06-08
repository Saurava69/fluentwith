// Coach identity header. Sticky-top WITHIN the coach page (not a
// global header). Carries:
//   - hamburger that opens the threads drawer (parent owns the state)
//   - circular glyph in --coach-accent with a white "C"
//   - active thread's title (falls back to "Coach" when null)
//   - one-line state pill (last activity / due reviews / streak)
//   - settings cog opening the preferences sheet
//
// Hydration-safe: the relative-time string ("Last spoke 2 days ago")
// would mismatch between server and client because of timezone +
// clock-skew. We render an ISO placeholder for SSR and the first
// client paint, then upgrade after mount. Same pattern as
// /account/extension's <LocalDate>.

"use client";

import { useEffect, useState } from "react";
import { Menu, Settings as SettingsIcon } from "lucide-react";
import { CoachSettingsSheet } from "./CoachSettingsSheet";

interface Props {
  /** Active thread title — null until the auto-titler runs. Falls
   *  back to "Coach" in the header label when absent. */
  title: string | null;
  /** Most recent message timestamp in this thread, ISO string. Null
   *  for an empty new thread. */
  lastActivityIso: string | null;
  /** From gatherUserSignals. Drives the secondary pill content. */
  streakDays: number;
  dueReviewCount: number;
  /** Onboarding values for the settings sheet. */
  primaryGoal: string | null;
  nativeLanguage: string | null;
  defaultDifficulty: "beginner" | "intermediate" | "advanced";
  /** Toggle the threads drawer. Owned by CoachClient because the
   *  drawer's state is part of the chat surface, not the header. */
  onOpenDrawer: () => void;
}

export function CoachHeader({
  title,
  lastActivityIso,
  streakDays,
  dueReviewCount,
  primaryGoal,
  nativeLanguage,
  defaultDifficulty,
  onOpenDrawer,
}: Props) {
  const [statePill, setStatePill] = useState<string>(() =>
    initialStatePill({ lastActivityIso, streakDays, dueReviewCount }),
  );
  useEffect(() => {
    setStatePill(computeStatePill({ lastActivityIso, streakDays, dueReviewCount }));
  }, [lastActivityIso, streakDays, dueReviewCount]);

  const [sheetOpen, setSheetOpen] = useState(false);
  // Local snapshot of the saved values so the sheet shows the user's
  // edits between saves without a page reload.
  const [snapshot, setSnapshot] = useState({
    primaryGoal,
    nativeLanguage,
    defaultDifficulty,
  });
  useEffect(() => {
    setSnapshot({ primaryGoal, nativeLanguage, defaultDifficulty });
  }, [primaryGoal, nativeLanguage, defaultDifficulty]);

  // Display label: thread title when set, "Coach" otherwise. Truncate
  // visually so a long title doesn't push the right-side pill off-
  // screen on narrow viewports.
  const headerLabel = title?.trim() || "Coach";

  return (
    <>
      <header
        className="sticky top-0 z-10 -mx-4 flex items-center gap-2 border-b border-[var(--color-line)] bg-[var(--color-paper)]/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6"
      >
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open conversations"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
        >
          <Menu size={18} strokeWidth={1.75} />
        </button>
        <div
          aria-hidden
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
          style={{ backgroundColor: "var(--coach-accent)" }}
        >
          C
        </div>
        <span className="min-w-0 truncate text-base font-semibold tracking-tight">
          {headerLabel}
        </span>
        <span className="ml-auto hidden truncate text-xs text-[var(--color-mute)] sm:inline sm:text-sm">
          {statePill}
        </span>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-label="Coach preferences"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
        >
          <SettingsIcon size={16} strokeWidth={1.75} />
        </button>
      </header>

      <CoachSettingsSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={() => {
          // Next coach turn re-reads from the server; the snapshot is
          // updated when the parent re-passes props.
        }}
        initial={{
          primaryGoal: snapshot.primaryGoal,
          nativeLanguage: snapshot.nativeLanguage,
          defaultDifficulty: snapshot.defaultDifficulty,
        }}
      />
    </>
  );
}

interface StatePillArgs {
  lastActivityIso: string | null;
  streakDays: number;
  dueReviewCount: number;
}

/** Hydration-safe placeholder: prefer non-relative facts (streak, due
 *  count) which are timezone-independent. The relative-time string
 *  ("2 days ago") only renders on the client after mount. */
function initialStatePill(args: StatePillArgs): string {
  if (args.dueReviewCount > 0) {
    return `${args.dueReviewCount} due review${args.dueReviewCount === 1 ? "" : "s"}`;
  }
  if (args.streakDays > 0) {
    return `${args.streakDays}-day streak`;
  }
  if (!args.lastActivityIso) return "New conversation";
  // Fallback to a deterministic ISO date slice (YYYY-MM-DD) so SSR
  // and first client paint agree. The post-mount effect upgrades to
  // a relative time.
  return `Last spoke ${args.lastActivityIso.slice(0, 10)}`;
}

function computeStatePill(args: StatePillArgs): string {
  if (args.dueReviewCount > 0) {
    const streakSuffix = args.streakDays > 0 ? ` · ${args.streakDays}-day streak` : "";
    return `${args.dueReviewCount} due review${args.dueReviewCount === 1 ? "" : "s"}${streakSuffix}`;
  }
  if (args.streakDays > 0) {
    return `${args.streakDays}-day streak`;
  }
  if (!args.lastActivityIso) return "New conversation";
  return `Last spoke ${formatRelative(new Date(args.lastActivityIso))}`;
}

function formatRelative(d: Date): string {
  const ms = Date.now() - d.getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  const days = Math.floor(ms / 86_400_000);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return d.toLocaleDateString();
}
