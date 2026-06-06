// Typed query helpers for video_attempts.
//
// One row per `practice_sessions` where mode = 'video'. Created as a stub
// at session start (so History can show "Video session - in progress" if
// the user bails) and updated at end-of-session with the captions snapshot.

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { practiceSessions, videoAttempts } from "@/lib/db/schema";
import type { VideoAttemptRow, VideoCaptionsSnapshot } from "@/lib/db/schema/video";

export interface VideoAttemptStubInput {
  sessionId: string;
  videoSource: "curated" | "user_url";
  videoExternalId: string;
  videoUrl: string;
  /** Empty cues at start; populated at end-of-session OR by the
   *  Inngest fetcher for user URLs. Curated callers should pre-populate
   *  this with the committed-to-source cues. */
  captionsSnapshot?: VideoCaptionsSnapshot;
  /** Initial captions lifecycle. Curated callers pass 'ready' since
   *  cues are inline. User-URL callers pass 'pending' (or omit, since
   *  pending is the default) - the Inngest fetcher transitions to
   *  ready/failed/unsupported. */
  captionsStatus?: "pending" | "ready" | "failed" | "unsupported";
}

/**
 * Insert a video_attempts row paired with an existing practice_sessions
 * row. Idempotent - re-running with the same sessionId is a no-op.
 */
export async function addVideoAttemptStub(input: VideoAttemptStubInput): Promise<void> {
  await db
    .insert(videoAttempts)
    .values({
      sessionId: input.sessionId,
      videoSource: input.videoSource,
      videoExternalId: input.videoExternalId,
      videoUrl: input.videoUrl,
      captionsSnapshot: input.captionsSnapshot ?? { cues: [] },
      captionsStatus: input.captionsStatus ?? "pending",
    })
    .onConflictDoNothing({ target: videoAttempts.sessionId });
}

/**
 * Update the captions snapshot at end-of-session. Called by
 * /api/sessions/[id]/end-video. Caller is responsible for ownership
 * checks via the sessions table; this helper trusts its sessionId.
 */
export async function setVideoCaptionsSnapshot(
  sessionId: string,
  snapshot: VideoCaptionsSnapshot,
): Promise<void> {
  await db
    .update(videoAttempts)
    .set({ captionsSnapshot: snapshot })
    .where(eq(videoAttempts.sessionId, sessionId));
}

/**
 * Read the video attempt for a session, scoped by userId via a join on
 * practice_sessions. Returns null if the session belongs to someone else
 * or isn't a video session.
 */
export async function getVideoAttempt(
  userId: string,
  sessionId: string,
): Promise<VideoAttemptRow | null> {
  const rows = await db
    .select({ va: videoAttempts })
    .from(videoAttempts)
    .innerJoin(practiceSessions, eq(videoAttempts.sessionId, practiceSessions.id))
    .where(and(eq(videoAttempts.sessionId, sessionId), eq(practiceSessions.userId, userId)))
    .limit(1);
  return rows[0]?.va ?? null;
}

/**
 * Cross-session caption cache lookup. Captions are video-content-level
 * data, not user-specific - if any prior session of any user fetched
 * captions for this YouTube id and got a 'ready' snapshot, we can
 * reuse that snapshot for a new session of the same video.
 *
 * Skips the Inngest fetch entirely on cache hit (saves ~30s of YouTube
 * scraping). The session.captions_status flips to 'ready' immediately.
 *
 * Returns the most-recently-fetched ready snapshot, or null on miss.
 * We don't bound by age - YouTube transcripts rarely change after a
 * video is published, and even when they do (e.g., owner uploads
 * better captions), our snapshot stays consistent for the user's
 * saved-items, which is the more important property.
 */
export async function findCachedCaptions(
  youtubeId: string,
): Promise<VideoCaptionsSnapshot | null> {
  const rows = await db
    .select({ snapshot: videoAttempts.captionsSnapshot })
    .from(videoAttempts)
    .where(
      and(
        eq(videoAttempts.videoExternalId, youtubeId),
        eq(videoAttempts.captionsStatus, "ready"),
      ),
    )
    // Newest first - covers the rare case of YouTube updating captions
    // and the new fetch winning over an older entry.
    .orderBy(desc(videoAttempts.createdAt))
    .limit(1);
  const snap = rows[0]?.snapshot;
  // Defensive: a 'ready' row with empty cues shouldn't exist, but if
  // some bug ever produces one, treat it as a miss so we re-fetch.
  if (!snap || !snap.cues || snap.cues.length === 0) return null;
  return snap;
}
