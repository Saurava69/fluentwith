// AI provider abstraction.
//
// The webapp calls LLMs through a provider-agnostic surface:
//
//   callAI(messages, system, opts)   — buffered, Promise<string>
//   streamAI(messages, system, onEvent, opts) — token stream
//   pickCheapModel()                 — "which cheap model is live right now?"
//
// Historically those lived directly in src/lib/aicore/provider.ts,
// hardwired to SAP AI Core. In Dec 2026 the project added Google AI
// Studio as a second backend (Gemma 4 for its generous free tier,
// Gemini 2.5-Flash as a fallback). Shortly after, Groq was added as a
// third opt-in backend — LPU-accelerated openai/gpt-oss models for
// speed-critical surfaces (the Coach's ReAct loop in particular).
// All three backends implement the `AIProvider` interface below;
// src/lib/aicore/providers/factory.ts picks one based on the
// `AI_PROVIDER` env var.
//
// Conventions:
//   - Every method is async. Streaming methods never resolve until
//     the stream ends.
//   - `opts.model` is a HINT. Each provider decides whether it's
//     reachable; the fallback is the provider's default cheap model.
//   - `opts.tools` is a LangChain-ready shape; providers translate it
//     to their native tool-calling API. SAP (which has no native
//     function-calling on its gateway) encodes tools in the system
//     prompt as JSON envelopes — see langchainAdapter.sap.ts. Google
//     uses Gemini's native functionDeclarations channel — see
//     langchainAdapter.google.ts.
//   - Throw on auth / config failure. Caller-facing routes catch and
//     return 5xx; never swallow silently here.

export interface AIMessage {
  role: "user" | "assistant";
  content: string;
}

export type AIEvent =
  | { type: "token"; data: { text: string } }
  | { type: "complete"; data: { content: string } }
  | { type: "error"; data: { message: string } };

export type OnEvent = (event: AIEvent) => void;

/** Options accepted by all provider methods. Every field is optional —
 *  providers substitute their own defaults when a hint is missing. */
export interface AICallOptions {
  /** Response-side soft cap on tokens emitted. Defaults to 1024. */
  maxTokens?: number;
  /** Preferred model ID. Provider-specific:
   *    - SAP: an Anthropic/OpenAI deployment alias ("anthropic--claude-4.6-sonnet")
   *    - Google: a Gemini/Gemma model ID ("gemma-4-31b-it", "gemini-2.5-flash")
   *    - Groq: an openai/qwen model ID ("openai/gpt-oss-20b", "qwen/qwen3.8-27b")
   *  If the hint doesn't resolve, provider falls back to its configured
   *  default. */
  model?: string;
  /** When true, the provider should pick a model capable of tool-use /
   *  function-calling. For Google that picks Gemma 4 or Gemini; for SAP
   *  that's the default Anthropic deployment; for Groq that's whatever
   *  GROQ_MODEL_TOOLS points at (all production Groq models support
   *  tools). Default: false. */
  needsTools?: boolean;
}

/**
 * Provider contract — one impl per backend (SAP AI Core, Google AI
 * Studio, etc.). The factory picks which instance serves this process.
 *
 * Providers are expected to be lazily constructible: calling any method
 * before the backend's env vars are set should throw a clear
 * "<PROVIDER> is not configured" error, not crash on import.
 */
export interface AIProvider {
  /** Human-readable provider name for logs / error messages. */
  readonly name: "sap" | "google" | "groq";

  /**
   * Buffered call. Resolves with the full assistant response text once
   * the backend finishes streaming.
   */
  callAI(
    messages: AIMessage[],
    systemPrompt: string,
    opts?: AICallOptions,
  ): Promise<string>;

  /**
   * Streaming call. Fires onEvent for each token chunk, then a
   * `complete` event with the full text, then resolves. On error
   * emits an `error` event AND rejects — callers that bail on the
   * event path still need the Promise to settle.
   */
  streamAI(
    messages: AIMessage[],
    systemPrompt: string,
    onEvent: OnEvent,
    opts?: AICallOptions,
  ): Promise<void>;

  /**
   * Return a cheap model ID to use when the caller just needs
   * "something that completes". For SAP that's whichever Haiku-tier
   * Anthropic deployment is running; for Google it's the configured
   * GOOGLE_MODEL_SIMPLE (gemma-4-26b-a4b-it by default).
   *
   * May return null on SAP when nothing cheap is deployed; callers
   * fall back to the default SAP model in that case.
   */
  pickCheapModel(): Promise<string | null>;

  /**
   * Return the first of the given model IDs that this provider can
   * reach right now. For SAP that means "is deployed and RUNNING"
   * (requires an API round-trip); for Google it's a pure client-side
   * lookup ("is in the supported-models list") because the Gemini
   * API has no deployment concept.
   */
  pickFirstAvailableModel(candidates: string[]): Promise<string | null>;
}
