// /api/inngest - webhook endpoint Inngest hits to invoke our registered
// functions. The dev server discovers this URL automatically.
//
// All functions are registered here so the auto-discovery picks them up.
//
// SECURITY NOTE: this route is intentionally NOT auth-gated. It's protected
// instead by Inngest's request-signing - every incoming request carries a
// signature that the SDK validates against INNGEST_SIGNING_KEY before
// dispatching to any of our functions. If that key is missing in production,
// the endpoint becomes a public way to trigger arbitrary backend functions
// (extractMistakes, refreshProfile, purgeDeletedUsers, …) which is
// catastrophic. Hard-fail on first request rather than silently allowing it.

import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { analyzeSession } from "@/lib/inngest/functions/analyzeSession";
import { analyzeReading } from "@/lib/inngest/functions/analyzeReading";
import { extractMistakes } from "@/lib/inngest/functions/extractMistakes";
import { detectRecurring } from "@/lib/inngest/functions/detectRecurring";
import { generateExercises } from "@/lib/inngest/functions/generateExercises";
import { refreshProfile, refreshProfileNightly } from "@/lib/inngest/functions/refreshProfile";
import { purgeDeletedUsers } from "@/lib/inngest/functions/purgeDeletedUsers";
import { weeklySummary } from "@/lib/inngest/functions/weeklySummary";
import { extractReadingMistakesFn } from "@/lib/inngest/functions/extractReadingMistakes";
import { fetchVideoCaptions, fetchVideoCaptionsFailed } from "@/lib/inngest/functions/fetchVideoCaptions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = serve({
  client: inngest,
  functions: [
    analyzeSession,
    analyzeReading,
    extractMistakes,
    detectRecurring,
    generateExercises,
    refreshProfile,
    refreshProfileNightly,
    purgeDeletedUsers,
    weeklySummary,
    extractReadingMistakesFn,
    fetchVideoCaptions,
    fetchVideoCaptionsFailed,
  ],
});

/**
 * Wrap each verb so the env check runs PER REQUEST in production. Doing this
 * at module load breaks `next build`'s page-data collection step (which boots
 * with NODE_ENV=production but no env file). Per-request is correct anyway:
 * the check protects requests, not the build.
 */
function guard<H extends (...args: never[]) => unknown>(h: H): H {
  return ((...args: Parameters<H>) => {
    if (process.env.NODE_ENV === "production" && !process.env.INNGEST_SIGNING_KEY) {
      console.error(
        "[/api/inngest] INNGEST_SIGNING_KEY missing in production - refusing request",
      );
      return new Response(
        JSON.stringify({ error: "inngest webhook not configured" }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }
    return h(...args);
  }) as H;
}

export const GET = guard(handlers.GET);
export const POST = guard(handlers.POST);
export const PUT = guard(handlers.PUT);
