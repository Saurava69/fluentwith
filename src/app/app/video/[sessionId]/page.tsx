// /app/video/[sessionId] - server component.
//
// Resolves the session, the clip metadata, and the captions snapshot.
// Hands off to <VideoSessionClient> for the interactive shell.
//
// Two source paths:
//   - Curated (?clip=<id>): captions live inline in
//     lib/video/clips.server.ts. Always ready at SSR time, zero
//     external fetch.
//   - User URL (?yt=<id>&src=user): captions are fetched by the
//     fetchVideoCaptions Inngest job, dispatched at session creation.
//     This SSR page reads whatever's in video_attempts at render time:
//       - status='ready' → cues are in captions_snapshot, render normally
//       - status='pending' → cues empty; client polls for completion
//       - status='unsupported' → typed error subtype, render error
//       - status='failed' → render generic try-again
//     Critical: this page NEVER calls fetchCaptions() synchronously
//     anymore. The user-URL fetch can take 30+ seconds in the wild;
//     blocking SSR on it gave a hung-page experience.

import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getSessionHead } from "@/lib/db/queries/sessions";
import { listSavedForClip } from "@/lib/db/queries/savedItems";
import { getVideoAttempt } from "@/lib/db/queries/videoAttempts";
import { getClip } from "@/lib/video/clips.server";
import type { CaptionsUnavailableSubtype } from "@/lib/video/youtube";
import { VideoSessionClient } from "./VideoSessionClient";
import type { VideoCue } from "@/lib/db/schema/video";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ clip?: string; yt?: string; src?: string; t?: string }>;
}

export default async function VideoSessionPage({ params, searchParams }: PageProps) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  const { sessionId } = await params;
  const { clip: clipParam, yt: ytParam, t: tParam } = await searchParams;

  const sessionRow = await getSessionHead(userId, sessionId);
  if (!sessionRow || sessionRow.mode !== "video") notFound();

  let cues: VideoCue[] = [];
  let title = "Video practice";
  let clipId: string;
  let youtubeId: string;
  let errorSubtype: CaptionsUnavailableSubtype | null = null;
  let captionsStatus: "ready" | "pending" | "failed" | "unsupported" = "ready";

  if (clipParam) {
    // Curated - captions are inline.
    const clip = await getClip(clipParam);
    if (!clip) notFound();
    cues = clip.captions;
    title = clip.title;
    clipId = clip.id;
    youtubeId = clip.youtubeId;
    captionsStatus = "ready";
  } else if (ytParam && /^[A-Za-z0-9_-]{11}$/.test(ytParam)) {
    // User URL - read whatever the Inngest fetcher has produced so far.
    youtubeId = ytParam;
    clipId = `yt:${ytParam}`;
    title = "YouTube video";

    const attempt = await getVideoAttempt(userId, sessionId);
    if (!attempt) {
      // Session exists (we already checked) but no attempt row. Likely a
      // pre-Inngest-migration session from before this flow shipped, or
      // a race. Treat as pending; client polling will recover.
      captionsStatus = "pending";
    } else {
      captionsStatus = attempt.captionsStatus;
      if (captionsStatus === "ready") {
        cues = attempt.captionsSnapshot.cues;
      } else if (captionsStatus === "unsupported") {
        errorSubtype = (attempt.captionsErrorSubtype ?? "parse-failed") as CaptionsUnavailableSubtype;
      }
    }
  } else {
    notFound();
  }

  // Pre-load any items the user has already saved from this clip - used
  // to render saved-state on captions immediately, no client refetch.
  const initialSavedItems = await listSavedForClip(userId, clipId);

  // Optional ?t=<seconds> deep-link from the saved list - bounded to a
  // sane range so a malformed value can't seek to NaN.
  const startAtSec = (() => {
    if (!tParam) return null;
    const n = Number.parseInt(tParam, 10);
    if (!Number.isFinite(n) || n < 0 || n > 36_000) return null;
    return n;
  })();

  return (
    <VideoSessionClient
      sessionId={sessionId}
      clipId={clipId}
      youtubeId={youtubeId}
      title={title}
      cues={cues}
      captionsStatus={captionsStatus}
      errorSubtype={errorSubtype}
      initialSavedItems={initialSavedItems}
      startAtSec={startAtSec}
    />
  );
}
