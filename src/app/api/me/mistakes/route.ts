// GET /api/me/mistakes - recent active mistakes, grouped by ruleKey
import { auth } from "@/lib/auth";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const aggregates = await aggregateActiveByRule(session.user.id, 30);
  return Response.json({ aggregates });
}
