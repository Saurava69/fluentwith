"use client";

// Mobile-only horizontal pill bar - condenses LiveSignals into one row so the
// chat + input stay above the fold on phones. Hidden on lg+ where the full
// sidebar is shown.

import { Activity, Gauge, Mic, Timer } from "lucide-react";
import { fmtMMSS } from "@/lib/utils/time";
import type { LiveTelemetry } from "@/hooks/useTelemetry";

interface Props {
  telemetry: LiveTelemetry;
  elapsedMs: number;
  difficulty: "beginner" | "intermediate" | "advanced";
  currentRms: number;
}

const TARGET_WPM = {
  beginner: [90, 120],
  intermediate: [120, 160],
  advanced: [140, 180],
} as const;

export function MobileSignalBar({ telemetry, elapsedMs, difficulty, currentRms }: Props) {
  const [lo, hi] = TARGET_WPM[difficulty];
  const wpmStatus =
    telemetry.wpm === 0
      ? "-"
      : telemetry.wpm < lo
        ? "slow"
        : telemetry.wpm > hi
          ? "fast"
          : "good";
  const wpmColor =
    wpmStatus === "good"
      ? "text-[var(--color-good)]"
      : wpmStatus === "-"
        ? "text-[var(--color-ink-2)]"
        : "text-[var(--color-warn)]";
  const volPct = Math.min(100, Math.round(currentRms * 600));

  return (
    <div className="scrollbar-hide flex items-center gap-2 overflow-x-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 lg:hidden">
      <Pill icon={<Timer className="h-3.5 w-3.5" />} label={fmtMMSS(elapsedMs)} />
      <Pill
        icon={<Gauge className="h-3.5 w-3.5" />}
        label={String(telemetry.wpm || 0)}
        labelClass={`font-mono tabular-nums ${wpmColor}`}
        title={`Pace · target ${lo}–${hi} wpm`}
      />
      <Pill
        icon={<Activity className="h-3.5 w-3.5" />}
        label={String(telemetry.fillerTotal)}
        labelClass="font-mono tabular-nums"
        title="Fillers"
      />
      <div className="flex min-w-[80px] flex-1 items-center gap-2 rounded-full bg-[var(--color-paper-2)] px-3 py-1.5">
        <Mic className="h-3.5 w-3.5 flex-shrink-0 text-[var(--color-mute)]" />
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-line)]">
          <div
            className="h-1 rounded-full bg-[var(--color-coral)] transition-[width] duration-75 ease-linear"
            style={{ width: `${volPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function Pill({
  icon,
  label,
  labelClass = "",
  title,
}: {
  icon: React.ReactNode;
  label: string;
  labelClass?: string;
  title?: string;
}) {
  return (
    <div
      title={title}
      className="flex flex-shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-paper-2)] px-3 py-1.5 text-sm"
    >
      <span className="text-[var(--color-mute)]">{icon}</span>
      <span className={labelClass}>{label}</span>
    </div>
  );
}
