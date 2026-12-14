// Choose which model to use per task.
//
// This file is SAP-provider-aware: its candidate lists are Anthropic/
// OpenAI model aliases that exist as SAP AI Core deployments. When the
// active provider is Google (AI_PROVIDER=google), every function here
// returns `undefined` so the Google provider falls back to its own
// GOOGLE_MODEL_SIMPLE / GOOGLE_MODEL_TOOLS envs. That keeps modelSelect
// a no-op for providers that handle their own model routing — which
// is most of them.
//
// Historical rationale (SAP path): casual / quick-reply chat modes
// prefer Haiku (cheaper, faster) IF a Haiku deployment exists in the
// tenant. Reasoning-heavy modes (interview, debate) always use Sonnet.
// All cheap background tasks use `pickCheapModel()` which returns the
// same memoized Haiku string, falling back to the provider default
// when not deployed.

import { pickFirstAvailableModel } from "./provider";
import { getProvider } from "./providers/factory";
import type { ModeId } from "@/lib/modes";

/** True when this process is backed by a provider where SAP's model
 *  naming makes sense. SAP uses `anthropic--claude-*` / `gpt-*` aliases
 *  that match deployments; other providers have their own naming. */
function isSapActive(): boolean {
  return getProvider().name === "sap";
}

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
 *
 * On non-SAP providers this returns an empty string so the caller (which
 * typically passes the result as opts.model) ends up passing nothing,
 * letting the provider's resolveModel pick GOOGLE_MODEL_TOOLS. We return
 * "" rather than undefined to preserve the sync Promise<string> signature
 * the chat route expects. Streaming code treats both equivalently.
 */
export async function pickChatModel(mode: ModeId): Promise<string> {
  if (!isSapActive()) return "";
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
 * the provider fall back to its default.
 *
 * Non-SAP providers return undefined so the Google provider's
 * GOOGLE_MODEL_SIMPLE kicks in for all cheap background tasks.
 */
export async function pickCheapModel(): Promise<string | undefined> {
  if (!isSapActive()) return undefined;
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
 * fall back to its default. Non-SAP providers short-circuit to undefined.
 */
export async function pickCheapestExplainModel(): Promise<string | undefined> {
  if (!isSapActive()) return undefined;
  if (explainChoice.resolved) return explainChoice.model ?? undefined;
  try {
    const found = await pickFirstAvailableModel(EXPLAIN_CANDIDATES);
    explainChoice = { resolved: true, model: found };
    if (found) {
      console.log(`[modelSelect] Cheap explain model: ${found}`);
    } else {
      console.log("[modelSelect] no cheap explain candidates deployed - using provider fallback");
    }
  } catch (e) {
    console.warn("[modelSelect] explain probe failed, falling back to provider default:", e);
    explainChoice = { resolved: true, model: null };
  }
  return explainChoice.model ?? undefined;
}

// ─── Coach chat model ───────────────────────────────────────────────────────

const COACH_MODEL_CANDIDATES = [
  "anthropic--claude-4.6-sonnet",
  "anthropic--claude-4.5-sonnet",
  "anthropic--claude-4-sonnet",
  "anthropic--claude-4.6-opus",
];

let coachModelChoice: { resolved: boolean; model: string | null } = { resolved: false, model: null };

export async function pickCoachChatModel(): Promise<string | undefined> {
  if (!isSapActive()) return undefined;
  if (coachModelChoice.resolved) return coachModelChoice.model ?? undefined;
  try {
    const found = await pickFirstAvailableModel(COACH_MODEL_CANDIDATES);
    coachModelChoice = { resolved: true, model: found };
    if (found) {
      console.log(`[modelSelect] Coach model: ${found}`);
    } else {
      console.log("[modelSelect] no coach candidates deployed - falling back to provider default");
    }
  } catch (e) {
    console.warn("[modelSelect] coach probe failed, falling back to provider default:", e);
    coachModelChoice = { resolved: true, model: null };
  }
  return coachModelChoice.model ?? undefined;
}
