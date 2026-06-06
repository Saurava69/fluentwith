// GET /api/me/sessions
// Returns the authenticated user's recent sessions, newest first, joined with
// any persisted analysis report. Powers the History page.

import { auth } from "@/lib/auth";
import { listSessions } from "@/lib/db/queries/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const rows = await listSessions(session.user.id, { limit: 50 });
  return Response.json({ sessions: rows });
}
