"use client";

// Root error boundary. Catches any uncaught error in a server component or
// client island, shows a friendly retry, and reports to Sentry (if configured).

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";

export default function GlobalError({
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
    <html lang="en">
      <body>
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--color-mute)]">500</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Something broke on our end.</h1>
          <p className="text-sm text-[var(--color-ink-2)]">
            We&apos;ve been notified. Try again in a moment, or head back home.
          </p>
          {error.digest && (
            <p className="font-mono text-[11px] text-[var(--color-mute)]">ref: {error.digest}</p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => reset()}
              className="rounded-full bg-[var(--color-ink)] px-5 py-2 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              Try again
            </button>
            <Link
              href="/"
              className="rounded-full border border-[var(--color-line)] bg-white px-5 py-2 text-sm font-medium hover:bg-[var(--color-paper-2)]"
            >
              Home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
