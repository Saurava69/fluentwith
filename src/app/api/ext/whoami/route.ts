// GET /api/ext/whoami
//
// Confirms a token is valid + returns the owning user's email/name. The
// Options page in the extension calls this when the user clicks "Verify"
// after pasting a token. Returns the same 401 / 410 shape as the other
// /api/ext/* routes so a single error handler in the extension covers
// every endpoint.

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { requireExtensionAuth } from "@/lib/requireExtensionAuth";
import { preflight, withCors } from "@/lib/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

export async function GET(req: NextRequest): Promise<Response> {
  const auth = await requireExtensionAuth(req);
  if (!auth.ok) return withCors(auth.response, req);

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
    Response.json({ ok: true, email: row.email, name: row.name }),
    req,
  );
}
