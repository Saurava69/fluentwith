// Mistakes - the personalization atom.
//
// One row per individual mistake the analyzer flagged. The crucial column is
// `ruleKey`: a stable taxonomy slug (see src/lib/personalization/ruleKeys.ts)
// that's identical across sessions for the same underlying issue. This is what
// makes "recurring" detectable with a SQL group-by.

import { index, integer, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { mistakeCategoryEnum, mistakeStatusEnum } from "./enums";
import { users } from "./users";
import { messages, practiceSessions } from "./sessions";

export const mistakes = pgTable(
  "mistakes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => practiceSessions.id, { onDelete: "cascade" }),
    /** Nullable - for cross-session aggregates we may insert without a turn. */
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    turnIndex: integer("turn_index"),

    category: mistakeCategoryEnum("category").notNull(),
    /** Stable taxonomy key. e.g. "preposition.depend_on", "tense.simple_past_irregular". */
    ruleKey: text("rule_key").notNull(),
    span: text("span").notNull(),                  // what the user said
    correction: text("correction").notNull(),      // what they should have said
    explanation: text("explanation").notNull(),    // one-line "why"
    /** 0..1 - analyzer's confidence this is a real mistake. */
    confidence: numeric("confidence", { precision: 3, scale: 2 }).notNull(),
    status: mistakeStatusEnum("status").default("active").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    // "How many times has this user made this exact mistake?"
    userRuleIdx: index("mistakes_user_rule_idx").on(t.userId, t.ruleKey),
    // "Trends in tense errors over the last 30 days"
    userCategoryIdx: index("mistakes_user_category_idx").on(t.userId, t.category, t.createdAt),
    // "What should we drill next?"
    userStatusIdx: index("mistakes_user_status_idx").on(t.userId, t.status, t.createdAt),
  }),
);
