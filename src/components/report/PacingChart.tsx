"use client";

import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { AnalysisReport } from "@/lib/schemas/analysis";

const VERDICT_TONE = {
  "too-fast": "bad" as const,
  "too-slow": "warn" as const,
  good: "good" as const,
};

export function PacingChart({ data }: { data: AnalysisReport["pacing"] }) {
  const [lo, hi] = data.targetWpm;
  return (
    <Card>
      <CardBody className="flex flex-col gap-5 pt-5">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <div>
            <div className="text-3xl font-semibold tabular-nums">{Math.round(data.averageWpm)}</div>
            <div className="text-xs uppercase tracking-wider text-[var(--color-mute)]">average wpm</div>
          </div>
          <div>
            <div className="text-sm text-[var(--color-mute)]">
              target <span className="font-mono">{lo}</span>–<span className="font-mono">{hi}</span> wpm
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {data.segments.map((s, i) => (
            <div
              key={i}
              className="flex flex-col gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2.5 text-sm sm:flex-row sm:items-start sm:gap-3"
            >
              {/* Top row on mobile: timestamp + verdict pill side-by-side. */}
              <div className="flex items-center gap-2 sm:contents">
                <div className="font-mono whitespace-nowrap text-xs text-[var(--color-mute)] tabular-nums sm:w-24 sm:flex-shrink-0">
                  {Math.round(s.fromSec)}s – {Math.round(s.toSec)}s
                </div>
                <Badge tone={VERDICT_TONE[s.verdict]}>{s.verdict.replace("-", " ")}</Badge>
              </div>
              <div className="flex-1 text-[var(--color-ink-2)]">{s.note}</div>
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
