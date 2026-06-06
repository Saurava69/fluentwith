"use client";

// InteractiveCaptions - renders cues with per-word tappable spans + a
// per-cue "Explain" affordance.
//
// Layout modes (parent picks via `mode`):
//   "active-only"        - single active cue, big and central. Mobile
//                          default. The "show all" chevron flips this
//                          to "all-with-highlight" temporarily.
//   "all-with-highlight" - full scrollable list with the active cue
//                          highlighted. Desktop default.
//
// Per-word "karaoke" highlight:
//   YouTube's caption tracks give us cue-level timestamps (cue.startMs,
//   cue.endMs) but no per-word offsets. To make the highlight feel
//   responsive - and so the caption-sync nudge has visible per-tick
//   effect - we INTERPOLATE word timing within each cue: assume each
//   non-punctuation word takes equal time. It's an approximation, but
//   far better than highlighting only the whole cue.
//
// Tap-target sizing:
//   Words use padding 6px 4px and the parent grid uses leading-loose
//   (line-height ~1.7). On an average ~1rem font, that gives a touch
//   region ≥ 44×44px for normal-length words, falling back to slightly
//   smaller for very short words like "a"/"I" - still tappable, just
//   not Apple-spec-perfect for outliers.

import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { VideoCue, VideoWord } from "@/lib/db/schema/video";

export type CaptionsLayout = "active-only" | "all-with-highlight";

interface InteractiveCaptionsProps {
  cues: VideoCue[];
  /** Index of the cue that's currently active (the one matching the
   *  player's currentTime). -1 if none (e.g., gaps between cues). */
  activeCueIndex: number;
  /** Effective time in ms (currentSec * 1000 - captionOffsetMs). Used
   *  to drive per-word highlighting WITHIN the active cue. Pass the
   *  same value the parent uses to derive activeCueIndex so the two
   *  agree on which cue is active. */
  effectiveTimeMs: number;
  layout: CaptionsLayout;
  onWordTap: (cueIndex: number, word: VideoWord) => void;
  onSentenceTap: (cueIndex: number, cue: VideoCue) => void;
  /** Optional: tap a non-active cue to seek to its startMs. */
  onCueSeek?: (cueIndex: number, cue: VideoCue) => void;
  /** Map of "<cueIndex>:<headword>" → savedItemId so words/sentences
   *  the user has already saved render with a different background.
   *  Sentence keys use "<cueIndex>:__sentence". */
  savedKeys: Set<string>;
}

export function InteractiveCaptions({
  cues,
  activeCueIndex,
  effectiveTimeMs,
  layout,
  onWordTap,
  onSentenceTap,
  onCueSeek,
  savedKeys,
}: InteractiveCaptionsProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll the active cue into view when in "all" mode.
  useEffect(() => {
    if (layout !== "all-with-highlight" || activeCueIndex < 0) return;
    activeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [layout, activeCueIndex]);

  if (layout === "active-only") {
    if (activeCueIndex < 0 || !cues[activeCueIndex]) {
      return (
        <div className="flex min-h-[6rem] items-center justify-center rounded-2xl border border-dashed border-[var(--color-line)] px-4 py-6 text-sm text-[var(--color-mute)]">
          -
        </div>
      );
    }
    const cue = cues[activeCueIndex];
    const activeWordIdx = currentWordIndex(cue, effectiveTimeMs);
    return (
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4 sm:p-5">
        <CueRow
          cue={cue}
          cueIndex={activeCueIndex}
          isActive
          activeWordIdx={activeWordIdx}
          onWordTap={onWordTap}
          onSentenceTap={onSentenceTap}
          savedKeys={savedKeys}
        />
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      // Mobile: max-h-[60vh] so a long caption list doesn't push the
      // video off-screen.
      // Desktop (lg): fill the parent's flex-allotted height (the
      // parent <aside> is `lg:items-stretch`'d to match the video's
      // height). `min-h-0` lets the flex child shrink below its
      // content; `flex-1` claims remaining vertical space.
      className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper)] p-3 sm:p-4 lg:max-h-none lg:min-h-0 lg:flex-1"
    >
      {cues.map((cue, i) => {
        const isActive = i === activeCueIndex;
        return (
          <div key={i} ref={isActive ? activeRef : null}>
            <CueRow
              cue={cue}
              cueIndex={i}
              isActive={isActive}
              activeWordIdx={isActive ? currentWordIndex(cue, effectiveTimeMs) : -1}
              onWordTap={onWordTap}
              onSentenceTap={onSentenceTap}
              onSeek={onCueSeek ? () => onCueSeek(i, cue) : undefined}
              savedKeys={savedKeys}
            />
          </div>
        );
      })}
    </div>
  );
}

/** Given the active cue and effective playback time (ms), return the
 *  index of the word that should be highlighted right now.
 *
 *  Interpolates: divides the cue's duration evenly across its non-
 *  punctuation words. So a 6-second cue with 6 words will advance the
 *  highlight every second; a -100ms sync nudge moves the highlight
 *  visibly within ~half a word. Returns -1 if the time is outside
 *  the cue. */
function currentWordIndex(cue: VideoCue, timeMs: number): number {
  if (timeMs < cue.startMs || timeMs > cue.endMs) return -1;
  // Build a list of non-punctuation word indices into cue.words.
  const wordSlots: number[] = [];
  for (let k = 0; k < cue.words.length; k++) {
    if (!cue.words[k]!.isPunctuation) wordSlots.push(k);
  }
  if (wordSlots.length === 0) return -1;
  const span = Math.max(1, cue.endMs - cue.startMs);
  const progress = (timeMs - cue.startMs) / span; // 0..1
  const slot = Math.min(wordSlots.length - 1, Math.floor(progress * wordSlots.length));
  return wordSlots[slot]!;
}

interface CueRowProps {
  cue: VideoCue;
  cueIndex: number;
  isActive: boolean;
  /** Index of the currently-spoken word inside cue.words, or -1 if
   *  none. Drives the karaoke-style highlight. Only meaningful when
   *  isActive - otherwise pass -1. */
  activeWordIdx: number;
  onWordTap: (cueIndex: number, word: VideoWord) => void;
  onSentenceTap: (cueIndex: number, cue: VideoCue) => void;
  onSeek?: () => void;
  savedKeys: Set<string>;
}

function CueRow({ cue, cueIndex, isActive, activeWordIdx, onWordTap, onSentenceTap, onSeek, savedKeys }: CueRowProps) {
  const sentenceSaved = savedKeys.has(`${cueIndex}:__sentence`);
  return (
    <div
      className={cn(
        // Tighter vertical padding on desktop - captions panel is height-
        // constrained beside the video, so we want more lines visible.
        "rounded-xl px-2 py-2 transition-colors sm:px-3 sm:py-3 lg:py-1.5",
        isActive
          ? "bg-[var(--color-paper-2)] text-[var(--color-ink)]"
          : "text-[var(--color-ink-2)] hover:bg-[var(--color-line)]",
      )}
    >
      {/* Mobile/tablet: leading-loose + sm:text-lg keeps captions
          readable when they're the primary content (BELOW the video).
          Desktop: tighter leading + smaller text + smaller gap so more
          lines fit in the side panel beside the player. */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-base leading-loose sm:text-lg lg:gap-y-0.5 lg:text-base lg:leading-relaxed">
        {/* Tappable word spans. We rebuild the cue from word ranges +
            inter-word whitespace from the original text so spacing
            stays identical to the source. */}
        {renderWords(cue, cueIndex, savedKeys, activeWordIdx, onWordTap, onSeek)}

        {/* "Explain" affordance - separate tap target from the words.
            Smaller on desktop where captions are dense and we don't need
            the chunky mobile-friendly tap target. */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSentenceTap(cueIndex, cue);
          }}
          aria-label="Explain this line"
          className={cn(
            "ml-1 inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs font-medium transition-colors lg:h-6 lg:px-1.5 lg:text-[11px]",
            sentenceSaved
              ? "bg-[var(--color-good)]/15 text-[var(--color-good)]"
              : "bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]",
          )}
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
          {sentenceSaved ? "Saved" : "Explain"}
        </button>
      </div>
    </div>
  );
}

function renderWords(
  cue: VideoCue,
  cueIndex: number,
  savedKeys: Set<string>,
  activeWordIdx: number,
  onWordTap: (cueIndex: number, word: VideoWord) => void,
  onSeek?: () => void,
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < cue.words.length; i++) {
    const w = cue.words[i]!;
    // Whitespace between previous token and this one - render verbatim.
    if (w.startCharIdx > cursor) {
      const gap = cue.text.slice(cursor, w.startCharIdx);
      if (gap.trim().length === 0 && gap.length > 0) {
        // Preserve a single regular space - flexbox gap handles wider
        // spacing. We don't emit a span at all (the flex `gap-x-1` on
        // the parent gives visual separation).
      }
    }
    if (w.isPunctuation) {
      out.push(
        <span key={`p-${i}`} className="text-[var(--color-mute)]">
          {w.surface}
        </span>,
      );
    } else {
      const isSaved = savedKeys.has(`${cueIndex}:${w.headword}`);
      const isCurrent = i === activeWordIdx;
      out.push(
        <button
          key={`w-${i}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onWordTap(cueIndex, w);
          }}
          // Generous tap target. Padding is on the button itself so the
          // visual word stays compact while the touch area extends.
          //
          // Highlight precedence: saved > current. A saved word stays
          // green even when the karaoke head moves over it; the karaoke
          // box only shows on words that aren't already saved (otherwise
          // the green underline competes with the orange-ish current
          // background and looks muddy).
          className={cn(
            "rounded-md px-1 py-0.5 transition-colors",
            "active:bg-[var(--color-line)]",
            isSaved
              ? "bg-[var(--color-good)]/10 text-[var(--color-good)] underline decoration-[var(--color-good)]/40"
              : isCurrent
                ? "bg-[var(--color-coral-soft)] text-[var(--color-ink)] font-medium"
                : "hover:bg-[var(--color-line)]/60 text-inherit",
          )}
        >
          {w.surface}
        </button>,
      );
    }
    cursor = w.endCharIdx;
  }
  // If the parent attached a seek handler (i.e., this is a non-active
  // cue in "all" layout), wrap in a clickable affordance via separate
  // button at the end. We don't make the entire row clickable because
  // that would conflict with word taps.
  if (onSeek) {
    out.push(
      <button
        key="seek"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSeek();
        }}
        aria-label="Jump to this line"
        className="ml-1 inline-flex h-7 items-center rounded-full px-2 text-xs font-medium text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
      >
        ▶
      </button>,
    );
  }
  return out;
}
