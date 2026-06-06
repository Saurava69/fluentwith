// GET /api/me/profile - latest profile snapshot
import { auth } from "@/lib/auth";
import { getProfileSnapshot } from "@/lib/db/queries/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const snap = await getProfileSnapshot(session.user.id);
  return Response.json({ snapshot: snap });
}
