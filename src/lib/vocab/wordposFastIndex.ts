// Lazy fast-index build for environments where the wordpos postinstall
// was skipped (CI, `enable-pre-post-scripts=false`, Docker layer
// caching, etc.). Spawns wordpos's own `tools/stat.js` in-process,
// which writes `fast-index.{noun,verb,adj,adv}.json` into
// node_modules/wordnet-db/dict/ for the wordpos constructor to pick
// up on retry.
//
// Idempotent: wordpos writes to disk, so a second constructor call
// after the build succeeds just reads the files. Runs at most once
// per Node process.
//
// Extracted from wordnet.ts (Dec 2026) so distractors.ts can share
// the same recovery logic without duplication.

let indexBuildPromise: Promise<void> | null = null;

export async function buildFastIndexOnce(): Promise<void> {
  if (!indexBuildPromise) {
    indexBuildPromise = (async () => {
      const { spawn } = await import("node:child_process");
      const path = await import("node:path");
      const script = path.join(process.cwd(), "node_modules", "wordpos", "tools", "stat.js");
      await new Promise<void>((resolve, reject) => {
        const cp = spawn(process.execPath, [
          script, "--no-stats", "index.adv", "index.adj", "index.verb", "index.noun",
        ], { stdio: "ignore" });
        cp.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`wordpos stat exited ${code}`)));
        cp.on("error", reject);
      });
    })().catch((err) => {
      // Clear so a later call can retry — otherwise one transient
      // spawn failure poisons the whole process until restart.
      indexBuildPromise = null;
      throw err;
    });
  }
  return indexBuildPromise;
}
