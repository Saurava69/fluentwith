"use client";

// Per-segment error boundary - catches errors inside any /app/* page without
// kicking the user back to the global root error.

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { Button } from "@/components/ui/Button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="font-mono text-xs uppercase tracking-wider text-[var(--color-mute)]">Something broke</p>
      <h1 className="text-2xl font-semibold tracking-tight">We hit an error.</h1>
      <p className="text-sm text-[var(--color-ink-2)]">Try again, or go home and start fresh.</p>
      {error.digest && <p className="font-mono text-[11px] text-[var(--color-mute)]">ref: {error.digest}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={() => reset()} variant="primary" size="sm">
          Try again
        </Button>
        <Link
          href="/app"
          className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
        >
          Home
        </Link>
      </div>
    </main>
  );
}
