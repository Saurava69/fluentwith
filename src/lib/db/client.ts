// Postgres connection client.
//
// Uses node-postgres `Pool` for local dev. When deploying to Vercel/Neon, swap
// to `@neondatabase/serverless` - Drizzle's drizzle() call accepts both;
// only this file changes.
//
// Reads DATABASE_URL via the SAP-AI-Core-style raw env loader (same module)
// so dotenv-expand mangling on `$` characters in passwords doesn't bite us.

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Reuse the same raw-env trick used in lib/aicore/provider.ts so passwords
// containing `$` aren't truncated. We do a minimal local read here to avoid
// a circular import.
import * as fs from "node:fs";
import * as path from "node:path";

let cached: Record<string, string> | null = null;
function rawEnv(key: string): string | undefined {
  if (process.env[key] !== undefined && !process.env[key]?.includes("$")) {
    // process.env is fine when there's no $ to mishandle.
    return process.env[key];
  }
  if (!cached) {
    cached = {};
    for (const name of [".env.local", ".env"]) {
      const p = path.join(process.cwd(), name);
      if (!fs.existsSync(p)) continue;
      for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
        if (!m) continue;
        let v = m[2];
        if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) {
          v = v.slice(1, -1);
        }
        if (cached[m[1]] === undefined) cached[m[1]] = v;
      }
    }
  }
  return cached[key] ?? process.env[key];
}

const connectionString =
  rawEnv("DATABASE_URL") ||
  "postgres://postgres:postgres@localhost:5432/english_practice";

// In dev with HMR, prevent multiple Pools from accumulating across reloads.
declare global {
  var __pgPool: Pool | undefined;
}

const pool =
  globalThis.__pgPool ??
  new Pool({
    connectionString,
    // Local dev: small pool, fast.
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

if (process.env.NODE_ENV !== "production") globalThis.__pgPool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
