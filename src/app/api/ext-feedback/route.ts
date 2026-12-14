// POST /api/ext-feedback — anonymous uninstall-survey endpoint.
//
// Triggered by the /goodbye page the extension's uninstall URL points
// at. Intentionally unauthenticated — the user has already uninstalled
// (or is about to) and we can't rely on a token or session cookie.
// The endpoint accepts anonymous submissions and stores them in the
// extension_feedback table.
//
// Abuse posture: this is a small table that will see maybe ~N
// submissions per uninstall. We rate-limit by IP to keep a noisy
// actor from filling the table. We do NOT store the IP — the rate-
// limit layer uses a hashed/windowed counter that doesn't persist the
// raw IP past the window boundary.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { extensionFeedback, UNINSTALL_REASONS } from "@/lib/db/schema";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

const Body = z.object({
  reason: z.enum(UNINSTALL_REASONS),
  note: z.string().trim().max(500).optional().nullable(),
  extensionVersion: z.string().trim().max(32).optional().nullable(),
});

export async function POST(req: NextRequest) {
  // Soft rate limit: 10 submissions per IP per hour (see ext_feedback
  // preset in rateLimit.ts). A real uninstall flow submits once;
  // anything beyond is noise/abuse. No per-user limit — the endpoint
  // is unauthenticated by design (the user has already uninstalled;
  // we have no token).
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || req.headers.get("x-real-ip")
    || null;
  const rl = await rateLimit("ext_feedback", { ip });
  if (!rl.allowed) {
    const retryAfterSec = rl.retryAfterMs
      ? Math.ceil((rl.retryAfterMs - Date.now()) / 1000)
      : 60;
    return NextResponse.json(
      { error: "too many submissions, try again later" },
      { status: 429, headers: { "Retry-After": String(Math.max(1, retryAfterSec)) } },
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid payload", detail: parsed.error.issues[0]?.message },
      { status: 400 },
    );
  }

  const { reason, note, extensionVersion } = parsed.data;
  await db.insert(extensionFeedback).values({
    reason,
    note: note || null,
    extensionVersion: extensionVersion || null,
  });

  return NextResponse.json({ ok: true });
}
