// /api/coach/action — confirm-required action execution.
//
// Body: { messageId, confirm }
//
// Used by GoalUpdateCard's Confirm button. The chat handler already
// persisted the action with confirmRequired: true and oldGoal/newGoal
// in result. We re-read the row, do the actual UPDATE (currently
// only set_goal), and update the toolCall on the message so a page
// reload renders the post-confirm state.
//
// Returns the updated tool call so the client can swap the card to
// its "confirmed" view immediately.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import {
  getCoachMessageForUser,
  updateCoachMessageToolCalls,
} from "@/lib/db/queries/coach";
import { executeSetGoalConfirmed } from "@/lib/coach/actions";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  messageId: z.string().uuid(),
  confirm: z.boolean().default(true),
});

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // Same rate limit as chat — confirming an action is the same
  // surface as sending a message from the user's perspective.
  const rl = await rateLimit("coach", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429 },
    );
  }

  let body: unknown;
  try { body = await req.json(); } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const row = await getCoachMessageForUser(userId, parsed.data.messageId);
  if (!row) return Response.json({ error: "not found" }, { status: 404 });

  const toolCalls = (row.toolCalls ?? []) as CoachToolCall[];
  if (toolCalls.length === 0) {
    return Response.json({ error: "message has no actions" }, { status: 409 });
  }

  // For v1, only set_goal needs confirmation. If we add others
  // (delete-mistake, etc.) they'd be dispatched here too.
  const tc = toolCalls[0]!;
  if (tc.action !== "set_goal") {
    return Response.json({ error: "action does not require confirmation" }, { status: 409 });
  }
  if (tc.confirmedAt) {
    // Idempotent — re-clicking confirm doesn't re-fire the UPDATE.
    return Response.json({ ok: true, toolCall: tc });
  }

  // The user said no — record it and don't execute.
  if (!parsed.data.confirm) {
    const next: CoachToolCall = {
      ...tc,
      confirmRequired: false,
      result: { ...(tc.result ?? {}), declined: true },
    };
    await updateCoachMessageToolCalls(row.id, [next]);
    return Response.json({ ok: true, toolCall: next });
  }

  // Confirmed. Pull the new goal from params + execute.
  const goal = (tc.params as { goal?: string }).goal;
  if (!goal || typeof goal !== "string") {
    return Response.json({ error: "malformed action" }, { status: 400 });
  }

  let oldGoal: string | null = null;
  try {
    const exec = await executeSetGoalConfirmed(userId, goal);
    oldGoal = exec.oldGoal;
  } catch (e) {
    console.error("[coach/action] set_goal failed:", e);
    return Response.json({ error: "execution failed" }, { status: 500 });
  }

  const next: CoachToolCall = {
    ...tc,
    confirmRequired: false,
    confirmedAt: new Date().toISOString(),
    result: { ...(tc.result ?? {}), oldGoal, newGoal: goal },
  };
  await updateCoachMessageToolCalls(row.id, [next]);
  return Response.json({ ok: true, toolCall: next });
}
