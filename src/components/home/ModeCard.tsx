"use client";

import Link from "next/link";
import { Coffee, Briefcase, Users, Plane, Sparkles, Swords, BookOpen, ScrollText, Youtube, type LucideIcon } from "lucide-react";
import type { ModeMeta } from "@/lib/modes";
import { cn } from "@/lib/utils/cn";

const ICONS: Record<string, LucideIcon> = {
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  ScrollText,
  Youtube,
};

const ACCENT: Record<ModeMeta["accent"], { bg: string; text: string; ring: string }> = {
  coral: { bg: "bg-[var(--color-coral-soft)]", text: "text-[var(--color-coral)]", ring: "ring-[var(--color-coral)]/20" },
  indigo: { bg: "bg-[color-mix(in_oklab,var(--color-indigo),white_85%)]", text: "text-[var(--color-indigo)]", ring: "ring-[var(--color-indigo)]/20" },
  violet: { bg: "bg-[color-mix(in_oklab,var(--color-violet),white_85%)]", text: "text-[var(--color-violet)]", ring: "ring-[var(--color-violet)]/20" },
  sky: { bg: "bg-[color-mix(in_oklab,var(--color-sky),white_85%)]", text: "text-[var(--color-sky)]", ring: "ring-[var(--color-sky)]/20" },
  amber: { bg: "bg-[color-mix(in_oklab,var(--color-amber),white_85%)]", text: "text-[var(--color-amber)]", ring: "ring-[var(--color-amber)]/20" },
  emerald: { bg: "bg-[color-mix(in_oklab,var(--color-emerald),white_85%)]", text: "text-[var(--color-emerald)]", ring: "ring-[var(--color-emerald)]/20" },
  rose: { bg: "bg-[color-mix(in_oklab,var(--color-rose),white_85%)]", text: "text-[var(--color-rose)]", ring: "ring-[var(--color-rose)]/20" },
  // Teal - color-mix produces a soft teal pastel without needing a
  // dedicated --color-teal-soft variable. Same pattern as indigo/violet.
  teal: { bg: "bg-[color-mix(in_oklab,#14b8a6,white_85%)]", text: "text-[#0f766e]", ring: "ring-[#14b8a6]/20" },
};

export function ModeCard({ mode, difficulty }: { mode: ModeMeta; difficulty: string }) {
  const Icon = ICONS[mode.iconKey] || Coffee;
  const a = ACCENT[mode.accent];
  // Reading mode goes to its own picker - it doesn't use the difficulty
  // selector on the home page (each passage is already level-tagged).
  // Video mode same idea - it has a curated picker AND a paste-URL flow.
  const href =
    mode.id === "reading"
      ? "/app/reading"
      : mode.id === "video"
        ? "/app/video"
        : `/app/practice/${mode.id}?difficulty=${difficulty}`;
  return (
    <Link
      href={href}
      className={cn(
        "group relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5",
        "transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-paper)]",
      )}
    >
      <div className={cn("flex h-11 w-11 items-center justify-center rounded-xl", a.bg, a.text)}>
        <Icon className="h-5 w-5" strokeWidth={2} />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold tracking-tight">{mode.label}</h3>
        <p className="text-sm text-[var(--color-mute)] leading-snug">{mode.oneLiner}</p>
      </div>
      <div className="mt-1 flex items-center gap-1 text-xs font-medium text-[var(--color-ink-2)] opacity-0 transition-opacity group-hover:opacity-100">
        {mode.id === "reading"
          ? "Pick a passage →"
          : mode.id === "video"
            ? "Pick a video →"
            : "Start session →"}
      </div>
    </Link>
  );
}
