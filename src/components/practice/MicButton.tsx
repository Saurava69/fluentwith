"use client";

import { Mic, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface MicButtonProps {
  state: "idle" | "listening" | "speaking" | "thinking";
  onToggle: () => void;
  disabled?: boolean;
}

export function MicButton({ state, onToggle, disabled }: MicButtonProps) {
  const label =
    state === "listening"
      ? "Listening - click to stop"
      : state === "speaking"
        ? "Partner is speaking…"
        : state === "thinking"
          ? "Thinking…"
          : "Click to speak";

  return (
    <div className="flex flex-col items-center gap-2 sm:gap-3">
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled || state === "speaking" || state === "thinking"}
        aria-label={label}
        className={cn(
          "relative flex h-16 w-16 items-center justify-center rounded-full transition-all sm:h-24 sm:w-24",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-coral)] focus-visible:ring-offset-2",
          state === "listening"
            ? "mic-listening bg-[var(--color-coral)] text-white"
            : state === "speaking"
              ? "bg-[var(--color-indigo)] text-white"
              : state === "thinking"
                ? "bg-[var(--color-paper-2)] text-[var(--color-mute)]"
                : "bg-[var(--color-ink)] text-[var(--color-paper)] hover:scale-105",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        {state === "listening" ? (
          <Square className="h-6 w-6 fill-current sm:h-8 sm:w-8" />
        ) : state === "speaking" ? (
          <Volume2 className="h-6 w-6 animate-pulse sm:h-8 sm:w-8" />
        ) : (
          <Mic className="h-6 w-6 sm:h-8 sm:w-8" />
        )}
      </button>
      <span className="text-xs font-medium text-[var(--color-mute)] sm:text-sm">{label}</span>
    </div>
  );
}
