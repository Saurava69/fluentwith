import type { Config } from "drizzle-kit";

export default {
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // Local Postgres for now. Swap to a managed connection string for prod.
    url: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/english_practice",
  },
  // Verbose during dev; reduce in prod.
  verbose: true,
  strict: true,
} satisfies Config;
