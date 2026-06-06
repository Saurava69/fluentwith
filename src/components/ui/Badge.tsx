import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

type Tone = "neutral" | "good" | "warn" | "bad" | "coral" | "indigo";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

const TONE: Record<Tone, string> = {
  neutral: "bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
  good: "bg-[color-mix(in_oklab,var(--color-good),white_82%)] text-[var(--color-good)]",
  warn: "bg-[color-mix(in_oklab,var(--color-warn),white_82%)] text-[var(--color-warn)]",
  bad: "bg-[color-mix(in_oklab,var(--color-bad),white_85%)] text-[var(--color-bad)]",
  coral: "bg-[var(--color-coral-soft)] text-[var(--color-coral)]",
  indigo: "bg-[color-mix(in_oklab,var(--color-indigo),white_85%)] text-[var(--color-indigo)]",
};

export function Badge({ className, tone = "neutral", ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", TONE[tone], className)}
    />
  );
}
