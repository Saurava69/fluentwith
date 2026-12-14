// Public LLM entry point. Delegates to the active provider
// (src/lib/aicore/providers/{sap,google}.ts) based on AI_PROVIDER env.
//
// The ambient callers across the codebase (coach agent, personalization,
// reading analyze, saved-item example, sentence explain, etc.) import
// `callAI`, `streamAI`, and `pickFirstAvailableModel` from this file.
// Dec 2026 refactor moved every byte of SAP-specific logic into
// providers/sap.ts; this file is now just a routing layer so a future
// provider (OpenAI, Anthropic direct, Bedrock) is one more sibling
// file + one branch in providers/factory.ts.
//
// Backwards-compat: every type and function in the old public surface
// is re-exported unchanged. Callers with `import { callAI } from
// "@/lib/aicore/provider"` keep working without edits.

import type { AICallOptions } from "./providers/types";
import { getProvider } from "./providers/factory";

export type { AIMessage, AIEvent, OnEvent, AIProvider, AICallOptions } from "./providers/types";
export { rawEnv } from "./envLoader";

/** Legacy alias retained for backwards compatibility. Pre-Dec-2026
 *  callers imported this name from provider.ts. New code should use
 *  AICallOptions from ./providers/types directly. */
export type StreamOptions = AICallOptions;

export async function streamAI(
  messages: Parameters<ReturnType<typeof getProvider>["streamAI"]>[0],
  systemPrompt: string,
  onEvent: Parameters<ReturnType<typeof getProvider>["streamAI"]>[2],
  opts: AICallOptions = {},
): Promise<void> {
  return getProvider().streamAI(messages, systemPrompt, onEvent, opts);
}

export async function callAI(
  messages: Parameters<ReturnType<typeof getProvider>["callAI"]>[0],
  systemPrompt: string,
  opts: AICallOptions = {},
): Promise<string> {
  return getProvider().callAI(messages, systemPrompt, opts);
}

/** "Is this model reachable right now?" For SAP this hits the live
 *  deployments catalogue; for Google it's a pure client-side check
 *  (AI Studio has no deployment concept). Callers like
 *  src/lib/aicore/modelSelect.ts use this to prefer a cheap model
 *  when it's available, falling back to the default otherwise. */
export async function pickFirstAvailableModel(candidates: string[]): Promise<string | null> {
  return getProvider().pickFirstAvailableModel(candidates);
}
