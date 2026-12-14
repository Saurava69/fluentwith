// LangChain adapter for Groq (openai/gpt-oss + qwen3 via @langchain/groq).
//
// Mirrors the role of langchainAdapter.sap.ts / langchainAdapter.google.ts
// but is MUCH shorter — ChatGroq is an upstream-maintained
// BaseChatModel with native tool-calling + token-level streaming, so
// we just return a configured instance. The Google adapter is
// hand-rolled only because @google/genai didn't have a maintained
// LangChain wrapper when it was added.
//
// Retries: ChatGroq's own `maxRetries` handles 429/5xx with
// exponential backoff + jitter. We set it to 2 (down from the SDK
// default of 6) because the Coach's turn budget tops out around 45s
// and a long retry chain wastes that. Cross-model fallback is NOT
// implemented here on purpose:
//   - createReactAgent requires a BaseChatModel, but withFallbacks()
//     returns a RunnableWithFallbacks which doesn't satisfy that
//     contract in the current LangGraph typings;
//   - Groq's 30 RPM free-tier limit is almost always relieved by a
//     single same-model retry — cross-model fallback matters more on
//     SAP / Google where whole deployments can go dark;
//   - The simple-path provider (src/lib/aicore/providers/groq.ts) still
//     does cross-model fallback for non-Coach surfaces like Example
//     generation, where streaming+tools don't apply.

import { ChatGroq } from "@langchain/groq";
import { rawEnv } from "@/lib/aicore/envLoader";

/** Instantiate a ChatGroq model for the Coach.
 *
 *  @param modelId   Groq model ID override. Pass undefined to use
 *                   GROQ_MODEL_TOOLS (openai/gpt-oss-20b by default).
 *  @param maxTokens Default max output tokens per LLM call. 350 is the
 *                   Coach's canonical value — enough for one reply or
 *                   one batch of tool-call envelopes. */
export function createGroqChatModel(modelId: string | undefined, maxTokens = 350): ChatGroq {
  const apiKey = rawEnv("GROQ_API_KEY");
  if (!apiKey) {
    throw new Error(
      `Groq is not configured. Set GROQ_API_KEY in .env.local ` +
      `(get a key at https://console.groq.com/keys), or set ` +
      `AI_PROVIDER=google / AI_PROVIDER=sap to use another backend.`,
    );
  }
  const model = modelId || rawEnv("GROQ_MODEL_TOOLS") || "openai/gpt-oss-20b";
  return new ChatGroq({
    apiKey,
    model,
    maxTokens,
    // Keep retries short — the Coach's SSE channel gets flaky if any
    // one LLM call stalls past ~15s on a retry chain. ChatGroq's own
    // exponential backoff will have given us ~1-3s + ~2-6s = up to
    // ~10s of retry time, which is right for Groq's actual failure
    // modes (per-minute rate limit, brief 5xx bursts).
    maxRetries: 2,
  });
}
