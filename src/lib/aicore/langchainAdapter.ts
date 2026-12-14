// Barrel for the LangChain adapter. Picks between the SAP and Google
// implementations based on AI_PROVIDER so the Coach stays provider-
// agnostic.
//
// The Coach agent (src/lib/coach/coachAgent.ts) no longer instantiates
// a specific adapter class directly — it calls getCoachChatModel() and
// gets back a BaseChatModel instance that already knows which backend
// to talk to and which default model to use.

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseChatModelCallOptions } from "@langchain/core/language_models/chat_models";
import { getProvider } from "./providers/factory";
import { SapAiCoreChatModel } from "./langchainAdapter.sap";
import { GoogleGenAIChatModel } from "./langchainAdapter.google";

/** Instantiate the LangChain chat model for the active LLM provider.
 *
 *  @param modelId  provider-specific model id override. On SAP this is
 *                  an aliased deployment name (e.g.
 *                  "anthropic--claude-4.6-sonnet"); on Google it's a
 *                  Gemini/Gemma id (e.g. "gemma-4-31b-it"). Pass
 *                  undefined to let each adapter pick its default.
 *  @param maxTokens default output-token cap per LLM call. 350 is the
 *                   coach's canonical value — enough for one reply.
 */
export function getCoachChatModel(
  modelId: string | undefined,
  maxTokens = 350,
): BaseChatModel<BaseChatModelCallOptions> {
  const providerName = getProvider().name;
  if (providerName === "google") {
    return new GoogleGenAIChatModel({ model: modelId, maxTokens });
  }
  return new SapAiCoreChatModel({ model: modelId, maxTokens });
}

// Re-export the adapter classes for anyone who needs to instantiate
// a specific one directly (tests, debug scripts). Production code
// should use getCoachChatModel instead.
export { SapAiCoreChatModel } from "./langchainAdapter.sap";
export { GoogleGenAIChatModel } from "./langchainAdapter.google";
