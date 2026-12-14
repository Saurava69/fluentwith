// Raw .env reader that bypasses Next.js's dotenv-expand mangling.
//
// Next.js bundles dotenv-expand, which mangles values containing '$'
// even when wrapped in single quotes (XSUAA secrets and some API keys
// often contain literal '$'). To get reliable raw values we re-parse
// .env.local / .env ourselves and PREFER those over process.env when
// both exist.
//
// Extracted from src/lib/aicore/provider.ts (Dec 2026) so both the SAP
// and Google providers can share it without a circular import.

import * as fs from "node:fs";
import * as path from "node:path";

let rawCache: Record<string, string> | null = null;

function loadRawEnvFile(): Record<string, string> {
  if (rawCache) return rawCache;
  const out: Record<string, string> = {};
  // Try .env.local first (Next's primary file in dev), then .env.
  for (const name of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), name);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, "utf8");
    for (const line of text.split(/\r?\n/)) {
      // Skip comments and blanks. Match KEY=VALUE allowing optional quotes.
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2];
      if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        val = val.slice(1, -1);
      }
      // First file wins (matches Next's "later file does not override earlier"
      // prioritisation: .env.local > .env).
      if (out[m[1]] === undefined) out[m[1]] = val;
    }
  }
  rawCache = out;
  return out;
}

/** Read an env var preferring .env.local / .env over process.env to
 *  avoid dotenv-expand's $-mangling. Returns undefined when neither
 *  source has the key. Exported so STT/image/other clients can read
 *  secrets the same way. */
export function rawEnv(key: string): string | undefined {
  const fileVal = loadRawEnvFile()[key];
  if (fileVal !== undefined) return fileVal;
  return process.env[key];
}
