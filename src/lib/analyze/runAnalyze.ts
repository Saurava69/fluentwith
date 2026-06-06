// Reusable analyze pipeline.
//
// Shared by:
//   - POST /api/sessions/[id]/end       (auto-analyze on session close)
//   - POST /api/sessions/[id]/analyze   (manual retry from the report page)
//   - The Inngest job in Phase 3
//
// Steps: build prompt → call Sonnet → parse → Zod-validate → if any fails,
// one repair pass. Returns either a validated AnalysisReport or a typed
// failure object.

import { eq } from "drizzle-orm";
import { callAI } from "@/lib/aicore/provider";
import {
  AnalysisReportSchema,
  type AnalysisReport,
  type AnalyzeRequest,
} from "@/lib/schemas/analysis";
import { ANALYSIS_SYSTEM_PROMPT } from "@/lib/prompts/analyze";
import { listMessages } from "@/lib/db/queries/messages";
import { persistReport } from "@/lib/db/queries/reports";
import { db } from "@/lib/db/client";
import { practiceSessions } from "@/lib/db/schema";
import { formatUserContextBlock, getUserContext } from "@/lib/personalization/userContext";

// ─── Tunables ───────────────────────────────────────────────────────────────
export const MAX_OUTPUT_TOKENS = 14_000;
const TURN_CHAR_CAP = 1200;
const MIN_TURNS = 2;
const MIN_SPEAKING_MS = 30_000;

// ─── JSON extraction (brace-balancer) ──────────────────────────────────────
function extractFirstJsonObject(s: string): string | null {
  const start = s.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === "\\") {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

function safeParse(s: string): unknown | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

interface ParseAttempt {
  object: unknown | null;
  reason: "ok" | "no-object" | "truncated" | "parse-error";
  preview: string;
}

function tryExtractJson(raw: string): ParseAttempt {
  const preview = raw.slice(0, 800);
  if (!raw.trim()) return { object: null, reason: "no-object", preview };

  const direct = safeParse(raw.trim());
  if (direct !== null) return { object: direct, reason: "ok", preview };

  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/m.exec(raw.trim());
  if (fence) {
    const fenced = safeParse(fence[1].trim());
    if (fenced !== null) return { object: fenced, reason: "ok", preview };
  }

  const obj = extractFirstJsonObject(raw);
  if (!obj) {
    if (raw.includes("{")) return { object: null, reason: "truncated", preview };
    return { object: null, reason: "no-object", preview };
  }
  const parsed = safeParse(obj);
  if (parsed !== null) return { object: parsed, reason: "ok", preview };

  return { object: null, reason: "parse-error", preview };
}

// ─── Repair prompt ─────────────────────────────────────────────────────────
function buildRepairPrompt(prevRaw: string, zodIssue?: string): string {
  const head = zodIssue
    ? `Your previous reply did not match the schema. Specifically: ${zodIssue}. Fix it.`
    : `Your previous reply could not be parsed as JSON.`;
  return [
    head,
    "",
    "Respond with EXACTLY ONE JSON object that matches the schema in the system prompt.",
    "No prose. No markdown fences. No commentary before or after.",
    "",
    "Your previous reply (truncated to first 1500 chars) was:",
    "----",
    prevRaw.slice(0, 1500),
    "----",
  ].join("\n");
}

function summarizeZodIssue(flat: { formErrors: string[]; fieldErrors: Record<string, string[] | undefined> }): string {
  const parts: string[] = [];
  if (flat.formErrors.length) parts.push(flat.formErrors.join("; "));
  for (const [k, v] of Object.entries(flat.fieldErrors)) {
    if (v && v.length) parts.push(`${k}: ${v.join(", ")}`);
  }
  return parts.join(" | ").slice(0, 400);
}

// ─── Public surface ────────────────────────────────────────────────────────

type AnalyzeOutcome =
  | { ok: true; report: AnalysisReport }
  | { ok: false; reason: "skipped"; message: string }
  | { ok: false; reason: "ai-unavailable"; detail: string }
  | { ok: false; reason: "non-json" | "schema-mismatch" | "truncated"; detail: string };

/**
 * Run the analyze pipeline against an explicit payload. Used by `runAnalyzeFor`
 * (the DB-driven entry point); not exported as a public API surface itself.
 *
 * `userContextBlock` is a pre-formatted snippet from formatUserContextBlock()
 * - appended to the analysis system prompt so Claude calibrates scoring to
 * the learner's level, goal, native language, and recurring patterns.
 */
async function analyzePayload(
  payload: AnalyzeRequest,
  userContextBlock = "",
): Promise<AnalyzeOutcome> {
  const userTurns = payload.transcript.filter((t) => t.role === "user");
  if (userTurns.length < MIN_TURNS || payload.telemetry.userSpeakingMs < MIN_SPEAKING_MS) {
    return {
      ok: false,
      reason: "skipped",
      message:
        "This session was too short for a meaningful report. Try a conversation of at least 30 seconds with 2+ user turns.",
    };
  }

  // Trim per-turn so a single monologue can't blow the prompt budget.
  const trimmed: AnalyzeRequest = {
    ...payload,
    transcript: payload.transcript.map((t) =>
      t.content.length > TURN_CHAR_CAP
        ? { ...t, content: t.content.slice(0, TURN_CHAR_CAP) + " …[truncated]" }
        : t,
    ),
  };
  const userContent =
    `Here is the session payload:\n\n` +
    "```json\n" +
    JSON.stringify(trimmed, null, 2) +
    "\n```\n\n" +
    `Now produce the JSON report. Reply with the JSON object only - no prose, no fences.`;

  // Compose the system prompt: schema/rules first, then learner context.
  const systemPrompt = userContextBlock
    ? `${ANALYSIS_SYSTEM_PROMPT}\n${userContextBlock}`
    : ANALYSIS_SYSTEM_PROMPT;

  let raw: string;
  try {
    raw = await callAI(
      [{ role: "user", content: userContent }],
      systemPrompt,
      { maxTokens: MAX_OUTPUT_TOKENS },
    );
  } catch (e) {
    return { ok: false, reason: "ai-unavailable", detail: e instanceof Error ? e.message : String(e) };
  }

  let attempt = tryExtractJson(raw);
  let lastZodIssue: string | undefined;
  if (attempt.object !== null) {
    const validated = AnalysisReportSchema.safeParse(attempt.object);
    if (validated.success) return { ok: true, report: validated.data };
    lastZodIssue = summarizeZodIssue(validated.error.flatten());
    console.warn("[analyze] first reply failed schema:", lastZodIssue);
  } else {
    console.warn(`[analyze] first reply ${attempt.reason}. Preview:`, attempt.preview);
  }

  // Repair pass - same augmented system prompt.
  let repaired: string;
  try {
    repaired = await callAI(
      [
        { role: "user", content: userContent },
        { role: "assistant", content: raw },
        { role: "user", content: buildRepairPrompt(raw, lastZodIssue) },
      ],
      systemPrompt,
      { maxTokens: MAX_OUTPUT_TOKENS },
    );
  } catch (e) {
    return { ok: false, reason: "ai-unavailable", detail: e instanceof Error ? e.message : String(e) };
  }

  attempt = tryExtractJson(repaired);
  if (attempt.object === null) {
    console.error(`[analyze] repair ${attempt.reason}. Preview:`, attempt.preview);
    return {
      ok: false,
      reason: attempt.reason === "truncated" ? "truncated" : "non-json",
      detail: `Both attempts produced ${attempt.reason}.`,
    };
  }

  const finalValidated = AnalysisReportSchema.safeParse(attempt.object);
  if (!finalValidated.success) {
    return {
      ok: false,
      reason: "schema-mismatch",
      detail: summarizeZodIssue(finalValidated.error.flatten()),
    };
  }

  return { ok: true, report: finalValidated.data };
}

/**
 * Convenience wrapper used by /api/sessions/:id/end, /api/sessions/:id/analyze,
 * and (Phase 3) the Inngest job: pulls transcript + telemetry from the DB,
 * runs analyze, persists the report.
 *
 * Returns:
 *   { status: "ready" }    - report persisted
 *   { status: "skipped" }  - session was too short; not a failure, set
 *                            analysisStatus="skipped" upstream
 *
 * Throws ONLY for genuine failures (network, schema mismatch, etc.) so the
 * caller can mark analysisStatus="failed" only when something actually broke.
 *
 * Takes `userId` so the message read goes through the userId-scoped query
 * helper - defense-in-depth so even if a future caller forgets the upstream
 * ownership check, no foreign session data leaks.
 */
export async function runAnalyzeFor(
  userId: string,
  sessionId: string,
): Promise<{ status: "ready" | "skipped" }> {
  const [allMessages, session] = await Promise.all([
    listMessages(userId, sessionId),
    getSessionById(sessionId),
  ]);
  if (!session) throw new Error(`session not found: ${sessionId}`);
  if (!session.telemetry) throw new Error(`session ${sessionId} has no telemetry`);

  // Load learner context so analyze calibrates to who it's scoring.
  const ctx = await getUserContext(session.userId);
  const userContextBlock = formatUserContextBlock(ctx);

  const payload: AnalyzeRequest = {
    mode: session.mode,
    difficulty: session.difficulty,
    transcript: allMessages.map((m) => ({
      role: m.role,
      content: m.content,
      startedAt: m.startedAt.getTime(),
      endedAt: m.endedAt.getTime(),
    })),
    telemetry: session.telemetry as AnalyzeRequest["telemetry"],
  };

  const outcome = await analyzePayload(payload, userContextBlock);
  if (outcome.ok) {
    await persistReport(sessionId, outcome.report);
    return { status: "ready" };
  }
  if (outcome.reason === "skipped") {
    return { status: "skipped" };
  }
  throw new Error(`analyze ${outcome.reason}: ${"detail" in outcome ? outcome.detail : "unknown"}`);
}

// ─── userId-agnostic session lookup ───────────────────────────────────────
// The query helpers in src/lib/db/queries/sessions.ts always require userId
// for safety. Inside this module we already verified ownership upstream, so
// we use a small trusted lookup.
async function getSessionById(sessionId: string) {
  const rows = await db
    .select()
    .from(practiceSessions)
    .where(eq(practiceSessions.id, sessionId))
    .limit(1);
  return rows[0] ?? null;
}
