// POST /api/sessions
//   Body: { mode, difficulty, video? }
//   Returns: { id }
//
// Creates a practice_sessions row owned by the authenticated user. The
// client uses the returned id for all subsequent /api/chat calls (or the
// reading / video flows) and at end-of-session.
//
// Video sessions: when `mode === "video"` the body MUST include a
// `video` object with `{ source, youtubeId, clipId? }`. We additionally
// insert a video_attempts stub row in the same handler so History can
// show the session even if the user bails before end-of-session. The
// captions snapshot is populated later via /api/sessions/[id]/end-video.

import { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { createSession } from "@/lib/db/queries/sessions";
import { addVideoAttemptStub, findCachedCaptions } from "@/lib/db/queries/videoAttempts";
import { DifficultySchema, ModeSchema } from "@/lib/schemas/analysis";
import { getRequestIp, rateLimit } from "@/lib/rateLimit";
import { inngest } from "@/lib/inngest/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VideoMeta = z.object({
  source: z.enum(["curated", "user_url"]),
  youtubeId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  /** Optional curated clip id. Stored as `clipId` on saved_items rows;
   *  for user URLs we synthesize one as `yt:<youtubeId>`. */
  clipId: z.string().min(1).max(120).optional(),
});

const Body = z.object({
  mode: ModeSchema,
  difficulty: DifficultySchema,
  video: VideoMeta.optional(),
  /** Optional list of words to focus this session on (typically from
   *  the home Word-of-the-Day card). Capped at 10 to keep the system
   *  prompt sane; each word capped at 40 chars. */
  focusWords: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
}).refine(
  (b) => b.mode !== "video" || !!b.video,
  { message: "video metadata required when mode is 'video'", path: ["video"] },
);

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const rl = await rateLimit("sessions", { userId: session.user.id, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request", issues: parsed.error.flatten() }, { status: 400 });
  }

  const { id } = await createSession(
    session.user.id,
    parsed.data.mode,
    parsed.data.difficulty,
    parsed.data.focusWords,
  );

  // Video stub - insert in the same request so History never shows a
  // video session without an attached attempt row.
  //
  // Curated:  captions live in source, mark `ready` immediately.
  // User URL: try the cross-session caption cache first. If a previous
  //           session of any user already fetched captions for this
  //           YouTube id, copy that snapshot - saves 30s of Inngest
  //           scrape time. On cache miss, mark `pending` and dispatch
  //           the Inngest job.
  if (parsed.data.mode === "video" && parsed.data.video) {
    const v = parsed.data.video;
    let cachedSnapshot = null;
    if (v.source === "user_url") {
      cachedSnapshot = await findCachedCaptions(v.youtubeId);
    }
    await addVideoAttemptStub({
      sessionId: id,
      videoSource: v.source,
      videoExternalId: v.youtubeId,
      videoUrl: `https://www.youtube.com/watch?v=${v.youtubeId}`,
      captionsSnapshot: cachedSnapshot ?? undefined,
      captionsStatus:
        v.source === "curated" || cachedSnapshot ? "ready" : "pending",
    });
    if (v.source === "user_url" && !cachedSnapshot) {
      try {
        await inngest.send({
          name: "video/captions-fetch-requested",
          data: { sessionId: id, youtubeId: v.youtubeId },
        });
      } catch (e) {
        // Don't fail the session create - the row is `pending`, the
        // user can retry from the session page. Log so we notice if
        // Inngest is misconfigured.
        console.error(`[/api/sessions] couldn't dispatch captions fetch for ${id}:`, e);
      }
    }
  }

  return Response.json({ id });
}
