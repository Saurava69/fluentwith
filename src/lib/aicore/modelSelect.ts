// Choose which Claude variant to use per task.
//
// Casual / quick-reply chat modes prefer Haiku (cheaper, faster) IF a Haiku
// deployment exists in the tenant. Modes that benefit from deeper reasoning
// (interview, debate) always use Sonnet. The analyze pipeline always uses
// Sonnet — schema fidelity + nuance both matter.
//
// All cheap background tasks (mistake classification, exercise generation,
// brief composition, memory-note summarization, attempt scoring) ALSO want
// Haiku when available. They use `pickCheapModel()` which returns the same
// memoized Haiku string, falling back to Sonnet (default) when not deployed.

import { pickFirstAvailableModel } from "./provider";
import type { ModeId } from "@/lib/modes";

// Haiku candidate names — the tenant's exact name varies; we substring-match.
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
      console.log(`[modelSelect] Haiku available: ${found} — using for cheap tasks`);
    } else {
      console.log("[modelSelect] no Haiku deployment found — Sonnet everywhere");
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
 * Resolve the model for a "cheap" background task — mistake classification,
 * exercise generation, brief composition, memory-note summarization, attempt
 * scoring. Returns the Haiku model name when deployed, or `undefined` to let
 * the provider fall back to SAP_MODEL (Sonnet by default).
 *
 * Returning `undefined` instead of the Sonnet string means callers can pass
 * `model: undefined` to streamAI/callAI without forcing a model name — the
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
}
