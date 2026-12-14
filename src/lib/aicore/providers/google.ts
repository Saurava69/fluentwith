// Google AI Studio provider (Gemma 4 + Gemini via @google/genai).
//
// Added Dec 2026 as a free-tier-friendly alternative to SAP AI Core.
// Gemma 4 (gemma-4-26b-a4b-it, gemma-4-31b-it) gets a generous 14,400
// req/day free-tier quota while supporting native function-calling —
// enough to power the Coach without touching paid credits. Gemini
// 2.5-Flash is kept as a fallback for callers that need higher
// quality or when Gemma rate-limits.
//
// Config:
//   GEMINI_API_KEY             — operator's AI Studio key (server-side only).
//   GOOGLE_MODEL_TOOLS         — default "gemma-4-31b-it" (supports tools).
//   GOOGLE_MODEL_SIMPLE        — default "gemma-4-26b-a4b-it" (cheap, no tools needed).
//   GOOGLE_MODEL_FALLBACK      — default "gemini-3.5-flash-lite" (higher-quality fallback).
//     NOTE: gemini-2.5-flash / gemini-2.0-flash both became "no longer
//     available to new users" (404) in late 2026; the AI Studio 404
//     message itself points new users to gemini-3.5-flash-lite.
//
// Notes:
//   - This provider's streamAI is a wrapper around generateContentStream
//     (chunk-level, no SSE parsing — the SDK handles that).
//   - callAI buffers to the same AIEvent shape SAP uses, so no caller
//     cares which backend served the request.
//   - Tool-use lives in a separate LangChain adapter at
//     src/lib/aicore/langchainAdapter.google.ts (used by the Coach via
//     getCoachChatModel). This file intentionally does NOT handle the
//     tools config; it's the "plain streaming" surface for callers that
//     just need text (sentence explain, example generation, memory notes,
//     etc.).

import { GoogleGenAI } from "@google/genai";
import type { AIMessage, AIProvider, AICallOptions, OnEvent } from "./types";
import { rawEnv } from "../envLoader";

function assertEnv(): void {
  if (!rawEnv("GEMINI_API_KEY")) {
    throw new Error(
      `Google AI Studio is not configured. Set GEMINI_API_KEY in .env.local ` +
      `(get a key at https://aistudio.google.com/api-keys), or set ` +
      `AI_PROVIDER=sap to use SAP AI Core instead.`,
    );
  }
}

// Singleton SDK client. GoogleGenAI reads GEMINI_API_KEY itself if we
// don't pass apiKey; we pass it explicitly to route through rawEnv
// (dotenv-expand would otherwise mangle keys containing '$').
let clientInstance: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!clientInstance) {
    assertEnv();
    clientInstance = new GoogleGenAI({ apiKey: rawEnv("GEMINI_API_KEY") });
  }
  return clientInstance;
}

/** Resolve the model to use for this call. Precedence:
 *    1. opts.model (explicit caller override)
 *    2. opts.needsTools → GOOGLE_MODEL_TOOLS (default gemma-4-31b-it)
 *    3. GOOGLE_MODEL_SIMPLE (default gemma-4-26b-a4b-it)
 *
 *  The Google provider doesn't gate on deployment availability — all
 *  AI Studio models are reachable with a valid API key — so the hint
 *  is used verbatim after the precedence check. */
function resolveModel(opts: AICallOptions): string {
  if (opts.model) return opts.model;
  if (opts.needsTools) {
    return rawEnv("GOOGLE_MODEL_TOOLS") || "gemma-4-31b-it";
  }
  return rawEnv("GOOGLE_MODEL_SIMPLE") || "gemma-4-26b-a4b-it";
}

/** Translate our AIMessage[] + systemPrompt into the Gemini SDK's
 *  Content[] shape. Gemma models accept a `systemInstruction` field;
 *  the FunctionGemma variant uses the developer role instead, but
 *  that's for tool-use adapters — the plain path here only cares
 *  about user/assistant turns. */
function toGenaiContents(messages: AIMessage[]): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
  // Gemini uses "model" where we use "assistant".
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

export const googleProvider: AIProvider = {
  name: "google",

  async streamAI(messages, systemPrompt, onEvent, opts: AICallOptions = {}) {
    const ai = getClient();
    const primaryModel = resolveModel(opts);
    const fallbackModel = rawEnv("GOOGLE_MODEL_FALLBACK") || "gemini-3.5-flash-lite";
    const maxTokens = opts.maxTokens ?? 1024;

    // Helper: open a stream against the given model. Factored out so
    // we can retry with a fallback on capacity errors.
    const openStream = (model: string) => ai.models.generateContentStream({
      model,
      contents: toGenaiContents(messages),
      config: {
        systemInstruction: systemPrompt,
        maxOutputTokens: maxTokens,
      },
    });

    let fullContent = "";
    let activeModel = primaryModel;
    let stream: Awaited<ReturnType<typeof ai.models.generateContentStream>>;
    try {
      stream = await openStream(primaryModel);
    } catch (err) {
      if (isCapacityError(err) && fallbackModel !== primaryModel) {
        // Primary is overloaded (503/429 from Gemma 4 on the free
        // quota is a common signal). Retry on the fallback model
        // which lives on a different quota pool.
        try {
          stream = await openStream(fallbackModel);
          activeModel = fallbackModel;
          console.warn(
            `[google.streamAI] ${primaryModel} capacity error; retried on ${fallbackModel}`,
          );
        } catch (fbErr) {
          const msg = fbErr instanceof Error ? fbErr.message : String(fbErr);
          onEvent({ type: "error", data: { message: `Google AI Studio error (fallback ${fallbackModel} failed): ${msg}` } });
          return;
        }
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        onEvent({ type: "error", data: { message: `Google AI Studio error: ${msg}` } });
        return;
      }
    }

    try {
      for await (const chunk of stream) {
        const text = chunk.text ?? "";
        if (text) {
          fullContent += text;
          onEvent({ type: "token", data: { text } });
        }
      }
      onEvent({ type: "complete", data: { content: fullContent } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onEvent({ type: "error", data: { message: `Google AI Studio error on ${activeModel}: ${msg}` } });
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
    // Google: the configured GOOGLE_MODEL_SIMPLE is always reachable
    // (AI Studio doesn't have deployments), so just return it. The
    // SAP provider's null-return convention would also work, but
    // returning the model name lets callers log which one they got.
    return rawEnv("GOOGLE_MODEL_SIMPLE") || "gemma-4-26b-a4b-it";
  },

  async pickFirstAvailableModel(candidates: string[]) {
    // No deployment catalogue — AI Studio models are reachable as long
    // as the API key is valid. Return the first non-empty candidate
    // without a network call. Caller is responsible for picking IDs
    // the account actually has quota for; a bad ID surfaces at call
    // time as a 404 from the SDK.
    for (const c of candidates) {
      if (c && c.trim()) return c;
    }
    return null;
  },
};

/** Recognise Google AI Studio's "try again later" errors so we can
 *  retry on the fallback model. The SDK surfaces upstream HTTP
 *  failures as Error objects with the status embedded in `.message`.
 *  We match the canonical signals: HTTP 503/429, the enum values
 *  UNAVAILABLE / RESOURCE_EXHAUSTED, and the human-readable "high
 *  demand" / "overloaded" phrases.
 *
 *  Duplicated in src/lib/aicore/langchainAdapter.google.ts because
 *  the Coach adapter and the simple provider are deployed independently
 *  and a shared util module felt over-engineered for 10 lines of regex. */
function isCapacityError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again later/i.test(msg);
}
