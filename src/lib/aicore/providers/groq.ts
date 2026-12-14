// Groq provider (openai/gpt-oss + qwen3 via groq-sdk).
//
// Added Dec 2026 as a speed-focused alternative to SAP AI Core and
// Google AI Studio. Groq's LPU delivers higher tokens/sec than any
// GPU provider at this tier, which materially helps the Coach's
// ReAct loop (each tool round-trip is a full LLM call).
//
// Config:
//   GROQ_API_KEY         — operator's Groq Cloud key (also reused by
//                          /api/transcribe for Whisper STT).
//   GROQ_MODEL_TOOLS     — default "openai/gpt-oss-20b" (fast + tools).
//   GROQ_MODEL_SIMPLE    — default "openai/gpt-oss-20b" (same as TOOLS;
//                          free-tier quota is per-model-per-key, so
//                          sharing isn't a concurrency problem at the
//                          Coach's usage pattern).
//   GROQ_MODEL_FALLBACK  — default "openai/gpt-oss-120b" (used on 429/503).
//
// Notes:
//   - Model naming on Groq changed in August 2026: llama-3.3-70b-versatile
//     and llama-3.1-8b-instant were deprecated in favour of the openai/
//     gpt-oss family and qwen/qwen3.8-27b. The defaults above are the
//     post-migration production models — do NOT default to Llama IDs
//     from older docs or infographics.
//   - The groq-sdk client is OpenAI-compatible. callAI / streamAI
//     implementations here are near-identical to a thin OpenAI client;
//     the tool-use surface lives in the LangChain adapter at
//     src/lib/aicore/langchainAdapter.groq.ts.

import Groq from "groq-sdk";
import type { AIMessage, AIProvider, AICallOptions, OnEvent } from "./types";
import { rawEnv } from "../envLoader";

function assertEnv(): void {
  if (!rawEnv("GROQ_API_KEY")) {
    throw new Error(
      `Groq is not configured. Set GROQ_API_KEY in .env.local ` +
      `(get a key at https://console.groq.com/keys), or set ` +
      `AI_PROVIDER=google / AI_PROVIDER=sap to use another backend.`,
    );
  }
}

// Singleton SDK client. Groq reads GROQ_API_KEY itself if we don't
// pass apiKey; we pass it explicitly to route through rawEnv (which
// bypasses dotenv-expand — dotenv-expand mangles keys containing '$').
let clientInstance: Groq | null = null;
function getClient(): Groq {
  if (!clientInstance) {
    assertEnv();
    clientInstance = new Groq({ apiKey: rawEnv("GROQ_API_KEY") });
  }
  return clientInstance;
}

/** Resolve the model to use for this call. Precedence:
 *    1. opts.model (explicit caller override)
 *    2. opts.needsTools → GROQ_MODEL_TOOLS (default openai/gpt-oss-20b)
 *    3. GROQ_MODEL_SIMPLE (default openai/gpt-oss-20b)
 *
 *  Groq doesn't gate on deployment availability — all catalog models
 *  are reachable with a valid API key — so the hint is used verbatim
 *  after the precedence check. A bad ID surfaces at call time as a
 *  404 from the SDK. */
function resolveModel(opts: AICallOptions): string {
  if (opts.model) return opts.model;
  if (opts.needsTools) {
    return rawEnv("GROQ_MODEL_TOOLS") || "openai/gpt-oss-20b";
  }
  return rawEnv("GROQ_MODEL_SIMPLE") || "openai/gpt-oss-20b";
}

/** Translate our AIMessage[] + systemPrompt into Groq's (OpenAI-compatible)
 *  ChatCompletionMessageParam[] shape. The system prompt rides as a
 *  leading "system" message rather than a separate parameter, same as
 *  OpenAI's API. */
function toGroqMessages(messages: AIMessage[], systemPrompt: string) {
  const out: Array<{ role: "system" | "user" | "assistant"; content: string }> = [];
  if (systemPrompt) {
    out.push({ role: "system", content: systemPrompt });
  }
  for (const m of messages) {
    out.push({ role: m.role, content: m.content });
  }
  return out;
}

export const groqProvider: AIProvider = {
  name: "groq",

  async streamAI(messages, systemPrompt, onEvent, opts: AICallOptions = {}) {
    const client = getClient();
    const primaryModel = resolveModel(opts);
    const fallbackModel = rawEnv("GROQ_MODEL_FALLBACK") || "openai/gpt-oss-120b";
    const maxTokens = opts.maxTokens ?? 1024;

    // reasoning_effort: "low" is critical for the simple-path. Groq's
    // openai/gpt-oss-* models are reasoning models; by default they
    // emit a <thinking> preamble before the visible answer. At tight
    // token budgets (25-150, typical for our simple callers — thread
    // titler, example sentence generator, memory-note summarizer)
    // the thinking tokens eat the entire budget and the response
    // finishes with content="" + finish_reason="length". Our callers
    // treat empty content as a hard failure → HTTP 502 in prod.
    //
    // Setting effort=low tells the model to spend minimal (or zero)
    // tokens on reasoning before answering. For the one-line
    // paraphrase / example / title tasks this path handles, the
    // quality is indistinguishable from effort=medium. See the Groq
    // probe log in commit for timing: effort=low cuts total latency
    // ~40% AND produces real content at 60 tokens where the default
    // produced empty.
    //
    // Tool-use callers go through the Coach LangChain adapter
    // (langchainAdapter.groq.ts), not through here, so this change
    // doesn't affect agent planning quality.
    const openStream = (model: string) => client.chat.completions.create({
      model,
      messages: toGroqMessages(messages, systemPrompt),
      max_completion_tokens: maxTokens,
      reasoning_effort: "low",
      stream: true,
    });

    let fullContent = "";
    let activeModel = primaryModel;
    let stream: Awaited<ReturnType<typeof openStream>>;
    try {
      stream = await openStream(primaryModel);
    } catch (err) {
      if (isCapacityError(err) && fallbackModel !== primaryModel) {
        try {
          stream = await openStream(fallbackModel);
          activeModel = fallbackModel;
          console.warn(
            `[groq.streamAI] ${primaryModel} capacity error; retried on ${fallbackModel}`,
          );
        } catch (fbErr) {
          const msg = fbErr instanceof Error ? fbErr.message : String(fbErr);
          onEvent({ type: "error", data: { message: `Groq error (fallback ${fallbackModel} failed): ${msg}` } });
          return;
        }
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        onEvent({ type: "error", data: { message: `Groq error: ${msg}` } });
        return;
      }
    }

    try {
      for await (const chunk of stream) {
        const text = chunk.choices?.[0]?.delta?.content ?? "";
        if (text) {
          fullContent += text;
          onEvent({ type: "token", data: { text } });
        }
      }
      onEvent({ type: "complete", data: { content: fullContent } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onEvent({ type: "error", data: { message: `Groq error on ${activeModel}: ${msg}` } });
    }
  },

  async callAI(messages, systemPrompt, opts: AICallOptions = {}) {
    return new Promise((resolve, reject) => {
      let fullText = "";
      this.streamAI(
        messages,
        systemPrompt,
        (event) => {
          if (event.type === "token") {
            fullText += event.data.text;
          } else if (event.type === "complete") {
            resolve(fullText || event.data.content);
          } else if (event.type === "error") {
            reject(new Error(event.data.message));
          }
        },
        opts,
      ).catch(reject);
    });
  },

  async pickCheapModel() {
    // Groq: the configured GROQ_MODEL_SIMPLE is always reachable (the
    // Groq Cloud catalogue has no deployment concept — if the model
    // id is valid, it's live). Return it directly.
    return rawEnv("GROQ_MODEL_SIMPLE") || "openai/gpt-oss-20b";
  },

  async pickFirstAvailableModel(candidates: string[]) {
    // No deployment catalogue — all catalog models are reachable as
    // long as the API key is valid. Return the first non-empty
    // candidate without a network call. Caller is responsible for
    // picking IDs that actually exist (and have quota); a bad ID
    // surfaces at call time as a 404 from the SDK.
    for (const c of candidates) {
      if (c && c.trim()) return c;
    }
    return null;
  },
};

/** Recognise Groq's "try again later" errors so we can retry on the
 *  fallback model. The groq-sdk surfaces HTTP failures as Error
 *  objects whose message carries the status and provider reason:
 *    - 429 "rate_limit_exceeded" when the per-minute quota is hit
 *    - 503 "service_unavailable" during model maintenance
 *    - 502/504 occasionally during LPU traffic bursts
 *
 *  Duplicated across providers/google.ts and langchainAdapter.google.ts
 *  on purpose — each provider's signatures differ enough that a shared
 *  util would need the matcher to grow unboundedly; an inline regex
 *  per file keeps each provider self-contained. */
function isCapacityError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return /429|5\d{2}|rate[_ ]limit|service[_ ]unavailable|overloaded|try again|quota/i.test(msg);
}
