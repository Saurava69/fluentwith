// GET /api/ext/whoami
//
// Confirms a token is valid + returns:
//   - `email`: REDACTED form of the owning user's email (e.g.
//             "s****@sap.com"), for the "Signed in as ..." UI label.
//   - `name`:  display name (full).
//   - `mymemoryDe`: stable, opaque identifier safe to pass as MyMemory's
//             `de=` parameter (which lifts the free-tier translation cap
//             from 5K → 50K words/day per identifier).
//
// The Options page in the extension calls this when the user clicks
// "Verify" after pasting a token. Returns the same 401 / 410 shape as
// the other /api/ext/* routes so a single error handler in the extension
// covers every endpoint.
//
// Why redact the email: a leaked or guessed token would otherwise let
// an attacker probe whoami once and learn the owning user's exact
// email — a starting point for phishing or correlating with other
// breaches. Showing "s****@sap.com" still answers the legitimate UX
// question ("is this my work or my personal account?") without
// disclosing the full address.
//
// Why mymemoryDe is separate from the redacted email: MyMemory's `de=`
// param boosts the daily word cap *per identifier*. Passing the
// REDACTED email (e.g. "s****@sap.com") would collapse every user
// whose local-part starts with "s" and whose domain is sap.com into
// one shared bucket — way worse than not setting `de=` at all.
// Passing a RANDOM string per request defeats the boost (each call
// looks like a new identifier with a fresh quota of zero usage).
// We need stable-per-user + opaque-to-attackers + email-shaped, which
// is what a userId-keyed hash delivers.
//
// Why rate-limit: the per-user `vocab_ext` bucket caps token-probe
// enumeration. Without it, an attacker with a list of guessed-or-leaked
// tokens could test each one for validity at network speed.

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

/**
 * "alice@example.com" -> "a****@example.com".
 * "x@example.com"     -> "*@example.com".
 * Anything not shaped like an email passes through unchanged.
 * The exact mask length is fixed (4 stars) so you can't infer the
 * original local-part length from the response.
 */
function redactEmail(raw: string): string {
  const at = raw.indexOf("@");
  if (at <= 0) return raw;
  const local = raw.slice(0, at);
  const domain = raw.slice(at);
  if (local.length <= 1) return `*${domain}`;
  return `${local[0]}****${domain}`;
}

/**
 * Stable, opaque, email-shaped identifier for MyMemory's `de=` param.
 * sha256(userId) → 12 hex chars → "<hex>@fluentwith.com". The domain
 * is one we own so any rare bounce-back from MyMemory lands somewhere
 * we can read. The hash is keyed by userId (not email) so a leaked
 * token reveals only the hash, not the underlying email.
 */
function mymemoryDeForUser(userId: string): string {
  const hash = createHash("sha256")
    .update(`fluentwith:mymemory-de:${userId}`)
    .digest("hex")
    .slice(0, 12);
  return `${hash}@fluentwith.com`;
}

export async function GET(req: NextRequest): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

  const limit = await rateLimit("vocab_ext", { userId: auth.userId, ip: getRequestIp(req) });
  if (!limit.allowed) {
    return withCors(
      Response.json(
        { error: "rate-limited", retryAfterMs: limit.retryAfterMs },
        { status: 429 },
      ),
      req,
    );
  }

  const [row] = await db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);
  if (!row) {
    // The auth helper would have rejected before this if the user row
    // were missing - but the join could race with a deletion. 401 is
    // the safe default.
    return withCors(Response.json({ error: "unauthorized" }, { status: 401 }), req);
  }

  return withCors(
    Response.json({
      ok: true,
      email: redactEmail(row.email ?? ""),
      name: row.name,
      mymemoryDe: mymemoryDeForUser(auth.userId),
    }),
    req,
  );
}
