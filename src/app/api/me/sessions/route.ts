// GET /api/me/sessions
// Returns the authenticated user's recent sessions, newest first, joined with
// any persisted analysis report. Powers the History page.

import { requireApiAuth } from "@/lib/requireApiAuth";
import { listSessions } from "@/lib/db/queries/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rows = await listSessions(userId, { limit: 50 });
  return Response.json({ sessions: rows });
}
