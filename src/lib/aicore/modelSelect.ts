// Choose which Claude variant to use per task.
//
// Casual / quick-reply chat modes prefer Haiku (cheaper, faster) IF a Haiku
// deployment exists in the tenant. Modes that benefit from deeper reasoning
// (interview, debate) always use Sonnet. The analyze pipeline always uses
// Sonnet - schema fidelity + nuance both matter.
//
// All cheap background tasks (mistake classification, exercise generation,
// brief composition, memory-note summarization, attempt scoring) ALSO want
// Haiku when available. They use `pickCheapModel()` which returns the same
// memoized Haiku string, falling back to Sonnet (default) when not deployed.

import { pickFirstAvailableModel } from "./provider";
import type { ModeId } from "@/lib/modes";

// Haiku candidate names - the tenant's exact name varies; we substring-match.
const HAIKU_CANDIDATES = [
  "anthropic--claude-haiku-4-5",
  "anthropic--claude-haiku-4-5-20251001",
  "anthropic--claude-3-5-haiku",
  "anthropic--claude-haiku",
];

const SONNET_DEFAULT = "anthropic--claude-4.6-sonnet";

const HAIKU_MODES = new Set<ModeId>(["casual", "workplace", "travel", "networking", "storytelling"]);
const SONNET_MODES = new Set<ModeId>(["interview", "debate"]);

// Process-lifetime memo of the Haiku model name (or null if not deployed).
// The deployment snapshot inside provider.ts TTLs separately, but the chosen
// string is stable as long as Haiku is deployed.
let haikuChoice: { resolved: boolean; model: string | null } = { resolved: false, model: null };

async function getHaikuModel(): Promise<string | null> {
  if (haikuChoice.resolved) return haikuChoice.model;
  try {
    const found = await pickFirstAvailableModel(HAIKU_CANDIDATES);
    haikuChoice = { resolved: true, model: found };
    if (found) {
      console.log(`[modelSelect] Haiku available: ${found} - using for cheap tasks`);
    } else {
      console.log("[modelSelect] no Haiku deployment found - Sonnet everywhere");
    }
  } catch (e) {
    // Listing call failed (auth, network). Pretend Haiku isn't there and
    // rely on the Sonnet default. The first real model call will surface
    // any genuine failure.
    console.warn("[modelSelect] Haiku probe failed, falling back to Sonnet:", e);
    haikuChoice = { resolved: true, model: null };
  }
  return haikuChoice.model;
}

/**
 * Resolve the model to use for a chat turn given its mode. Sonnet for
 * reasoning-heavy modes (interview, debate), Haiku-when-available for casual
 * modes, Sonnet fallback if Haiku isn't deployed.
 */
export async function pickChatModel(mode: ModeId): Promise<string> {
  if (SONNET_MODES.has(mode)) return SONNET_DEFAULT;
  if (HAIKU_MODES.has(mode)) {
    const haiku = await getHaikuModel();
    if (haiku) return haiku;
  }
  return SONNET_DEFAULT;
}

/**
 * Resolve the model for a "cheap" background task - mistake classification,
 * exercise generation, brief composition, memory-note summarization, attempt
 * scoring. Returns the Haiku model name when deployed, or `undefined` to let
 * the provider fall back to SAP_MODEL (Sonnet by default).
 *
 * Returning `undefined` instead of the Sonnet string means callers can pass
 * `model: undefined` to streamAI/callAI without forcing a model name - the
 * provider's existing fallback logic kicks in. This is intentional: if you
 * change SAP_MODEL to a different Sonnet variant later, these tasks pick
 * that up automatically.
 */
export async function pickCheapModel(): Promise<string | undefined> {
  const haiku = await getHaikuModel();
  return haiku ?? undefined;
}

/**
 * Force-clear the Haiku memo. Used in tests or after a known deployment
 * change. Production never calls this.
 */
export function _resetModelSelectCacheForTests(): void {
  haikuChoice = { resolved: false, model: null };
  explainChoice = { resolved: false, model: null };
  coachModelChoice = { resolved: false, model: null };
}

// ─── Cheapest "explain" model ───────────────────────────────────────────────
//
// For tasks where we just need a one-line plain-English paraphrase capped
// at ~80 tokens (the browser-extension Explain server fallback), the
// cheapest production-proven model in the tenant wins. Quality difference
// vs Sonnet is invisible at this output length.
//
// Priority order (current SAP tenant deployments):
//   1. gpt-4o-mini   - $0.60 / 1M output, 4 deployments → most capacity
//   2. gpt-5-nano    - ~$0.40 / 1M output, brand new (Sept 2025)
//   3. gemini-2.0-flash - cheap, single deployment
//   4. gpt-3.5-turbo - older, ~$1.50 / 1M output
//   5. SAP_MODEL fallback (Sonnet) if none of the above are deployed
//
// We probe the names via the same `pickFirstAvailableModel` substring
// matcher used for Haiku, so minor naming variants (e.g. "gpt-4o-mini-2024")
// also resolve. Memoized for the process lifetime.

const EXPLAIN_CANDIDATES = [
  "gpt-4o-mini",
  "gpt-5-nano",
  "gemini-2.0-flash",
  "gpt-3.5-turbo",
];

let explainChoice: { resolved: boolean; model: string | null } = { resolved: false, model: null };

/**
 * Resolve the model for short, low-cost explanations. Returns a model name
 * if one of the candidates is deployed, or `undefined` to let the provider
 * fall back to SAP_MODEL.
 */
export async function pickCheapestExplainModel(): Promise<string | undefined> {
  if (explainChoice.resolved) return explainChoice.model ?? undefined;
  try {
    const found = await pickFirstAvailableModel(EXPLAIN_CANDIDATES);
    explainChoice = { resolved: true, model: found };
    if (found) {
      console.log(`[modelSelect] Cheap explain model: ${found}`);
    } else {
      console.log("[modelSelect] no cheap explain candidates deployed - using SAP_MODEL fallback");
    }
  } catch (e) {
    console.warn("[modelSelect] explain probe failed, falling back to SAP_MODEL:", e);
    explainChoice = { resolved: true, model: null };
  }
  return explainChoice.model ?? undefined;
}

// ─── Coach chat model ───────────────────────────────────────────────────────
//
// Empirically, gpt-4o-mini wasn't smart enough for the coach surface —
// it failed to maintain context across turns, generated stiff
// scripted-sounding replies, and produced thin quizzes. We've switched
// to Claude 4.6 Sonnet via SAP AI Core's bedrock endpoint, which is
// the right tier for a "personal coach that remembers everything"
// product story. The streaming experience is also notably smoother
// on the bedrock /invoke-with-response-stream path than on the OpenAI
// chat-completions wrapper.
//
// Cost shape: ~$3/M input + $15/M output. A typical 60-turn coach
// session at ~2.5K input + 200 output per turn = ~$0.10-0.20/session.
// That's 5-10x what gpt-4o-mini cost; for a flagship daily-use surface
// this is the right trade.
//
// Same Sonnet model used for:
//   - chat turns (this function)
//   - memory note summarization (src/lib/coach/memoryNote.ts)
//   - quiz / flashcard / progress generation (src/lib/coach/actions.ts)
//   - persistent fact extraction (src/lib/coach/factExtractor.ts)
// One model end-to-end keeps reasoning consistent across surfaces.
//
// If a future tenant deploys a cheaper-but-equally-good model and we
// want to flip back, change just this constant — every coach call
// path goes through pickCoachChatModel().

const COACH_MODEL_CANDIDATES = [
  "anthropic--claude-4.6-sonnet",
  // Fallback chain — only used if the primary isn't deployed in this
  // tenant. Order is: newer Sonnet → older Sonnet → Opus (overkill but
  // works) → SAP_MODEL via undefined return.
  "anthropic--claude-4.5-sonnet",
  "anthropic--claude-4-sonnet",
  "anthropic--claude-4.6-opus",
];

let coachModelChoice: { resolved: boolean; model: string | null } = { resolved: false, model: null };

export async function pickCoachChatModel(): Promise<string | undefined> {
  if (coachModelChoice.resolved) return coachModelChoice.model ?? undefined;
  try {
    const found = await pickFirstAvailableModel(COACH_MODEL_CANDIDATES);
    coachModelChoice = { resolved: true, model: found };
    if (found) {
      console.log(`[modelSelect] Coach model: ${found}`);
    } else {
      console.log("[modelSelect] no coach candidates deployed - falling back to SAP_MODEL");
    }
  } catch (e) {
    console.warn("[modelSelect] coach probe failed, falling back to SAP_MODEL:", e);
    coachModelChoice = { resolved: true, model: null };
  }
  return coachModelChoice.model ?? undefined;
}
