// POST /api/sessions/[id]/opener
//
// Body: { hour, weekday, firstName, recentlySeenIds }
// Returns: { text, id, existed }
//
// Returns the deterministic first assistant turn for a chat session
// AS PLAIN TEXT, and persists it to the messages table so subsequent
// /api/chat calls see it as prior context.
//
// The opener pool (lib/prompts/openers.ts) carries 30+ variants per
// mode with simple context predicates (time of day, weekday, named
// vs anonymous, first-time vs returning). The client passes the
// user's local time (so a Tokyo learner gets night-themed lines at
// midnight even though the server is in Singapore) plus a list of
// variant ids it has shown recently. The picker filters by predicates,
// excludes recents, and hash-picks from what's left so a reload of
// the same session is stable but new sessions feel fresh.
//
// Idempotent: if the session already has an assistant message at
// position 0, return that text. Two reasons: (a) the client may
// double-fire the request on hydration, (b) a session that's already
// had real chat turns shouldn't have its opener recomputed.
//
// Reading and video sessions don't have chat openers - return 409.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { getSession, getUserJourneyState } from "@/lib/db/queries/sessions";
import { appendMessage, getRecentTurns } from "@/lib/db/queries/messages";
import { pickOpener } from "@/lib/prompts/openers";
import { buildWotdOpener } from "@/lib/prompts/wotdOpener";
import type { ChatModeId } from "@/lib/prompts/modes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  /** User's local hour 0..23. Defaults to 12 (afternoon-neutral) when
   *  the client omits it - better than failing the request. */
  hour: z.number().int().min(0).max(23).optional(),
  /** 0=Sunday … 6=Saturday. Defaults to a weekday-neutral 3 (Wed). */
  weekday: z.number().int().min(0).max(6).optional(),
  /** First name from auth profile / onboarding. Empty string allowed. */
  firstName: z.string().max(80).optional(),
  /** Variant ids the client has shown this user recently - used to
   *  rotate the pool without repeating. */
  recentlySeenIds: z.array(z.string().max(60)).max(40).optional(),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { id: sessionId } = await ctx.params;

  let parsed: z.infer<typeof Body> = {};
  try {
    const raw = await req.json();
    const result = Body.safeParse(raw);
    if (result.success) parsed = result.data;
    // On parse failure we fall through to defaults rather than 400 -
    // a malformed body shouldn't block the user from starting a chat.
  } catch {
    // Empty body is fine; same defaults.
  }

  const sessionRow = await getSession(userId, sessionId);
  if (!sessionRow) {
    return Response.json({ error: "session not found" }, { status: 404 });
  }
  if (sessionRow.mode === "reading" || sessionRow.mode === "video") {
    return Response.json(
      { error: "openers are only for chat modes" },
      { status: 409 },
    );
  }

  // Idempotency: if any messages already exist for this session, return
  // the first assistant turn we find instead of inserting a duplicate.
  const earliest = await getRecentTurns(userId, sessionId, 2);
  const first = earliest[0];
  if (first && first.role === "assistant") {
    return Response.json({ text: first.content, id: null, existed: true });
  }

  // Look up returning vs first-time. Cheap query, single round trip.
  const journey = await getUserJourneyState(userId);
  const isReturning = journey.endedSessionCount > 0;

  // WOTD path: if the session was started with focus words, swap to the
  // dynamic wotd opener so the very first assistant turn names the
  // words concretely. The standard variants pool can't do this because
  // it's static text. Subsequent /api/chat turns also see focusWords
  // via the session row and get a "weave these in" directive in the
  // system prompt.
  let openerText: string;
  let openerId: string;
  if (sessionRow.focusWords && sessionRow.focusWords.length > 0) {
    const wotd = buildWotdOpener({
      focusWords: sessionRow.focusWords,
      firstName: (parsed.firstName ?? "").trim(),
      sessionId,
    });
    openerText = wotd.text;
    openerId = wotd.id;
  } else {
    const picked = pickOpener(
      sessionRow.mode as ChatModeId,
      {
        hour: parsed.hour ?? 12,
        weekday: parsed.weekday ?? 3,
        firstName: (parsed.firstName ?? "").trim(),
        isReturning,
        recentlySeenIds: parsed.recentlySeenIds ?? [],
      },
      sessionId,
    );
    openerText = picked.text;
    openerId = picked.id;
  }

  const now = new Date();
  await appendMessage({
    userId,
    sessionId,
    role: "assistant",
    content: openerText,
    startedAt: now,
    endedAt: now,
  });

  return Response.json({ text: openerText, id: openerId, existed: false });
}
