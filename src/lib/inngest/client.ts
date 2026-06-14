// Inngest client + event-name registry.
//
// All jobs live under /lib/inngest/functions/*.ts and are registered with the
// Next.js route handler at /api/inngest/route.ts. Local dev: run
// `npx inngest-cli@latest dev` in a second terminal - it auto-discovers the
// app, replays events, and surfaces step-level inspection.
//
// Production deploy (Vercel): set INNGEST_EVENT_KEY + INNGEST_SIGNING_KEY in
// the dashboard, then add your app under https://app.inngest.com.

import { EventSchemas, Inngest } from "inngest";
import type { ModeId } from "@/lib/modes";

// ─── Typed event names ──────────────────────────────────────────────────────
// Adding a new event = add it here AND in the EventSchemas record below.

export type Events = {
  /** Fired by /api/sessions/[id]/end and /analyze to request analysis.
   *  Listened to by analyzeSession.ts which runs the heavy LLM call out
   *  of the HTTP request path (where it'd hit Vercel's 60s function cap).
   *  When analysis completes successfully, that function fires
   *  "session/analyzed" - see below. */
  "session/analyze-requested": {
    data: { sessionId: string; userId: string; mode: ModeId };
  };

  /** Fired by /api/sessions/[id]/end and /analyze after a successful analyze.
   *  Triggers mistake extraction → recurring detection → exercise generation. */
  "session/analyzed": {
    data: { sessionId: string; userId: string; mode: ModeId };
  };

  /** Fired by /api/sessions/[id]/end-reading to request reading analysis.
   *  Listened to by analyzeReading.ts. Same architectural pattern as
   *  session/analyze-requested - keeps multi-second LLM work out of the
   *  HTTP request path so a slow Groq response (or future heavier
   *  pronunciation models) doesn't blow Vercel's function cap. */
  "reading/analyze-requested": {
    data: { sessionId: string; userId: string; passageId: string; targetWpm: number; durationSec: number };
  };

  /** Fired by /api/sessions/[id]/end-reading after a successful reading
   *  analyze. Triggers reading-specific mistake extraction (pronunciation
   *  patterns), which then fans into the same recurring-pattern detector
   *  and exercise generator that conversational mode uses. */
  "reading/analyzed": {
    data: { sessionId: string; userId: string };
  };

  /** Fired by extractMistakes.ts when a recurring rulekey crosses threshold.
   *  Triggers exercise generation for that ruleKey. */
  "personalization/recurring_mistake_detected": {
    data: { userId: string; ruleKey: string; category: string; count: number };
  };

  /** Fired manually or after every Nth session (and by daily cron) to
   *  refresh the user's profile snapshot. */
  "profile/refresh": {
    data: { userId: string };
  };

  /** Fired by POST /api/sessions and POST /api/video/replay when a
   *  user-pasted YouTube URL session is created. fetchVideoCaptions
   *  picks it up, scrapes captions in the background, and updates
   *  video_attempts.captionsStatus. The session page polls until the
   *  status transitions out of 'pending'. */
  "video/captions-fetch-requested": {
    data: { sessionId: string; youtubeId: string };
  };

};

export const inngest = new Inngest({
  id: "english-practice",
  schemas: new EventSchemas().fromRecord<Events>(),
});
