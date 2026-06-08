// scripts/verify-curated-list.ts
//
// Sanity-check a list of (clipId, youtubeId) pairs BEFORE running the
// caption builder against them. Hits YouTube's public oembed endpoint
// (no API key required) for each id and reports:
//   - HTTP 200 → public, embeddable, real video. Returns actual title +
//                channel.
//   - HTTP 401 → exists but private / age-restricted / not embeddable.
//   - HTTP 404 → fake / deleted / wrong id.
//
// Use this whenever a tool (Gemini, ChatGPT, a script) hands you a list
// of YouTube IDs. LLMs frequently hallucinate plausible-looking 11-char
// IDs and even fabricate "I called the API" verification fields. Don't
// trust without verifying.
//
// Usage:
//   1. Paste your candidate list as JSON into a file (same shape as
//      what build-curated-captions.ts expects per row — clipId,
//      youtubeId, title, etc).
//   2. Run:
//        npx tsx scripts/verify-curated-list.ts <path-to-list.json>
//   3. Read the output. Anything not marked LIVE is junk; anything
//      marked TITLE MISMATCH is a real video but probably the wrong
//      content for that cell.
//
// We deliberately don't auto-fail or filter — surface everything so
// the human picks. The cost of a false-pass (committing the wrong
// content) is worse than the cost of a manual review.

import { promises as fs } from "node:fs";
import path from "node:path";

interface Candidate {
  clipId: string;
  youtubeId: string;
  title?: string;
  channelName?: string;
  durationSec?: number;
}

interface OembedResponse {
  title: string;
  author_name: string;
  thumbnail_url: string;
}

async function checkOembed(youtubeId: string): Promise<
  | { status: "live"; title: string; author: string }
  | { status: "private"; httpStatus: number }
  | { status: "missing"; httpStatus: number }
  | { status: "error"; message: string }
> {
  const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}&format=json`;
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (res.status === 200) {
      const j = (await res.json()) as OembedResponse;
      return { status: "live", title: j.title, author: j.author_name };
    }
    if (res.status === 401) {
      return { status: "private", httpStatus: res.status };
    }
    if (res.status === 404) {
      return { status: "missing", httpStatus: res.status };
    }
    return { status: "error", message: `HTTP ${res.status}` };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Loose title-similarity check. Splits both titles into normalized
 *  words and counts overlap. >= 1 meaningful overlapping word ≈ same
 *  topic; 0 ≈ different content. NOT a strong guarantee, just a
 *  cheap "this looks suspicious" hint. */
function titleSeemsRelated(claimed: string, actual: string): boolean {
  const stop = new Set([
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with",
    "is", "are", "was", "were", "be", "by", "as", "at", "from", "this",
    "that", "it", "you", "your", "how", "why", "what", "when",
  ]);
  function tokens(s: string): Set<string> {
    return new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stop.has(w)),
    );
  }
  const a = tokens(claimed);
  const b = tokens(actual);
  for (const w of a) if (b.has(w)) return true;
  return false;
}

async function main(): Promise<void> {
  const [, , listPath] = process.argv;
  if (!listPath) {
    console.error("Usage: npx tsx scripts/verify-curated-list.ts <list.json>");
    process.exit(2);
  }
  const raw = await fs.readFile(path.resolve(listPath), "utf8");
  const candidates = JSON.parse(raw) as Candidate[];
  if (!Array.isArray(candidates)) {
    console.error("Input must be a JSON array of candidates.");
    process.exit(2);
  }

  console.log(`Verifying ${candidates.length} candidates against YouTube oembed…\n`);

  const results: { c: Candidate; verdict: string; detail: string }[] = [];
  for (const c of candidates) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(c.youtubeId)) {
      results.push({ c, verdict: "INVALID_ID", detail: `not 11 valid chars: "${c.youtubeId}"` });
      continue;
    }
    const r = await checkOembed(c.youtubeId);
    if (r.status === "live") {
      const titleOk = c.title ? titleSeemsRelated(c.title, r.title) : true;
      const verdict = titleOk ? "LIVE" : "LIVE_TITLE_MISMATCH";
      results.push({
        c,
        verdict,
        detail: `actual: "${r.title}" — ${r.author}${c.title ? ` (claimed: "${c.title}")` : ""}`,
      });
    } else if (r.status === "private") {
      results.push({ c, verdict: "PRIVATE_OR_GATED", detail: `HTTP ${r.httpStatus}` });
    } else if (r.status === "missing") {
      results.push({ c, verdict: "DEAD_OR_FAKE", detail: `HTTP ${r.httpStatus}` });
    } else {
      results.push({ c, verdict: "NETWORK_ERROR", detail: r.message });
    }
  }

  for (const { c, verdict, detail } of results) {
    const symbol = verdict === "LIVE" ? "✓" : verdict === "LIVE_TITLE_MISMATCH" ? "?" : "✗";
    console.log(`${symbol} ${c.clipId.padEnd(28)} ${c.youtubeId.padEnd(13)} [${verdict}]  ${detail}`);
  }

  const live = results.filter((r) => r.verdict === "LIVE").length;
  const mismatch = results.filter((r) => r.verdict === "LIVE_TITLE_MISMATCH").length;
  const bad = results.length - live - mismatch;
  console.log(`\nSummary: ${live} LIVE  •  ${mismatch} LIVE but title looks wrong  •  ${bad} dead/private/invalid`);
  if (live + mismatch < results.length) {
    console.log(
      `\n→ Re-curate the ${bad} broken cells before running the caption builder.`,
    );
  }
  if (mismatch > 0) {
    console.log(
      `→ Manually verify the ${mismatch} title-mismatch cells — they're real videos but may be the wrong content for that level/topic.`,
    );
  }
}

void main();
