"use client";

// Small floating affordance for "focus mode" pages (active practice,
// video session, or SRS drill). The global nav is hidden for these
// routes so the user isn't tempted to context-switch mid-session;
// this single chip gives them a way out.
//
// Routes:
//   Practice           → /app
//   Video session      → /app/video
//   Saved drill        → /app/saved

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export function FocusExitButton() {
  const pathname = usePathname();
  let target = "/app";
  let label = "Back";
  if (pathname.startsWith("/app/video/")) {
    target = "/app/video";
    label = "Back to videos";
  } else if (pathname.startsWith("/app/saved/review")) {
    target = "/app/saved";
    label = "Back to saved";
  }
  return (
    <Link
      href={target}
      className="fixed left-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper)]/90 px-3 py-1.5 text-xs font-medium text-[var(--color-ink-2)] shadow-sm backdrop-blur transition hover:bg-[var(--color-paper-2)] sm:left-4 sm:top-4 sm:text-sm"
      aria-label={label}
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

