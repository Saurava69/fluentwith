"use client";

// Sentry client init. No replays, no profiling, just error capture.

import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0,
    integrations: [],
    // Don't capture noisy network failures from offline users.
    ignoreErrors: ["NetworkError", "Load failed", "Failed to fetch"],
  });
}
