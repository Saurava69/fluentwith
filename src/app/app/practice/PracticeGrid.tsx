"use client";

// Practice picker — the mode grid + difficulty picker, lifted out of
// the Home dashboard so /app/practice is its own destination. The
// mobile bottom-tab "Practice" link points here; previously it was a
// hash link on Home which felt empty.
//
// State (selected difficulty) lives in the same localStorage key Home
// previously used so the choice transfers seamlessly between surfaces.

import { useEffect, useState } from "react";
import { ModeCard } from "@/components/home/ModeCard";
import { DifficultyPicker } from "@/components/home/DifficultyPicker";
import { MODES, DEFAULT_DIFFICULTY, type Difficulty } from "@/lib/modes";

const STORAGE_KEY = "english-practice:difficulty";

export function PracticeGrid() {
  const [difficulty, setDifficulty] = useState<Difficulty>(DEFAULT_DIFFICULTY);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "beginner" || stored === "intermediate" || stored === "advanced") {
      setDifficulty(stored);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, difficulty);
  }, [difficulty]);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)] sm:text-sm">
            Pick a scenario
          </h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            Each one trains a different muscle. Switch often.
          </p>
        </div>
        <DifficultyPicker value={difficulty} onChange={setDifficulty} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
        {MODES.map((m) => (
          <ModeCard key={m.id} mode={m} difficulty={difficulty} />
        ))}
      </div>
    </div>
  );
}
