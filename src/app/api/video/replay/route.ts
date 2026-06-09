// POST /api/video/replay
//
// Body: { clipId, videoExternalId, cueStartMs }
// Returns: { sessionId, redirectUrl }
//
// "Replay this saved item in our app" - used by the /app/saved page so
// tapping a saved item drops the user back into our video-practice
// surface at the right cue, instead of bouncing them out to youtube.com.
//
// Mechanics:
//   - Curated source: the saved_item.clipId is a curated id like
//     "casual-coffee-01". We create a fresh practice_session with mode
//     'video' + the matching curated clip, and redirect to
//     /app/video/<sid>?clip=<clipId>&t=<startSec>.
//   - User-URL source: the saved_item.clipId looks like "yt:<youtubeId>".
//     We create a session with source: 'user_url' and redirect to
//     /app/video/<sid>?yt=<youtubeId>&src=user&t=<startSec>.
//
// We deliberately don't reopen the *original* session - its endedAt is
// set, its captions snapshot is finalized, and it may have analyze
// state we don't want to clobber. A new session is cheap and keeps the
// History page accurate ("watched this clip 3 times" reads better than
// "1 session that keeps reopening").
//
// The created session re-runs the same start path as POST /api/sessions
// with mode === "video" - it inserts the video_attempts stub, so this
// session shows up in History like any other.

import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireApiAuth } from "@/lib/requireApiAuth";
import { db } from "@/lib/db/client";
import { savedItems } from "@/lib/db/schema";
import { createSession } from "@/lib/db/queries/sessions";
import { addVideoAttemptStub, findCachedCaptions } from "@/lib/db/queries/videoAttempts";
import { rateLimit, getRequestIp } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  clipId: z.string().min(1).max(120),
  videoExternalId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  cueStartMs: z.number().int().min(0).max(36_000_000), // 10h ceiling
});

export async function POST(req: NextRequest): Promise<Response> {
  const authCtx = await requireApiAuth();
  if (!authCtx.ok) return authCtx.response;
  const userId = authCtx.userId;

  // Reuse the sessions limit - replay creates a fresh practice_session
  // row, same as a normal start. No need for a separate bucket.
  const rl = await rateLimit("sessions", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }
  const { clipId, videoExternalId, cueStartMs } = parsed.data;

  // Ownership check — the user must have at least one saved_item with
  // this (clipId, videoExternalId) tuple. Without this guard, any
  // authenticated user could spam this endpoint with arbitrary YouTube
  // IDs to dispatch caption-fetching Inngest jobs and pollute their
  // own session history with random clips. 404 (not 403) so we don't
  // confirm whether the tuple exists for someone else.
  const [owned] = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(
      and(
        eq(savedItems.userId, userId),
        eq(savedItems.clipId, clipId),
        eq(savedItems.videoExternalId, videoExternalId),
      ),
    )
    .limit(1);
  if (!owned) {
    return Response.json({ error: "not found" }, { status: 404 });
  }

  // Source detection from clipId. Curated ids are kebab-case slugs;
  // user-URL ids are prefixed "yt:". Anything else is a malformed
  // saved_item - reject so we don't silently create a broken session.
  const isUserUrl = clipId.startsWith("yt:");

  // Cue start time, rounded down to a whole second. YouTube's `t=`
  // parameter takes seconds and our session-page query param does too.
  // Subtract 0.5s so the user lands a touch BEFORE the cue starts -
  // gives audio context, doesn't miss the first word.
  const startSec = Math.max(0, Math.floor(cueStartMs / 1000) - 1);

  const { id } = await createSession(userId, "video", "intermediate");

  // Try the cross-session caption cache for user URLs. The saved item
  // we're replaying came from a prior session that DID fetch captions,
  // so this should almost always hit. Curated clips bypass - their
  // cues live inline in source.
  let cachedSnapshot = null;
  if (isUserUrl) {
    cachedSnapshot = await findCachedCaptions(videoExternalId);
  }

  await addVideoAttemptStub({
    sessionId: id,
    videoSource: isUserUrl ? "user_url" : "curated",
    videoExternalId,
    videoUrl: `https://www.youtube.com/watch?v=${videoExternalId}`,
    captionsSnapshot: cachedSnapshot ?? undefined,
    // Curated cues are inline; user URLs use the cache when available
    // and fall back to Inngest on miss. Same logic as POST /api/sessions.
    captionsStatus: !isUserUrl || cachedSnapshot ? "ready" : "pending",
  });

  if (isUserUrl && !cachedSnapshot) {
    try {
      await inngest.send({
        name: "video/captions-fetch-requested",
        data: { sessionId: id, youtubeId: videoExternalId },
      });
    } catch (e) {
      console.error(`[/api/video/replay] couldn't dispatch captions fetch for ${id}:`, e);
    }
  }

  const redirectUrl = isUserUrl
    ? `/app/video/${id}?yt=${videoExternalId}&src=user&t=${startSec}`
    : `/app/video/${id}?clip=${encodeURIComponent(clipId)}&t=${startSec}`;

  return Response.json({ sessionId: id, redirectUrl });
}
