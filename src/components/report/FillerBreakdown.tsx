import { Card, CardBody } from "@/components/ui/Card";
import type { AnalysisReport } from "@/lib/schemas/analysis";

export function FillerBreakdown({ data }: { data: AnalysisReport["fillerBreakdown"] }) {
  const entries = Object.entries(data.perWord).sort((a, b) => b[1] - a[1]);
  const max = entries.length ? entries[0][1] : 0;

  return (
    <Card>
      <CardBody className="flex flex-col gap-5 pt-5">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums">{data.total}</span>
          <span className="text-sm text-[var(--color-mute)]">filler words across the session</span>
        </div>
        {entries.length > 0 ? (
          <div className="flex flex-col gap-2">
            {entries.map(([word, count]) => (
              <div key={word} className="flex items-center gap-3">
                <span className="w-24 text-sm font-medium">{word}</span>
                <div className="flex-1">
                  <div className="h-2 w-full rounded-full bg-[var(--color-paper-2)]">
                    <div
                      className="h-2 rounded-full bg-[var(--color-coral)]"
                      style={{ width: `${(count / max) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="w-10 text-right font-mono tabular-nums text-sm">{count}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-[var(--color-mute)]">No fillers detected. Clean speech.</div>
        )}

        {data.examples.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">In context</div>
            {data.examples.map((ex, i) => (
              <div
                key={i}
                className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm"
              >
                <span className="text-[var(--color-mute)] mr-2">turn {ex.turnIndex + 1}:</span>
                {ex.context}
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
