// Goals + rolling profile snapshot.
//
// Goals are user-stated ("pass my visa interview in 4 weeks"). They influence
// which modes get prioritized in suggestions.
//
// profile_snapshots is recomputed nightly (or after every Nth session). It's
// the cached "who is this learner" view that the chat agent reads on every
// /api/chat call so we don't recompute from scratch each turn.

import { date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { goalStatusEnum, modeEnum } from "./enums";
import { users } from "./users";

export const goals = pgTable("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),                // "Pass my visa interview"
  modeFocus: modeEnum("mode_focus"),             // "interview"
  targetDate: date("target_date"),
  status: goalStatusEnum("status").default("active").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface TopMistake {
  ruleKey: string;
  category: string;
  count: number;
  example: string;
}

export const profileSnapshots = pgTable("profile_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  computedAt: timestamp("computed_at").defaultNow().notNull(),
  /** A1..C2 (CEFR). Inferred from rolling avg scores + vocab range. */
  estimatedLevel: text("estimated_level"),
  topMistakes: jsonb("top_mistakes").$type<TopMistake[]>().notNull(),
  trends: jsonb("trends").$type<Record<string, "improving" | "stable" | "regressing">>().notNull(),
  /** 1-paragraph brief written by Sonnet, injected into chat system prompts. */
  brief: text("brief").notNull(),
});
