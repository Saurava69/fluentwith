// GET /api/video/clips?level=&topic=
// Returns the curated video library, optionally filtered.
//
// Mirrors /api/reading/passages exactly:
//   - Hardcoded data, no DB hit.
//   - No auth() - same data for everyone, public-facing on the picker.
//   - Edge-cached 24h via Cache-Control. Library only changes on
//     redeploy, so a long TTL is safe.

import { NextRequest } from "next/server";
import { z } from "zod";
import { pickClips } from "@/lib/video/clips";

export const runtime = "nodejs";

const LevelSchema = z.enum(["beginner", "intermediate", "advanced"]);
const TopicSchema = z.enum([
  "story", "news", "business", "casual", "motivational", "dialogue", "tech", "travel",
]);

export async function GET(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const rawLevel = url.searchParams.get("level");
  const rawTopic = url.searchParams.get("topic");

  // Drop unknown values silently rather than 400 - same forgiving
  // behavior as the passages endpoint.
  const level = rawLevel && LevelSchema.safeParse(rawLevel).success
    ? LevelSchema.parse(rawLevel)
    : undefined;
  const topic = rawTopic && TopicSchema.safeParse(rawTopic).success
    ? TopicSchema.parse(rawTopic)
    : undefined;

  const clips = pickClips({ level, topic });

  return Response.json(
    { clips },
    {
      headers: {
        "Cache-Control":
          "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
