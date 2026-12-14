// Barrel for the LangChain adapter. Picks between the SAP, Google,
// and Groq implementations based on AI_PROVIDER so the Coach stays
// provider-agnostic.
//
// The Coach agent (src/lib/coach/coachAgent.ts) no longer instantiates
// a specific adapter class directly — it calls getCoachChatModel() and
// gets back a BaseChatModel instance that already knows which backend
// to talk to and which default model to use.

import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { getProvider } from "./providers/factory";
import { SapAiCoreChatModel } from "./langchainAdapter.sap";
import { GoogleGenAIChatModel } from "./langchainAdapter.google";
import { createGroqChatModel } from "./langchainAdapter.groq";

/** Instantiate the LangChain chat model for the active LLM provider.
 *
 *  @param modelId  provider-specific model id override. On SAP this is
 *                  an aliased deployment name (e.g.
 *                  "anthropic--claude-4.6-sonnet"); on Google it's a
 *                  Gemini/Gemma id (e.g. "gemma-4-31b-it"); on Groq
 *                  it's a catalogue id (e.g. "openai/gpt-oss-20b").
 *                  Pass undefined to let each adapter pick its default.
 *  @param maxTokens default output-token cap per LLM call. 350 is the
 *                   coach's canonical value — enough for one reply.
 *
 *  Return type: BaseChatModel<any>. We'd prefer the narrower
 *  BaseChatModel<BaseChatModelCallOptions> but ChatGroq's typed CallOptions
 *  extend that base in a way that doesn't satisfy TS's bivariant check
 *  on the generic. The looser bound is fine — the Coach only ever
 *  calls BaseChatModel.invoke / stream / bindTools, all of which are
 *  present on every subclass we return.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getCoachChatModel(modelId: string | undefined, maxTokens = 350): BaseChatModel<any> {
  const providerName = getProvider().name;
  if (providerName === "groq") {
    return createGroqChatModel(modelId, maxTokens);
  }
  if (providerName === "google") {
    return new GoogleGenAIChatModel({ model: modelId, maxTokens });
  }
  return new SapAiCoreChatModel({ model: modelId, maxTokens });
}

// Re-export the adapter classes / factories for anyone who needs to
// instantiate a specific one directly (tests, debug scripts). Production
// code should use getCoachChatModel instead.
export { SapAiCoreChatModel } from "./langchainAdapter.sap";
export { GoogleGenAIChatModel } from "./langchainAdapter.google";
export { createGroqChatModel } from "./langchainAdapter.groq";
