"use client";

// ThemeToggle — discreet single-button cycle through light / dark /
// system. Lives in MarketingNav and HomeHeader so it appears on
// every page.
//
// The icon reflects the user's CHOICE (so "system" shows a monitor
// icon, not the resolved-light or resolved-dark icon). That way the
// button is honest about what state it's in: a user who picked
// "system" wants to see they're tracking system, even if system is
// currently dark.
//
// Click cycles: system → light → dark → system.
// Long-press / right-click could open a real menu later; for now
// the cycle covers the use case and keeps the chrome minimal.

import { Moon, Sun, Monitor } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";

const LABEL: Record<"light" | "dark" | "system", string> = {
  light: "Light theme",
  dark: "Dark theme",
  system: "System theme",
};

export function ThemeToggle() {
  const { choice, cycle } = useTheme();
  const Icon = choice === "system" ? Monitor : choice === "dark" ? Moon : Sun;

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`${LABEL[choice]} (click to cycle)`}
      title={`${LABEL[choice]} — click to cycle`}
      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-line)] text-[var(--color-ink-2)] transition hover:border-[var(--color-coral)] hover:text-[var(--color-coral)]"
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2} />
    </button>
  );
}
