// GET /api/me/mistakes - recent active mistakes, grouped by ruleKey
import { requireApiAuth } from "@/lib/requireApiAuth";
import { rateLimit } from "@/lib/rateLimit";
import { aggregateActiveByRule } from "@/lib/db/queries/mistakes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;
  const rl = await rateLimit("read_user", { userId });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }
  const aggregates = await aggregateActiveByRule(userId, 30);
  return Response.json({ aggregates });
}
