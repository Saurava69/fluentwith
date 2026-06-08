// ProgressSummaryCard — 3-stat row + narrative paragraph.

"use client";

import { TrendingUp } from "lucide-react";
import { CardShell } from "./CardShell";

interface Props {
  text: string;
  topPatterns: { ruleKey: string; category: string; count: number }[];
}

export function ProgressSummaryCard({ text, topPatterns }: Props) {
  const totalPatterns = topPatterns.reduce((s, p) => s + p.count, 0);
  return (
    <CardShell icon={TrendingUp} title="Progress summary">
      {topPatterns.length > 0 && (
        <div className="mb-3 grid grid-cols-3 gap-3">
          <Stat label="Top pattern" value={topPatterns[0]?.ruleKey ?? "—"} />
          <Stat label="# patterns" value={String(topPatterns.length)} />
          <Stat label="Total mistakes" value={String(totalPatterns)} />
        </div>
      )}
      <p className="text-sm leading-relaxed text-[var(--color-ink)]">{text}</p>
    </CardShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)]">
        {label}
      </span>
      <span className="truncate text-sm font-semibold tabular-nums text-[var(--color-ink)]">
        {value}
      </span>
    </div>
  );
}
