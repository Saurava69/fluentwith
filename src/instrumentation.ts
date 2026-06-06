// Sentry initialization — Next.js calls this automatically for both server
// and edge runtimes (instrumentation hook).
//
// Behavior:
//   - If SENTRY_DSN is not set, Sentry is a no-op (safe for local dev).
//   - When set, captures uncaught errors + manual Sentry.captureException calls.
//   - We deliberately disable performance tracing (tracesSampleRate=0) to keep
//     the free-tier event budget for actual errors.

import * as Sentry from "@sentry/nextjs";

export function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV,
      tracesSampleRate: 0,
      // Don't capture 4xx — those aren't bugs, they're user errors.
      beforeSend(event) {
        const tag = event.tags?.["http.status_code"];
        if (tag && Number(tag) < 500) return null;
        return event;
      },
    });
  }
}

export const onRequestError = Sentry.captureRequestError;
