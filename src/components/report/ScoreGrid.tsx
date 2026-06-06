import { ScoreRing } from "@/components/ui/ScoreRing";
import type { Scores } from "@/lib/schemas/analysis";

const ENTRIES: { key: keyof Scores; label: string; color: string }[] = [
  { key: "fluency", label: "Fluency", color: "var(--color-coral)" },
  { key: "confidence", label: "Confidence", color: "var(--color-indigo)" },
  { key: "clarity", label: "Clarity", color: "var(--color-sky)" },
  { key: "grammar", label: "Grammar", color: "var(--color-emerald)" },
  { key: "naturalness", label: "Naturalness", color: "var(--color-violet)" },
];

export function ScoreGrid({ scores }: { scores: Scores }) {
  const overall = Math.round(
    (scores.fluency + scores.confidence + scores.clarity + scores.grammar + scores.naturalness) / 5,
  );

  return (
    <div className="flex flex-col items-center gap-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:gap-6 sm:p-6">
      <ScoreRing value={overall} label="Overall" size={120} color="var(--color-ink)" big />
      <div className="grid w-full grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4">
        {ENTRIES.map((e) => (
          <ScoreRing key={e.key} value={scores[e.key]} label={e.label} color={e.color} size={72} />
        ))}
      </div>
    </div>
  );
}
