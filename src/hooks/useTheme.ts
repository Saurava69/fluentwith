"use client";

// useTheme — small hook that owns the theme state for the whole app.
//
// Three values: "light" | "dark" | "system". "system" follows
// prefers-color-scheme dynamically; "light" / "dark" override.
//
// Storage:
//   - localStorage["fluentwith:theme"] = the user's explicit choice
//     ("light" / "dark" / "system"). Empty / missing = "system".
//   - The actual theme that's APPLIED is on <html data-theme="...">.
//     ThemeScript (rendered in <head>) sets this synchronously
//     before paint to avoid FOUC; this hook keeps it in sync after.
//
// This hook reads + writes the localStorage value AND mirrors the
// chosen-or-system-resolved theme onto <html>. Components that just
// want to read the current applied theme can read
// document.documentElement.dataset.theme directly, or call this hook
// and use `resolvedTheme`.

import { useCallback, useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "fluentwith:theme";

/** Resolve "system" against the OS / browser preference. */
function systemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readChoice(): ThemeChoice {
  if (typeof window === "undefined") return "system";
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* localStorage disabled / private mode — fall through */
  }
  return "system";
}

function applyToDom(resolved: ResolvedTheme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = resolved;
}

export function useTheme() {
  // Track the user's CHOICE separately from the resolved theme. The
  // toggle button renders based on choice (so it can show "system"
  // explicitly); the rest of the UI cares about resolved.
  const [choice, setChoiceState] = useState<ThemeChoice>("system");
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  // On mount, hydrate state from localStorage + DOM.
  useEffect(() => {
    const c = readChoice();
    setChoiceState(c);
    const r: ResolvedTheme = c === "system" ? systemTheme() : c;
    setResolved(r);
    applyToDom(r);
  }, []);

  // Watch the OS preference. Only relevant when choice === "system";
  // when the user has an explicit pick we ignore OS changes.
  useEffect(() => {
    if (choice !== "system" || typeof window === "undefined") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => {
      const r: ResolvedTheme = e.matches ? "dark" : "light";
      setResolved(r);
      applyToDom(r);
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    const r: ResolvedTheme = next === "system" ? systemTheme() : next;
    setResolved(r);
    applyToDom(r);
  }, []);

  /** Cycle: system → light → dark → system. The toggle button uses
   *  this so a single click moves through the three states. */
  const cycle = useCallback(() => {
    const order: ThemeChoice[] = ["system", "light", "dark"];
    const idx = order.indexOf(choice);
    setChoice(order[(idx + 1) % order.length]!);
  }, [choice, setChoice]);

  return { choice, resolved, setChoice, cycle };
}
