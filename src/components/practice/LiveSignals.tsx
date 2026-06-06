"use client";

import { Activity, Gauge, Mic, Timer } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { fmtMMSS } from "@/lib/utils/time";
import { topFillers } from "@/lib/telemetry/analyzer";
import type { LiveTelemetry } from "@/hooks/useTelemetry";

interface LiveSignalsProps {
  telemetry: LiveTelemetry;
  elapsedMs: number;
  difficulty: "beginner" | "intermediate" | "advanced";
  /** Live RMS from the audio meter. For the volume bar. */
  currentRms: number;
}

const TARGET_WPM: Record<LiveSignalsProps["difficulty"], [number, number]> = {
  beginner: [90, 120],
  intermediate: [120, 160],
  advanced: [140, 180],
};

// Live signals: kept intentionally minimal. The richer telemetry (intonation,
// response latency, mid-thought pauses, hesitation markers, vocab range,
// voice-activity ratio) is still captured every frame and surfaced in the
// post-session report - those need a session's worth of data to be honest.

export function LiveSignals({ telemetry, elapsedMs, difficulty, currentRms }: LiveSignalsProps) {
  const top = topFillers(telemetry.fillers, 3);
  const [lo, hi] = TARGET_WPM[difficulty];
  const wpmStatus =
    telemetry.wpm === 0 ? "-" : telemetry.wpm < lo ? "slow" : telemetry.wpm > hi ? "fast" : "good";
  const wpmColor =
    wpmStatus === "good"
      ? "text-[var(--color-good)]"
      : wpmStatus === "-"
        ? "text-[var(--color-mute)]"
        : "text-[var(--color-warn)]";
  const volPct = Math.min(100, Math.round(currentRms * 600));

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <div className="flex items-center justify-between px-4 py-3" title="Time since the session started">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-mute)]">
            <Timer className="h-4 w-4" /> Elapsed
          </div>
          <div className="font-mono text-lg tabular-nums">{fmtMMSS(elapsedMs)}</div>
        </div>
      </Card>

      <Card>
        <div
          className="flex items-center justify-between px-4 py-3"
          title={`Speaking pace · target ${lo}–${hi} wpm for ${difficulty}`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-mute)]">
            <Gauge className="h-4 w-4" /> Pace
          </div>
          <div className={`font-mono text-lg tabular-nums ${wpmColor}`}>{telemetry.wpm || 0}</div>
        </div>
      </Card>

      <Card>
        <div
          className="flex items-center justify-between px-4 pt-3"
          title="Live microphone level"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-mute)]">
            <Mic className="h-4 w-4" /> Volume
          </div>
        </div>
        <div className="px-4 pb-3 pt-2">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-paper-2)]">
            <div
              className="h-1.5 rounded-full bg-[var(--color-coral)] transition-[width] duration-75 ease-linear"
              style={{ width: `${volPct}%` }}
            />
          </div>
        </div>
      </Card>

      <Card>
        <div
          className="flex items-center justify-between px-4 py-3"
          title="Filler words detected so far. The full report adds context-aware filler analysis."
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-mute)]">
            <Activity className="h-4 w-4" /> Fillers
          </div>
          <div className="font-mono text-lg tabular-nums">{telemetry.fillerTotal}</div>
        </div>
        {top.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pb-3">
            {top.map((f) => (
              <span
                key={f.word}
                className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] text-[var(--color-ink-2)]"
              >
                {f.word} · {f.count}
              </span>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
