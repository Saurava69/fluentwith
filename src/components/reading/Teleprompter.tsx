"use client";

// Teleprompter - auto-scrolls passage text upward at a controllable WPM.
// The user reads aloud while the text scrolls; the mic captures their speech
// for analysis.
//
// UX:
//   - Big play/pause button + WPM slider (60-180)
//   - Text scrolls smoothly via translateY animation
//   - Current "reading position" indicator hovers near the top third
//   - Mic auto-starts on play, auto-stops on pause + completion
//   - Completion = scrolled past the last word; auto-stops + emits onComplete

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface Props {
  text: string;
  /** Initial WPM. User can adjust via the slider. */
  initialWpm: number;
  /** Called when the teleprompter scrolls past the end. */
  onComplete: () => void;
  /** Called whenever the user toggles play/pause. */
  onPlayingChange: (playing: boolean) => void;
}

const MIN_WPM = 60;
const MAX_WPM = 180;

export function Teleprompter({ text, initialWpm, onComplete, onPlayingChange }: Props) {
  const [wpm, setWpm] = useState(initialWpm);
  const [playing, setPlaying] = useState(false);
  const [scrollY, setScrollY] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);
  const completedRef = useRef(false);

  // Reset on text change.
  useEffect(() => {
    setScrollY(0);
    completedRef.current = false;
  }, [text]);

  useEffect(() => {
    onPlayingChange(playing);
  }, [playing, onPlayingChange]);

  // Animation loop.
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTickRef.current = 0;
      return;
    }

    function tick(now: number) {
      if (lastTickRef.current === 0) lastTickRef.current = now;
      const dt = now - lastTickRef.current;
      lastTickRef.current = now;

      // Compute scroll velocity from WPM.
      //
      // Two ways to anchor the time budget:
      //   - maxScroll / totalSeconds  → spreads `totalSeconds` over the FULL
      //     scrollable distance (padding + text). Felt too fast in testing
      //     because the budget is also paying for padding pixels.
      //   - textHeight / totalSeconds → spreads `totalSeconds` over text only.
      //     Felt too slow because lead-in/lead-out padding adds wall-clock on
      //     top of the budget.
      // The hybrid (their average) lands between the two extremes - text
      // dominates the experience, but the padding doesn't fully balloon the
      // total run-time. Empirically tuned against an 88-word / 110-WPM
      // passage; user-measured WPM lands close to target.
      //
      //   pxPerSec = ((textHeight + maxScroll) / 2) / totalSeconds
      const content = contentRef.current;
      const container = containerRef.current;
      if (!content || !container) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      const totalWords = Math.max(1, text.trim().split(/\s+/).filter(Boolean).length);
      const totalHeight = content.scrollHeight;
      const cs = window.getComputedStyle(content);
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const textHeight = Math.max(1, totalHeight - padTop - padBottom);
      const maxScroll = Math.max(1, totalHeight - container.clientHeight + 100);
      const totalSeconds = (totalWords / wpm) * 60;
      const pxPerSec = ((textHeight + maxScroll) / 2) / totalSeconds;
      const dy = pxPerSec * (dt / 1000);

      setScrollY((prev) => {
        const next = prev + dy;
        if (next >= maxScroll && !completedRef.current) {
          completedRef.current = true;
          // Defer the state-affecting work past this animation frame.
          setTimeout(() => {
            setPlaying(false);
            onComplete();
          }, 0);
          return maxScroll;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, wpm, text, onComplete]);

  // Reset scroll when user pauses + drags slider - comfortable behavior.
  useEffect(() => {
    if (!playing) lastTickRef.current = 0;
  }, [wpm, playing]);

  return (
    <div className="flex flex-col gap-4">
      {/* Reading viewport */}
      <div
        ref={containerRef}
        className="relative h-[40vh] min-h-[280px] max-h-[480px] overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)]"
      >
        {/* Top fade for current-line emphasis */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-white via-white/80 to-transparent"
        />
        {/* Reading-line marker (around 35% from top) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 z-10 border-t border-[var(--color-coral)]/30"
          style={{ top: "35%" }}
        />
        {/* Bottom fade so off-screen text dims out */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-gradient-to-t from-white via-white/80 to-transparent"
        />
        <div
          ref={contentRef}
          className="px-5 sm:px-8 text-lg sm:text-2xl leading-relaxed will-change-transform"
          style={{
            transform: `translateY(${-scrollY}px)`,
            paddingTop: "35%",
            paddingBottom: "60%",
          }}
        >
          {text.split("\n").map((line, i) => (
            <p key={i} className="mb-5 sm:mb-6">
              {line}
            </p>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            size="md"
            variant="primary"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? "Pause" : "Start"}
          </Button>
          <div className="flex flex-1 flex-col gap-1">
            <div className="flex items-baseline justify-between">
              <span className="text-xs uppercase tracking-wider text-[var(--color-mute)]">
                Speed
              </span>
              <span className="font-mono text-sm tabular-nums">{wpm} wpm</span>
            </div>
            <input
              type="range"
              min={MIN_WPM}
              max={MAX_WPM}
              step={5}
              value={wpm}
              onChange={(e) => setWpm(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]"
              aria-label="Words per minute"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
