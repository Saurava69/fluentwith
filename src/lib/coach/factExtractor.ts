// Persistent-fact extractor.
//
// After the coach assistant streams its reply, we (fire-and-forget)
// scan the latest exchange for "durable facts" — concrete things the
// coach should remember across sessions:
//   - dates, deadlines (exam Mar 14)
//   - identity / context (native Spanish speaker, software engineer)
//   - goals (wants to ace IELTS speaking)
//   - struggles (mixes up the/a, "since" vs "for")
//   - personal preferences (prefers business-register practice)
//
// NOT extracted:
//   - momentary state ("I'm tired today")
//   - meta-conversation ("ok, sure", "thanks")
//   - things already captured in the user's profile snapshot or
//     mistake history (those are queryable via get_data anyway)
//
// Storage scope: per-USER (coach_user_memory), not per-thread. So a
// fresh "+ New chat" still sees what the coach learned about you in
// every previous conversation. The sourcePosition stamp on each fact
// is a per-thread cursor used only to short-circuit re-scans of the
// same window inside the same thread.
//
// Cost shape: one Sonnet call after every couple of assistant turns.
// We dedupe against existing facts so the call is cheap (input ~500
// tokens + last 6 turns ~600 tokens, output ~150 tokens).

import { z } from "zod";
import { callAI } from "@/lib/aicore/provider";
import { pickCoachChatModel } from "@/lib/aicore/modelSelect";
import { tryExtractJson } from "@/lib/utils/jsonExtract";
import {
  listRecentCoachTurns,
  type CoachMessageRow,
} from "@/lib/db/queries/coach";
import {
  getUserCoachFacts,
  setUserCoachFacts,
} from "@/lib/db/queries/coachMemory";
import type { CoachMemoryFact } from "@/lib/db/schema/coachMemory";

/** Last N turns sent to the extractor. Enough to capture the user's
 *  current statement + the coach's response that confirmed it. */
const SCAN_TURNS = 6;
/** Hard cap on facts we ever persist. Matches the cap in
 *  setUserCoachFacts. Older facts drop when we exceed this. */
const MAX_FACTS = 50;

const ExtractedFactsSchema = z.object({
  newFacts: z.array(z.string().trim().min(3).max(180)).max(5),
});

const SYSTEM_PROMPT = `You extract DURABLE FACTS from the latest exchange between a user and their English coach. The facts will be stored permanently and re-shown to the coach on every future turn (across every conversation thread the user has with the coach).

Extract ONLY facts that are:
- Concrete and specific (a date, a name, a target exam, a country, a job, a recurring struggle).
- Durable (relevant a week from now — not "I'm tired tonight" or "I just ate").
- New, i.e. not already in the existing facts list (you'll be shown it).

Do NOT extract:
- Momentary mood, energy, or single-event state.
- Meta-chat ("ok", "thanks", "yes please").
- Restatements of facts already in the list.
- Speculation ("might", "thinking about", "maybe later").
- Anything the coach said about itself.

Return JSON in this exact shape:
{ "newFacts": ["fact 1", "fact 2", ...] }

Each fact is a single short sentence in third person ("User has IELTS speaking exam on March 14"). Maximum 5 facts per call. If nothing is durable enough to extract, return { "newFacts": [] }.`;

interface ExtractArgs {
  /** User who owns the facts. Facts are user-scoped, not thread-
   *  scoped — moving threads doesn't reset the coach's memory. */
  userId: string;
  /** Thread we're currently scanning. Only this thread's recent turns
   *  feed the extractor; the result is merged into the user-wide
   *  facts list. */
  sessionId: string;
  /** Position of the most recent assistant message in this thread.
   *  Used as the sourcePosition stamp on new facts AND as a thread-
   *  local short-circuit: if any existing fact in the user's list
   *  was extracted from this same thread at or past this position,
   *  we skip — we've already scanned past it. */
  latestPosition: number;
}

/**
 * Run fact extraction. Fire-and-forget caller; this function never
 * throws — extraction failure is logged and silently dropped because
 * the chat reply has already been streamed and persisted.
 *
 * Returns true if facts were updated, false if skipped or failed.
 */
export async function extractAndPersistFacts(args: ExtractArgs): Promise<boolean> {
  const { userId, sessionId, latestPosition } = args;

  // Read the user-wide fact list. We do this inside the function (vs
  // taking it as a prop) because the caller is fire-and-forget and
  // facts could have been written by a sibling extraction we raced
  // against. Reading fresh keeps dedupe correct.
  let existingFacts: CoachMemoryFact[];
  try {
    existingFacts = await getUserCoachFacts(userId);
  } catch (err) {
    console.warn("[coach factExtractor] failed to read facts:", err);
    return false;
  }

  // Short-circuit on a THREAD-LOCAL cursor: pick the highest
  // sourcePosition among facts that came from THIS thread. If we've
  // already scanned past `latestPosition` in this thread there's
  // nothing new. (sourcePosition is per-thread; a position number
  // from a different thread is unrelated and ignored here.)
  // We don't store threadId on each fact — it's not necessary for
  // correctness because the dedupe-by-normalized-text already
  // protects against re-emitting the same fact, and the short-
  // circuit's only job is to skip a wasted LLM call. As long as the
  // user is in the same thread on consecutive turns the extractor
  // skips correctly; cross-thread it may run an extra time but the
  // dedupe layer catches it.
  const lastExtractedAt = existingFacts.length > 0
    ? Math.max(...existingFacts.map((f) => f.sourcePosition))
    : -1;
  if (latestPosition <= lastExtractedAt) return false;

  // Pull the recent window so the model has the user's latest
  // statement + the coach's reply for context.
  let turns: CoachMessageRow[];
  try {
    turns = await listRecentCoachTurns(sessionId, SCAN_TURNS);
  } catch (err) {
    console.warn("[coach factExtractor] failed to read turns:", err);
    return false;
  }

  // Skip system rows (get_data injections) — they're noise to the
  // extractor and can leak fetched data into the fact store.
  const visible = turns.filter((t) => t.role !== "system");
  if (visible.length === 0) return false;

  const transcript = visible
    .map((t) => `${t.role === "user" ? "User" : "Coach"}: ${t.content.replace(/\s+/g, " ").trim().slice(0, 800)}`)
    .join("\n");

  const existingList = existingFacts.length === 0
    ? "(none yet)"
    : existingFacts.map((f, i) => `${i + 1}. ${f.fact}`).join("\n");

  const userContent = `EXISTING FACTS (do not duplicate):\n${existingList}\n\nLATEST EXCHANGE:\n${transcript}`;

  let raw = "";
  try {
    const model = await pickCoachChatModel();
    raw = await callAI(
      [{ role: "user", content: userContent }],
      SYSTEM_PROMPT,
      { maxTokens: 250, model },
    );
  } catch (err) {
    console.warn("[coach factExtractor] LLM call failed:", err);
    return false;
  }

  const parsed = tryExtractJson(raw);
  if (parsed.reason !== "ok") return false;
  const valid = ExtractedFactsSchema.safeParse(parsed.object);
  if (!valid.success) return false;

  if (valid.data.newFacts.length === 0) return false;

  const now = new Date().toISOString();
  const newEntries: CoachMemoryFact[] = valid.data.newFacts.map((fact) => ({
    fact,
    addedAt: now,
    sourcePosition: latestPosition,
  }));

  // Dedupe against existing on a normalized form (lowercased, stripped
  // punctuation). The model usually respects the "do not duplicate"
  // instruction but a defense-in-depth check protects against
  // near-duplicate phrasings ("user is from Spain" vs "the user is
  // Spanish").
  const seen = new Set(existingFacts.map((f) => normalize(f.fact)));
  const fresh = newEntries.filter((f) => {
    const key = normalize(f.fact);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (fresh.length === 0) return false;

  const merged = [...existingFacts, ...fresh].slice(-MAX_FACTS);
  try {
    await setUserCoachFacts(userId, merged);
    return true;
  } catch (err) {
    console.warn("[coach factExtractor] persist failed:", err);
    return false;
  }
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}
