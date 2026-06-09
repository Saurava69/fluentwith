// GET /api/me/mistakes - recent active mistakes, grouped by ruleKey
import { requireApiAuth } from "@/lib/requireApiAuth";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const aggregates = await aggregateActiveByRule(userId, 30);
  return Response.json({ aggregates });
}
