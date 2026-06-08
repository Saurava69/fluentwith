// scripts/seed-curated.ts
//
// Orchestrator that takes the candidate JSON produced by
// `discover-curated.ts`, runs the caption builder for each pick,
// and rewrites src/lib/video/clips.ts to mark every successfully-
// seeded cell as ready (isPlaceholder=false + real metadata).
//
// Why this script: doing the same thing 24 times by hand is tedious
// and error-prone. After running once, you'll have:
//   - 24 JSON files under src/lib/video/curated-captions/
//   - clips.ts updated so every cell points at the real youtubeId
//   - A summary log of which cells succeeded / failed (some YouTube
//     videos return empty transcripts despite the API claiming
//     captions exist; we can't predict that without trying).
//
// Usage:
//   npx tsx scripts/seed-curated.ts                        # all cells
//   npx tsx scripts/seed-curated.ts beginner-story         # one cell
//   npx tsx scripts/seed-curated.ts beginner-story news    # multiple
//
// On a partial run, only the requested clipIds are touched. Failures
// don't roll back successful cells (each clip is a discrete unit).
//
// Idempotent: running it twice is safe — the captions builder
// overwrites the JSON, the clips.ts update overwrites the entry.

import { promises as fs } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const CANDIDATES_PATH = path.resolve("scripts/curated-candidates.json");
const CLIPS_TS_PATH = path.resolve("src/lib/video/clips.ts");

interface Pick {
  clipId: string;
  level: string;
  topic: string;
  youtubeId: string;
  title: string;
  description: string;
  channelName: string;
  durationSec: number;
}

interface CandidatesFile {
  picks: Pick[];
  unfilled: { clipId: string; reason: string }[];
}

async function loadCandidates(): Promise<CandidatesFile> {
  const raw = await fs.readFile(CANDIDATES_PATH, "utf8");
  return JSON.parse(raw) as CandidatesFile;
}

/** Run scripts/build-curated-captions.ts as a child process and stream
 *  its output. Returns true on success. The script exits non-zero on
 *  any failure (404, no captions, parse error). */
function runBuilder(clipId: string, youtubeId: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(
      "npx",
      ["tsx", "scripts/build-curated-captions.ts", clipId, youtubeId],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stderr = "";
    proc.stdout.on("data", (chunk: Buffer) => process.stdout.write(`    │ ${chunk.toString()}`));
    proc.stderr.on("data", (chunk: Buffer) => {
      const s = chunk.toString();
      stderr += s;
      process.stderr.write(`    │ ${s}`);
    });
    proc.on("exit", (code) => {
      if (code === 0) resolve(true);
      else {
        if (stderr.trim()) console.error(`    builder exited ${code}: ${stderr.trim().split("\n")[0]}`);
        resolve(false);
      }
    });
  });
}

/** Decide a sensible 1-line description for the clip card. We prefer
 *  the YouTube description's first sentence, but fall back to a
 *  template ("<Channel> — <Topic> for <Level> learners") when the
 *  description is empty / generic. */
function pickDescription(p: Pick): string {
  const raw = (p.description ?? "").trim();
  if (raw) {
    const firstLine = raw.split(/\n+/)[0]!.trim();
    const clipped = firstLine.length > 140 ? firstLine.slice(0, 137).trimEnd() + "…" : firstLine;
    if (clipped.length >= 30) return clipped;
  }
  // Fallback. The picker shows this under the title so it's
  // user-facing; keep it short and informative.
  return `${p.channelName} — ${capitalize(p.topic)} content at ${capitalize(p.level)} level.`;
}

/** Build a tighter "title" from the YouTube title. YouTube titles are
 *  often padded with channel names, hashtags, episode markers — the
 *  picker UI looks cleaner with a trimmed version. */
function pickTitle(p: Pick): string {
  let t = (p.title ?? "").trim();
  // Strip common suffix patterns: " | Channel Name", " - Channel Name",
  // " (CC)", " 💬 Episode 1", " | TEDxYouth@...", emojis at boundaries.
  // Only strip if what remains is non-trivial; otherwise keep the
  // YouTube original.
  const stripped = t
    .replace(/\s*\(CC\)\s*$/, "")
    .replace(/\s*\|\s*[^|]*$/, "")  // strip trailing " | …"
    .replace(/\s*-\s*[A-Z][^-]{2,30}\.com\s*$/i, "")  // strip " - SomeChannel.com"
    .replace(/\s*[💬✈️🎯]\s*Episode\s*\d+\s*$/i, "")
    .trim();
  if (stripped.length >= 8) t = stripped;
  // Cap at 80 chars per the registry convention.
  return t.length > 80 ? t.slice(0, 77).trimEnd() + "…" : t;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Surgical update of clips.ts: for each pick, find the matching
 *  registry entry by clipId and rewrite its youtubeId, title,
 *  description, durationSec, and isPlaceholder fields.
 *
 *  We do this with a regex-based transform rather than parsing the
 *  TS file, because (a) the registry is hand-authored and we want
 *  diffs to stay reviewable, (b) the entries follow a strict shape
 *  so a regex is reliable, (c) any drift surfaces immediately when
 *  the regex misses (we error rather than silently skip). */
async function updateClipsTs(picks: Pick[]): Promise<{ updated: string[]; skipped: { clipId: string; reason: string }[] }> {
  let src = await fs.readFile(CLIPS_TS_PATH, "utf8");
  const updated: string[] = [];
  const skipped: { clipId: string; reason: string }[] = [];

  for (const p of picks) {
    const newTitle = pickTitle(p);
    const newDescription = pickDescription(p);
    const newYoutubeId = p.youtubeId;
    const newDurationSec = p.durationSec;

    // Match the entry block:
    //   {
    //     id: "<clipId>",
    //     ...
    //   },
    // Greedy-match across lines until the matching closing brace at
    // the same indentation level. The registry uses 2-space indent and
    // an outer 2-space leading indent on each entry start.
    //
    // We use a sentinel anchor — the entry must contain `id: "<clipId>"`
    // — then we replace four fields by name-keyed regex within that
    // entry.
    const idAnchor = new RegExp(`(\\n\\s*\\{[^}]*id:\\s*"${escapeRegex(p.clipId)}"[^}]*\\n\\s*\\})`, "m");
    const match = src.match(idAnchor);
    if (!match) {
      skipped.push({ clipId: p.clipId, reason: "couldn't locate entry in clips.ts" });
      continue;
    }
    const original = match[1]!;
    let next = original;

    // Replace per-field. Each field exists in every entry; if any
    // doesn't match we surface that as a skip rather than partial-update.
    const replacements: { key: string; pattern: RegExp; replacement: string }[] = [
      { key: "title", pattern: /title:\s*"[^"]*"/, replacement: `title: ${JSON.stringify(newTitle)}` },
      { key: "description", pattern: /description:\s*"[^"]*"/, replacement: `description: ${JSON.stringify(newDescription)}` },
      { key: "youtubeId", pattern: /youtubeId:\s*"[^"]*"/, replacement: `youtubeId: ${JSON.stringify(newYoutubeId)}` },
      { key: "durationSec", pattern: /durationSec:\s*\d+/, replacement: `durationSec: ${newDurationSec}` },
      { key: "isPlaceholder", pattern: /isPlaceholder:\s*(true|false)/, replacement: `isPlaceholder: false` },
    ];
    let allMatched = true;
    for (const r of replacements) {
      if (!r.pattern.test(next)) {
        skipped.push({ clipId: p.clipId, reason: `couldn't find ${r.key} field` });
        allMatched = false;
        break;
      }
      next = next.replace(r.pattern, r.replacement);
    }
    if (!allMatched) continue;

    src = src.replace(original, next);
    updated.push(p.clipId);
  }

  await fs.writeFile(CLIPS_TS_PATH, src, "utf8");
  return { updated, skipped };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const filterClipIds = new Set(args);

  const candidates = await loadCandidates();
  if (candidates.unfilled.length > 0) {
    console.log(`⚠  ${candidates.unfilled.length} unfilled cell(s) in candidates — they'll stay as placeholders.`);
    for (const u of candidates.unfilled) console.log(`     ${u.clipId}: ${u.reason}`);
  }

  const targetPicks = filterClipIds.size > 0
    ? candidates.picks.filter((p) => filterClipIds.has(p.clipId))
    : candidates.picks;

  if (targetPicks.length === 0) {
    console.error(`No picks match: ${args.join(", ")}`);
    console.error(`Available clipIds:\n  ${candidates.picks.map((p) => p.clipId).join("\n  ")}`);
    process.exit(2);
  }

  console.log(`Seeding ${targetPicks.length} cell(s)…\n`);

  const results: { clipId: string; ok: boolean; youtubeId: string }[] = [];
  for (const p of targetPicks) {
    console.log(`▸ ${p.clipId}  →  ${p.youtubeId}  (${p.channelName})`);
    const ok = await runBuilder(p.clipId, p.youtubeId);
    results.push({ clipId: p.clipId, ok, youtubeId: p.youtubeId });
    console.log("");
  }

  const succeeded = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  console.log("─".repeat(60));
  console.log(`Captions: ${succeeded.length} ok, ${failed.length} failed.`);
  if (failed.length > 0) {
    console.log("\nFailed cells (keeping as placeholders):");
    for (const r of failed) console.log(`  ${r.clipId}  ${r.youtubeId}`);
  }

  if (succeeded.length === 0) {
    console.log("\nNo successes — clips.ts unchanged.");
    return;
  }

  // Update clips.ts ONLY for picks that successfully built captions.
  // Marking a cell isPlaceholder=false without a captions JSON would
  // make the picker show a clip whose getClip() returns undefined.
  const succeededPicks = candidates.picks.filter((p) => succeeded.some((r) => r.clipId === p.clipId));
  console.log(`\nUpdating ${CLIPS_TS_PATH} for ${succeededPicks.length} cell(s)…`);
  const upd = await updateClipsTs(succeededPicks);
  console.log(`  updated: ${upd.updated.length}`);
  for (const c of upd.updated) console.log(`    ✓ ${c}`);
  if (upd.skipped.length > 0) {
    console.log(`  skipped: ${upd.skipped.length}`);
    for (const s of upd.skipped) console.log(`    ✗ ${s.clipId}: ${s.reason}`);
  }

  console.log(`\nDone. Run \`npm run typecheck\` and refresh /app/video.`);
}

void main();
