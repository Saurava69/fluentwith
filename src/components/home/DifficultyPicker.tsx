"use client";

import { DIFFICULTIES, type Difficulty } from "@/lib/modes";
import { cn } from "@/lib/utils/cn";

export function DifficultyPicker({
  value,
  onChange,
}: {
  value: Difficulty;
  onChange: (d: Difficulty) => void;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] p-1">
      {DIFFICULTIES.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => onChange(d.id)}
          title={d.blurb}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
            value === d.id
              ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
              : "text-[var(--color-ink-2)] hover:bg-[var(--color-line)]",
          )}
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}
