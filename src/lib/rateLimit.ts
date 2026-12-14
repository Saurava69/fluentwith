// Rate limiter - sliding-window counter backed by Postgres.
//
// No external deps (no Redis, no Upstash). The table holds one row per
// (key, window_start) where windowStart is the bucket boundary. We sum
// counts across the trailing N buckets to get the rolling count.
//
// Two presets cover everything we need:
//   chat (/api/chat)        - 60/min/user, 200/min/ip
//   sessions (/api/sessions) - 30/day/user, 60/day/ip
//
// Usage:
//   const ok = await rateLimit("chat", { userId, ip });
//   if (!ok.allowed) return Response.json({error:"rate-limited", retryAfter:ok.retryAfter}, {status:429});
//
// Concurrency: we use a single UPSERT per call. Postgres serializes the
// row-level conflict resolution so two concurrent requests can't both write
// `count=1` - one writes 1, the other writes 2.

import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rateLimitBuckets } from "@/lib/db/schema";

interface Limit {
  /** How many requests per window. */
  perWindow: number;
  /** Window size in ms. */
  windowMs: number;
  /** Bucket size in ms (must divide windowMs). 60_000 (1 minute) is fine. */
  bucketMs: number;
}

const PRESETS = {
  // 60/min/user, 200/min/ip
  chat_user: { perWindow: 60, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  chat_ip: { perWindow: 200, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 30/day/user, 60/day/ip
  sessions_user: { perWindow: 30, windowMs: 24 * 3600_000, bucketMs: 3600_000 } satisfies Limit,
  sessions_ip: { perWindow: 60, windowMs: 24 * 3600_000, bucketMs: 3600_000 } satisfies Limit,

  // 10/min/user, 30/min/ip - caps a single user well under Groq's 20 RPM
  // free-tier ceiling so one runaway client can't blow the shared quota.
  transcribe_user: { perWindow: 10, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  transcribe_ip: { perWindow: 30, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 5/hour/user, 20/hour/ip - exporting your full account dump is expensive
  // (pulls every session, message, mistake, exercise). Authenticated users
  // can only call this a handful of times per hour to stop them hammering
  // the DB.
  export_user: { perWindow: 5, windowMs: 3600_000, bucketMs: 600_000 } satisfies Limit,
  export_ip: { perWindow: 20, windowMs: 3600_000, bucketMs: 600_000 } satisfies Limit,

  // 60/min/user, 200/min/ip - vocab lookups + saves fire many times per
  // video session (one per word/sentence tap). Higher than chat because
  // each call is cheap (cached definitions, single Haiku-class call on
  // miss) and users tap a lot.
  vocab_user: { perWindow: 60, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  vocab_ip: { perWindow: 200, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 20/min/user, 60/min/ip - extension routes (/api/ext/*). Tighter than
  // in-app vocab because a leaked extension token is a write-mostly
  // attack vector with no UI brake. Real users tap ~one word at a time
  // when reading; even a fast learner saving every word in a paragraph
  // stays well under 20/min. Attackers grinding the lookup endpoint to
  // burn LLM budget, or the saved-items endpoint to pollute the user's
  // library, get capped 3x harder.
  vocab_ext_user: { perWindow: 20, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  vocab_ext_ip: { perWindow: 60, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 30/min/user, 100/min/ip - the coach is intentionally pace-limited
  // half of /api/chat. A coach turn carries ~600 tokens of system
  // prompt every time; blowing through this preset would be the user
  // hammering send mid-stream. Dedicated bucket so a noisy coach
  // doesn't eat the user's /api/chat budget.
  coach_user: { perWindow: 30, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  coach_ip: { perWindow: 100, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 120/min/user, 600/min/ip - read-only /api/me/* endpoints. These
  // are cheap (single-row reads or small aggregates) but get hit
  // repeatedly by client-side polling and progress views. The cap
  // exists to bound DB cost from a buggy client or abusive script;
  // a real user navigating the app stays well under it.
  read_user_user: { perWindow: 120, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,
  read_user_ip: { perWindow: 600, windowMs: 60_000, bucketMs: 10_000 } satisfies Limit,

  // 10/hour/ip - anonymous uninstall-feedback submissions. The real
  // uninstall flow fires at most once. Anything beyond is noise or a
  // bored actor filling the table. No per-user preset — the endpoint
  // is unauthenticated (the user just uninstalled; we have no token).
  ext_feedback_user: { perWindow: 999, windowMs: 3600_000, bucketMs: 600_000 } satisfies Limit,
  ext_feedback_ip: { perWindow: 10, windowMs: 3600_000, bucketMs: 600_000 } satisfies Limit,
} as const;

export type LimitKind = "chat" | "sessions" | "transcribe" | "export" | "vocab" | "vocab_ext" | "coach" | "read_user" | "ext_feedback";

export interface LimitResult {
  allowed: boolean;
  /** When the next request would be allowed (epoch ms). */
  retryAfterMs?: number;
}

/**
 * Check + record a request against the limiter. Both userId and ip are checked;
 * the request is allowed only if BOTH are within their respective limits.
 *
 * In non-production environments the limiter is a no-op - local iteration on
 * the reading/practice flows would otherwise burn through the daily cap in
 * minutes. Production preserves the full caps. Override either way with
 * `RATE_LIMIT_FORCE=on` (always enforce) or `RATE_LIMIT_FORCE=off` (always
 * skip) when you actually want to test rate-limiting locally / disable it in
 * a hosted env.
 */
export async function rateLimit(
  kind: LimitKind,
  args: { userId?: string | null; ip?: string | null },
): Promise<LimitResult> {
  const force = process.env.RATE_LIMIT_FORCE;
  if (force === "off") return { allowed: true };
  if (force !== "on" && process.env.NODE_ENV !== "production") {
    return { allowed: true };
  }

  const checks: { key: string; limit: Limit }[] = [];
  if (args.userId) {
    checks.push({ key: `${kind}:user:${args.userId}`, limit: PRESETS[`${kind}_user` as keyof typeof PRESETS] });
  }
  if (args.ip) {
    checks.push({ key: `${kind}:ip:${args.ip}`, limit: PRESETS[`${kind}_ip` as keyof typeof PRESETS] });
  }
  if (checks.length === 0) return { allowed: true };

  for (const { key, limit } of checks) {
    const r = await checkOne(key, limit);
    if (!r.allowed) return r;
  }
  return { allowed: true };
}

async function checkOne(key: string, limit: Limit): Promise<LimitResult> {
  const now = Date.now();
  const bucketStart = new Date(Math.floor(now / limit.bucketMs) * limit.bucketMs);
  const windowStart = new Date(now - limit.windowMs);

  // Atomic upsert: increment current bucket. ON CONFLICT updates count.
  await db
    .insert(rateLimitBuckets)
    .values({ key, windowStart: bucketStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitBuckets.key, rateLimitBuckets.windowStart],
      set: { count: sql`${rateLimitBuckets.count} + 1` },
    });

  // Sum trailing buckets in the window.
  const [row] = await db
    .select({ total: sql<number>`COALESCE(SUM(${rateLimitBuckets.count}), 0)::int` })
    .from(rateLimitBuckets)
    .where(and(eq(rateLimitBuckets.key, key), gte(rateLimitBuckets.windowStart, windowStart)));

  const total = row?.total ?? 0;
  if (total > limit.perWindow) {
    return {
      allowed: false,
      retryAfterMs: bucketStart.getTime() + limit.bucketMs - now,
    };
  }

  // Opportunistic cleanup: 1% chance per call, delete buckets older than 24h.
  if (Math.floor(now / 1000) % 100 === 0) {
    void db
      .delete(rateLimitBuckets)
      .where(sql`${rateLimitBuckets.windowStart} < ${new Date(now - 24 * 3600_000)}`)
      .catch(() => undefined);
  }

  return { allowed: true };
}

/** Pull the client IP from a Next.js Request - best-effort. */
export function getRequestIp(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  return null;
}
