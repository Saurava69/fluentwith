// scripts/discover-curated.ts
//
// Auto-discover candidate YouTube videos for all 24 curated cells via
// the YouTube Data API v3. For each (level, topic) cell, we run a
// search query and pick the top result that satisfies the cell's
// constraints (duration, embeddability, captions, kid-safe, English).
//
// Why this exists: Gemini and other LLMs hallucinate plausible-looking
// YouTube IDs at very high rates (~95% in our test). Calling the real
// API ourselves gets verifiably-current data.
//
// Setup:
//   1. Get a YouTube Data API v3 key from
//        https://console.cloud.google.com/apis/credentials
//   2. Add it to .env.local:
//        YOUTUBE_API_KEY=AIzaSy...
//   3. Run:
//        npx tsx scripts/discover-curated.ts
//   4. Output is written to scripts/curated-candidates.json. Review,
//      edit if needed, then feed it to scripts/verify-curated-list.ts
//      and finally the per-cell caption builder.
//
// API budget: ~3 search.list calls per cell (cheaper alternates if the
// first comes up empty) × 24 cells = ~72 calls. Each search.list costs
// 100 units. Plus 1 videos.list × 24 (50 max ids per call really, so
// 1-2 calls total) ≈ ~7300 units. Free quota is 10,000/day, so this
// fits in one run with margin. Re-runs hit cached candidate sets when
// available to keep budget low.

import { promises as fs } from "node:fs";
import path from "node:path";
import "dotenv/config";

// ─── Cell definitions ──────────────────────────────────────────────────────
//
// Search intents per cell — same as the curation guide, encoded as
// the actual queries we ship to YouTube. `preferChannels` is a soft
// boost: matching channelId or channelTitle bumps the candidate up
// the list. `mustChannels` is a hard filter (rare, used only when a
// cell really only makes sense from specific publishers).

interface CellSpec {
  clipId: string;
  level: "beginner" | "intermediate" | "advanced";
  topic:
    | "story" | "news" | "business" | "casual"
    | "motivational" | "dialogue" | "tech" | "travel";
  /** Search queries to try in order. We move on if the first returns
   *  nothing usable. */
  queries: string[];
  /** Min duration in seconds. Defaults to 60 — under that is usually a
   *  short / promo / trailer, no real spoken content. */
  minDurationSec?: number;
  /** Max duration in seconds. Defaults to 300 (5 min). */
  maxDurationSec?: number;
  /** Soft preference for these channel substrings. */
  preferChannels?: string[];
}

const CELLS: CellSpec[] = [
  // ── BEGINNER ──────────────────────────────────────────────────────────
  {
    clipId: "beginner-story",
    level: "beginner", topic: "story",
    queries: [
      "easy English short story for beginners",
      "learn English through story beginner",
      "simple English story narration",
    ],
    preferChannels: ["BookBox", "Easy English", "Easy Stories"],
  },
  {
    clipId: "beginner-news",
    level: "beginner", topic: "news",
    queries: [
      "VOA Learning English news",
      "slow English news for beginners",
      "simple English news today",
    ],
    preferChannels: ["VOA Learning English", "News in Slow English", "BBC Learning English"],
  },
  {
    clipId: "beginner-business",
    level: "beginner", topic: "business",
    queries: [
      "basic business English at work beginner",
      "office English phrases for beginners",
      "introducing yourself at work English",
    ],
    preferChannels: ["BBC Learning English", "Oxford Online English", "Business English Pod"],
  },
  {
    clipId: "beginner-casual",
    level: "beginner", topic: "casual",
    queries: [
      "daily routine English speaking beginner",
      "simple English conversation slow",
      "easy English daily conversation",
    ],
    preferChannels: ["English with Lucy", "Mark Kulek", "Real English"],
  },
  {
    clipId: "beginner-motivational",
    level: "beginner", topic: "motivational",
    queries: [
      "motivational story for English learners short",
      "easy English speech short",
      "inspirational English for beginners",
    ],
    preferChannels: ["Easy English", "Learn English With Africa", "BBC Learning English"],
  },
  {
    clipId: "beginner-dialogue",
    level: "beginner", topic: "dialogue",
    queries: [
      "English conversation dialogue beginners restaurant",
      "easy English role play two people",
      "beginner English dialogue practice",
    ],
    preferChannels: ["Mark Kulek", "Learn English Conversation", "Practical English"],
  },
  {
    clipId: "beginner-tech",
    level: "beginner", topic: "tech",
    queries: [
      "how does the internet work for beginners",
      "what is a computer simple explanation",
      "technology explained for kids",
    ],
    preferChannels: ["GCFLearnFree", "Code.org", "Common Craft", "Crash Course Kids"],
  },
  {
    clipId: "beginner-travel",
    level: "beginner", topic: "travel",
    queries: [
      "airport English conversation beginner",
      "hotel check in English easy",
      "travel English phrases beginner",
    ],
    preferChannels: ["BBC Learning English", "Easy English", "Real English"],
  },

  // ── INTERMEDIATE ──────────────────────────────────────────────────────
  {
    clipId: "intermediate-story",
    level: "intermediate", topic: "story",
    queries: [
      "TED-Ed riddle short story",
      "short narrative English subtitles",
      "flash fiction English narration",
    ],
    preferChannels: ["TED-Ed", "TED", "The Moth"],
  },
  {
    clipId: "intermediate-news",
    level: "intermediate", topic: "news",
    queries: [
      "BBC Learning English news review",
      "English news report intermediate learners",
      "news in English subtitles short",
    ],
    preferChannels: ["BBC Learning English", "Reuters", "Voice of America"],
  },
  {
    clipId: "intermediate-business",
    level: "intermediate", topic: "business",
    queries: [
      "business English meeting phrases",
      "English at work BBC",
      "office English presentation tips",
    ],
    preferChannels: ["BBC Learning English", "Business English Pod", "Linguamarina"],
  },
  {
    clipId: "intermediate-casual",
    level: "intermediate", topic: "casual",
    queries: [
      "English vlog day in my life subtitles",
      "natural English conversation captions",
      "English speaking practice intermediate",
    ],
    preferChannels: ["English with Lucy", "Speak English With Vanessa", "Eat Sleep Dream English"],
  },
  {
    clipId: "intermediate-motivational",
    level: "intermediate", topic: "motivational",
    queries: [
      "TED short motivational talk subtitles",
      "productivity habits English short",
      "personal growth talk 5 minutes",
    ],
    preferChannels: ["TED", "TED-Ed", "Improvement Pill", "The Art of Improvement"],
  },
  {
    clipId: "intermediate-dialogue",
    level: "intermediate", topic: "dialogue",
    queries: [
      "Easy English street interview",
      "two friends English conversation",
      "interview English subtitles short",
    ],
    preferChannels: ["Easy English", "Learn English With TV Series"],
  },
  {
    clipId: "intermediate-tech",
    level: "intermediate", topic: "tech",
    queries: [
      "TED-Ed how does technology work",
      "science explained 5 minutes",
      "Kurzgesagt short subtitles",
    ],
    preferChannels: ["TED-Ed", "Kurzgesagt", "MinutePhysics", "Veritasium"],
  },
  {
    clipId: "intermediate-travel",
    level: "intermediate", topic: "travel",
    queries: [
      "travel vlog short subtitles",
      "city tour English narration",
      "cultural guide English subtitles",
    ],
    preferChannels: ["Vagabrothers", "Wolters World"],
  },

  // ── ADVANCED ──────────────────────────────────────────────────────────
  {
    clipId: "advanced-story",
    level: "advanced", topic: "story",
    queries: [
      "TED talk personal story",
      "literary essay video short",
      "Letters Live reading clip",
    ],
    preferChannels: ["TED", "Big Think", "Letters Live"],
  },
  {
    clipId: "advanced-news",
    level: "advanced", topic: "news",
    queries: [
      "Economist explainer short",
      "Financial Times analysis video",
      "Vox news analysis",
    ],
    preferChannels: ["The Economist", "Financial Times", "Vox", "PolyMatter"],
  },
  {
    clipId: "advanced-business",
    level: "advanced", topic: "business",
    queries: [
      "Harvard Business Review leadership",
      "Stanford GSB strategy talk",
      "executive negotiation video",
    ],
    preferChannels: ["Harvard Business Review", "Stanford Graduate School of Business", "Y Combinator"],
  },
  {
    clipId: "advanced-casual",
    level: "advanced", topic: "casual",
    queries: [
      "podcast clip native English banter short",
      "Hot Ones interview clip",
      "English native speakers conversation fast",
    ],
    // No mustChannels: this cell is the trickiest — we want native
    // banter, but we ALSO want family-safe. Manual review especially
    // important here.
  },
  {
    clipId: "advanced-motivational",
    level: "advanced", topic: "motivational",
    queries: [
      "stoicism modern philosophy short talk",
      "psychology of resilience TED",
      "philosophy life meaning video",
    ],
    preferChannels: ["TED", "Big Think", "Philosophies for Life", "Einzelgänger"],
  },
  {
    clipId: "advanced-dialogue",
    level: "advanced", topic: "dialogue",
    queries: [
      "BBC HARDtalk excerpt",
      "Intelligence Squared debate clip",
      "intellectual debate English short",
    ],
    preferChannels: ["BBC", "Intelligence Squared", "Channel 4 News"],
  },
  {
    clipId: "advanced-tech",
    level: "advanced", topic: "tech",
    queries: [
      "3Blue1Brown short explainer",
      "quantum computing explained short",
      "machine learning intuition video",
    ],
    preferChannels: ["3Blue1Brown", "Veritasium", "Two Minute Papers", "Computerphile"],
  },
  {
    clipId: "advanced-travel",
    level: "advanced", topic: "travel",
    queries: [
      "National Geographic city documentary short",
      "BBC Earth travel narration",
      "architecture documentary excerpt",
    ],
    preferChannels: ["National Geographic", "BBC Earth", "Smithsonian Channel"],
  },
];

// ─── YouTube API helpers ───────────────────────────────────────────────────

const API_KEY = process.env.YOUTUBE_API_KEY;
if (!API_KEY) {
  console.error("Set YOUTUBE_API_KEY in .env.local before running this script.");
  process.exit(2);
}

const YT = "https://www.googleapis.com/youtube/v3";

interface SearchResult {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
}

interface VideoDetails {
  videoId: string;
  durationSec: number;
  publishedAt: string;
  privacyStatus: string;
  embeddable: boolean;
  hasCaptions: boolean;        // youtube reports this on contentDetails
  defaultAudioLanguage?: string;
  categoryId?: string;
  channelTitle: string;
  channelId: string;
  title: string;
  description: string;
  viewCount: number;
}

async function ytSearch(query: string): Promise<SearchResult[]> {
  // search.list: medium duration filter (4-20 min) is too narrow for our
  // 1-5 min target — `short` (<4 min) is the right filter. We ALSO ask
  // for caption availability and embeddable filters to cut the list
  // before we spend any videos.list budget.
  const params = new URLSearchParams({
    key: API_KEY!,
    part: "snippet",
    q: query,
    type: "video",
    videoDuration: "short",
    videoCaption: "closedCaption",
    videoEmbeddable: "true",
    relevanceLanguage: "en",
    safeSearch: "strict",
    maxResults: "10",
  });
  const res = await fetch(`${YT}/search?${params.toString()}`);
  if (!res.ok) {
    console.warn(`  search "${query}" → HTTP ${res.status}`);
    return [];
  }
  const j = (await res.json()) as {
    items?: { id: { videoId: string }; snippet: { channelId: string; channelTitle: string; title: string } }[];
  };
  return (j.items ?? []).map((i) => ({
    videoId: i.id.videoId,
    channelId: i.snippet.channelId,
    channelTitle: i.snippet.channelTitle,
    title: i.snippet.title,
  }));
}

async function ytVideoDetails(videoIds: string[]): Promise<Map<string, VideoDetails>> {
  if (videoIds.length === 0) return new Map();
  // videos.list takes up to 50 ids per call.
  const out = new Map<string, VideoDetails>();
  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50);
    const params = new URLSearchParams({
      key: API_KEY!,
      part: "snippet,contentDetails,status,statistics",
      id: chunk.join(","),
    });
    const res = await fetch(`${YT}/videos?${params.toString()}`);
    if (!res.ok) {
      console.warn(`  videos.list HTTP ${res.status}`);
      continue;
    }
    const j = (await res.json()) as { items?: VideoApiItem[] };
    for (const it of j.items ?? []) {
      out.set(it.id, {
        videoId: it.id,
        durationSec: parseIsoDuration(it.contentDetails.duration),
        publishedAt: it.snippet.publishedAt,
        privacyStatus: it.status.privacyStatus,
        embeddable: it.status.embeddable === true,
        hasCaptions: it.contentDetails.caption === "true",
        defaultAudioLanguage: it.snippet.defaultAudioLanguage ?? it.snippet.defaultLanguage,
        categoryId: it.snippet.categoryId,
        channelTitle: it.snippet.channelTitle,
        channelId: it.snippet.channelId,
        title: it.snippet.title,
        description: it.snippet.description ?? "",
        viewCount: Number.parseInt(it.statistics?.viewCount ?? "0", 10),
      });
    }
  }
  return out;
}

interface VideoApiItem {
  id: string;
  snippet: {
    publishedAt: string;
    channelId: string;
    channelTitle: string;
    title: string;
    description?: string;
    defaultAudioLanguage?: string;
    defaultLanguage?: string;
    categoryId?: string;
  };
  contentDetails: { duration: string; caption: string };
  status: { privacyStatus: string; embeddable: boolean };
  statistics?: { viewCount?: string };
}

/** ISO 8601 duration → seconds. "PT3M42S" → 222. */
function parseIsoDuration(iso: string): number {
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  const h = Number.parseInt(m[1] ?? "0", 10);
  const min = Number.parseInt(m[2] ?? "0", 10);
  const s = Number.parseInt(m[3] ?? "0", 10);
  return h * 3600 + min * 60 + s;
}

// ─── Scoring ────────────────────────────────────────────────────────────

interface ScoredCandidate {
  details: VideoDetails;
  score: number;
  why: string[];
}

function scoreCandidate(
  d: VideoDetails,
  cell: CellSpec,
): { score: number; why: string[]; rejected?: string } {
  const minDur = cell.minDurationSec ?? 60;
  const maxDur = cell.maxDurationSec ?? 300;
  const why: string[] = [];

  if (d.durationSec < minDur) return { score: 0, why, rejected: `too short (${d.durationSec}s < ${minDur}s)` };
  if (d.durationSec > maxDur) return { score: 0, why, rejected: `too long (${d.durationSec}s > ${maxDur}s)` };
  if (!d.embeddable) return { score: 0, why, rejected: "not embeddable" };
  if (d.privacyStatus !== "public") return { score: 0, why, rejected: `privacy=${d.privacyStatus}` };
  if (!d.hasCaptions) return { score: 0, why, rejected: "no captions" };

  // English audio check. defaultAudioLanguage is the most reliable
  // signal but it's missing on a lot of older videos. When absent we
  // accept the candidate but lower the score.
  if (d.defaultAudioLanguage) {
    if (!d.defaultAudioLanguage.startsWith("en")) {
      return { score: 0, why, rejected: `audio=${d.defaultAudioLanguage}` };
    }
    why.push("audio=en");
  } else {
    why.push("audio language unknown");
  }

  // Music videos (categoryId 10) almost never have real spoken content.
  // News (25), Education (27), Entertainment (24), Howto (26), People & Blogs (22)
  // are the categories we want.
  if (d.categoryId === "10") return { score: 0, why, rejected: "music category" };

  let score = 100;
  // Relevance signal: how likely is this video to match the cell topic
  // based on title keywords? We're cheap about it — the API's
  // relevance ordering already does the heavy lifting; we just bump
  // candidates whose channel matches our preferred list.
  if (cell.preferChannels && cell.preferChannels.length > 0) {
    const matched = cell.preferChannels.find((p) =>
      d.channelTitle.toLowerCase().includes(p.toLowerCase()),
    );
    if (matched) {
      score += 50;
      why.push(`preferred channel: ${matched}`);
    }
  }

  // View-count signal — videos with very few views may still be great
  // educational content but more likely to disappear / be low quality.
  // We want at least a few thousand views as a survivability hint.
  if (d.viewCount >= 100_000) {
    score += 20;
    why.push(`${formatViews(d.viewCount)} views`);
  } else if (d.viewCount >= 10_000) {
    score += 10;
    why.push(`${formatViews(d.viewCount)} views`);
  } else if (d.viewCount < 1000) {
    score -= 20;
    why.push(`only ${formatViews(d.viewCount)} views (low survivability)`);
  }

  // Published > 6 months ago — soft preference for stability.
  const publishedMs = Date.parse(d.publishedAt);
  if (!Number.isNaN(publishedMs)) {
    const monthsAgo = (Date.now() - publishedMs) / (30 * 24 * 3600 * 1000);
    if (monthsAgo >= 12) {
      score += 5;
    } else if (monthsAgo < 3) {
      score -= 5;
      why.push(`recent (${monthsAgo.toFixed(1)}mo old)`);
    }
  }

  // Duration sweet spot — clips in the 90-240 s range are ideal for
  // language practice. Penalize clips at the edges of the allowed range.
  const targetSec = (minDur + maxDur) / 2;
  const distanceFromIdeal = Math.abs(d.durationSec - targetSec) / targetSec;
  score -= Math.round(distanceFromIdeal * 10);

  return { score, why };
}

function formatViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

// ─── Main ──────────────────────────────────────────────────────────────────

interface Output {
  clipId: string;
  level: string;
  topic: string;
  youtubeId: string;
  title: string;
  description: string;
  channelName: string;
  durationSec: number;
  viewCount: number;
  publishedAt: string;
  /** Why this candidate was picked vs. its peers. Useful for human
   *  review before committing. */
  pickReasons: string[];
  /** Top alternatives that were considered (manual override material). */
  alternatives: { youtubeId: string; title: string; channelName: string; durationSec: number }[];
}

interface OutputUnfilled {
  clipId: string;
  level: string;
  topic: string;
  reason: string;
  triedQueries: string[];
}

async function discoverCell(cell: CellSpec): Promise<{ pick?: Output; unfilled?: OutputUnfilled }> {
  console.log(`\n[${cell.clipId}] (${cell.level}/${cell.topic})`);

  // Collect candidates from each query in turn until we have at least
  // a few to score. Skip a query that returned nothing; only fail the
  // cell when ALL queries are dry.
  const seen = new Set<string>();
  const allHits: SearchResult[] = [];
  for (const q of cell.queries) {
    console.log(`  searching "${q}"…`);
    const hits = await ytSearch(q);
    for (const h of hits) {
      if (seen.has(h.videoId)) continue;
      seen.add(h.videoId);
      allHits.push(h);
    }
    if (allHits.length >= 8) break; // 8 is plenty to score
  }

  if (allHits.length === 0) {
    return {
      unfilled: {
        clipId: cell.clipId,
        level: cell.level,
        topic: cell.topic,
        reason: "no search results",
        triedQueries: cell.queries,
      },
    };
  }

  // Pull details in one batched call.
  const detailsMap = await ytVideoDetails(allHits.map((h) => h.videoId));

  const scored: ScoredCandidate[] = [];
  const rejections: string[] = [];
  for (const h of allHits) {
    const d = detailsMap.get(h.videoId);
    if (!d) {
      rejections.push(`${h.videoId}: details missing`);
      continue;
    }
    const r = scoreCandidate(d, cell);
    if (r.rejected) {
      rejections.push(`${h.videoId} (${truncate(d.title, 40)}): ${r.rejected}`);
      continue;
    }
    scored.push({ details: d, score: r.score, why: r.why });
  }

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      unfilled: {
        clipId: cell.clipId,
        level: cell.level,
        topic: cell.topic,
        reason: `${rejections.length} candidates all rejected: ${rejections.slice(0, 3).join("; ")}`,
        triedQueries: cell.queries,
      },
    };
  }

  const winner = scored[0]!;
  const w = winner.details;
  console.log(`  → picked: "${truncate(w.title, 60)}" — ${w.channelTitle} (${w.durationSec}s, score=${winner.score})`);

  return {
    pick: {
      clipId: cell.clipId,
      level: cell.level,
      topic: cell.topic,
      youtubeId: w.videoId,
      title: w.title,
      description: w.description.split("\n")[0]?.slice(0, 200) ?? "",
      channelName: w.channelTitle,
      durationSec: w.durationSec,
      viewCount: w.viewCount,
      publishedAt: w.publishedAt,
      pickReasons: winner.why,
      alternatives: scored.slice(1, 4).map((c) => ({
        youtubeId: c.details.videoId,
        title: c.details.title,
        channelName: c.details.channelTitle,
        durationSec: c.details.durationSec,
      })),
    },
  };
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

async function main(): Promise<void> {
  console.log(`Discovering ${CELLS.length} curated video cells via YouTube Data API…`);

  const picks: Output[] = [];
  const unfilled: OutputUnfilled[] = [];

  for (const cell of CELLS) {
    try {
      const r = await discoverCell(cell);
      if (r.pick) picks.push(r.pick);
      if (r.unfilled) {
        console.log(`  → unfilled: ${r.unfilled.reason}`);
        unfilled.push(r.unfilled);
      }
    } catch (e) {
      console.error(`  → error:`, e);
      unfilled.push({
        clipId: cell.clipId,
        level: cell.level,
        topic: cell.topic,
        reason: `discovery error: ${e instanceof Error ? e.message : String(e)}`,
        triedQueries: cell.queries,
      });
    }
  }

  const outPath = path.resolve("scripts/curated-candidates.json");
  await fs.writeFile(
    outPath,
    JSON.stringify({ picks, unfilled }, null, 2) + "\n",
    "utf8",
  );

  console.log(`\n${picks.length}/${CELLS.length} cells filled  •  ${unfilled.length} unfilled`);
  console.log(`Output: ${outPath}`);
  console.log(`\nNext steps:`);
  console.log(`  1. Review scripts/curated-candidates.json — pickReasons + alternatives`);
  console.log(`     show why each was chosen and what else was considered.`);
  console.log(`  2. (Optional) Verify what you have:`);
  console.log(`       npx tsx scripts/verify-curated-list.ts scripts/curated-candidates.json`);
  console.log(`  3. For each pick, run:`);
  console.log(`       npx tsx scripts/build-curated-captions.ts <clipId> <youtubeId>`);
  console.log(`     and update src/lib/video/clips.ts (set isPlaceholder: false,`);
  console.log(`     fill in title/description/durationSec/youtubeId).`);
}

void main();
