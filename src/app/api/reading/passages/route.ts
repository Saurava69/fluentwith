// GET /api/reading/passages?level=&topic=
// Returns the curated passage library, optionally filtered.
//
// Performance notes:
//   - The passage library is HARDCODED in src/lib/reading/passages.ts —
//     same for every user, no DB hit. The route's hot path is a pure
//     in-memory array filter (microseconds).
//   - We deliberately DON'T call auth() here. The data is identical for
//     everyone and is also visible on public marketing pages, so auth
//     would add ~50-200 ms of session-lookup latency in prod for zero
//     security benefit.
//   - Response is set as edge-cacheable for 24 hours so Cloudflare (and
//     any other CDN in front) serves it from the closest POP after the
//     first hit. The library only changes when we redeploy with new
//     passages, so a long TTL is safe.

import { NextRequest } from "next/server";
import { z } from "zod";
import { pickPassages } from "@/lib/reading/passages";

export const runtime = "nodejs";

// Validate query params explicitly. The downstream filter only does
// equality, so a bad value previously couldn't escalate — but Zod here
// makes the contract clear and protects us if the filter logic ever
// gains side effects (e.g. lookup-by-key).
const LevelSchema = z.enum(["beginner", "intermediate", "advanced"]);
const TopicSchema = z.enum([
  "story", "news", "business", "casual", "motivational", "dialogue", "tech", "travel",
]);

export async function GET(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const rawLevel = url.searchParams.get("level");
  const rawTopic = url.searchParams.get("topic");

  // Drop unknown values silently (treat as "no filter") rather than 400 —
  // this endpoint just powers a list page and a benign typo in the URL
  // shouldn't break it.
  const level = rawLevel && LevelSchema.safeParse(rawLevel).success
    ? LevelSchema.parse(rawLevel)
    : undefined;
  const topic = rawTopic && TopicSchema.safeParse(rawTopic).success
    ? TopicSchema.parse(rawTopic)
    : undefined;

  const passages = pickPassages({ level, topic });

  return Response.json(
    { passages },
    {
      headers: {
        // Cache aggressively. The passages list changes only on redeploy.
        //   max-age=86400        — browsers cache for 24h
        //   s-maxage=86400       — Cloudflare/CDN caches for 24h
        //   stale-while-revalidate=604800 — for the next 7 days, serve
        //                          stale instantly while fetching a fresh
        //                          copy in the background
        "Cache-Control":
          "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
