// LangChain adapter for Google AI Studio (Gemma 4 + Gemini via @google/genai).
//
// Mirrors the role of langchainAdapter.sap.ts but talks Gemini's native
// function-calling API instead of the JSON-fence protocol SAP requires.
// That means:
//
//   - Tool definitions are passed to the SDK as functionDeclarations
//     in the `tools` config, not rendered into the system prompt.
//   - Tool calls come back on each chunk's `functionCalls` array; we
//     surface them as LangChain tool_call_chunks on the final chunk,
//     same way the SAP adapter does.
//   - ToolMessage results are sent back to the model as native
//     functionResponse parts, not as "[TOOL_RESULT…]" text markers.
//
// The adapter is still a BaseChatModel so LangGraph's createReactAgent
// drives it like the SAP one. getCoachChatModel() in langchainAdapter.ts
// picks between the two implementations based on AI_PROVIDER.

import {
  BaseChatModel,
  type BaseChatModelParams,
  type BaseChatModelCallOptions,
} from "@langchain/core/language_models/chat_models";
import {
  AIMessage,
  AIMessageChunk,
  type BaseMessage,
  type ToolMessage,
} from "@langchain/core/messages";
import {
  type ChatGenerationChunk,
  ChatGenerationChunk as ChatGenerationChunkClass,
  ChatResult,
} from "@langchain/core/outputs";
import { type CallbackManagerForLLMRun } from "@langchain/core/callbacks/manager";
import { type Runnable } from "@langchain/core/runnables";
import { type BaseLanguageModelInput } from "@langchain/core/language_models/base";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GoogleGenAI,
  type FunctionDeclaration,
  type Content,
  type Part,
  type FunctionCall,
} from "@google/genai";
import { rawEnv } from "@/lib/aicore/envLoader";

interface GoogleChatModelInput extends BaseChatModelParams {
  /** Gemini / Gemma model ID. Defaults to GOOGLE_MODEL_TOOLS env
   *  (gemma-4-31b-it) because the coach always binds tools. Passing
   *  a specific model wins over env. */
  model?: string;
  /** Default max output tokens per LLM call. The coach's agent loop
   *  runs many short calls; 350 is right for one reply. */
  maxTokens?: number;
}

/** Singleton SDK client. GoogleGenAI reads GEMINI_API_KEY itself if we
 *  don't pass apiKey; we pass it explicitly to route through rawEnv
 *  (dotenv-expand would otherwise mangle keys containing '$'). */
let clientInstance: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!clientInstance) {
    const apiKey = rawEnv("GEMINI_API_KEY");
    if (!apiKey) {
      throw new Error(
        `Google AI Studio is not configured. Set GEMINI_API_KEY in .env.local ` +
        `(get a key at https://aistudio.google.com/api-keys), or set ` +
        `AI_PROVIDER=sap to use SAP AI Core instead.`,
      );
    }
    clientInstance = new GoogleGenAI({ apiKey });
  }
  return clientInstance;
}

/**
 * LangChain ChatModel adapter for Google AI Studio.
 *
 * Instantiated by getCoachChatModel() when AI_PROVIDER=google. All the
 * LangChain plumbing (streamEvents, .pipe, structured-output helpers)
 * keeps working because this still extends BaseChatModel.
 */
export class GoogleGenAIChatModel extends BaseChatModel<BaseChatModelCallOptions> {
  private readonly modelId: string;
  private readonly defaultMaxTokens: number;

  /** Tools currently bound via .bindTools(). Populated by the override
   *  below; consulted on every call to build the functionDeclarations
   *  config AND to translate the model's functionCalls back. */
  private boundTools: StructuredToolInterface[] = [];

  constructor(input: GoogleChatModelInput = {}) {
    super(input);
    // Coach always wants a tools-capable model; default to Gemma 4
    // (functionCalling-supported). Model override wins — pickCoachChatModel
    // returns undefined under Google (modelSelect is SAP-only), so this
    // default is what actually runs.
    this.modelId = input.model || rawEnv("GOOGLE_MODEL_TOOLS") || "gemma-4-31b-it";
    this.defaultMaxTokens = input.maxTokens ?? 350;
  }

  _llmType(): string {
    return "google-genai";
  }

  bindTools(
    tools: StructuredToolInterface[],
  ): Runnable<BaseLanguageModelInput, AIMessageChunk, BaseChatModelCallOptions> {
    const next = new GoogleGenAIChatModel({
      model: this.modelId,
      maxTokens: this.defaultMaxTokens,
    });
    next.boundTools = tools;
    return next as unknown as Runnable<BaseLanguageModelInput, AIMessageChunk, BaseChatModelCallOptions>;
  }

  /** Buffered (non-streaming) generation. createReactAgent uses this
   *  path when a node doesn't request streaming. */
  async _generate(
    messages: BaseMessage[],
    _options: this["ParsedCallOptions"],
    runManager?: CallbackManagerForLLMRun,
  ): Promise<ChatResult> {
    const { systemInstruction, contents } = renderMessages(messages);
    const toolConfig = buildToolConfig(this.boundTools);
    const ai = getClient();

    const result = await ai.models.generateContent({
      model: this.modelId,
      contents,
      config: {
        systemInstruction,
        maxOutputTokens: this.defaultMaxTokens,
        ...(toolConfig ? { tools: [toolConfig] } : {}),
      },
    });

    const text = result.text ?? "";
    if (runManager && text) {
      await runManager.handleLLMNewToken(text);
    }
    const toolCalls = extractToolCalls(result.functionCalls ?? []);
    const aiMessage = new AIMessage({
      content: text,
      tool_calls: toolCalls,
    });
    return {
      generations: [{ text, message: aiMessage }],
    };
  }

  /** Streaming generation. Yields token chunks as they arrive, then a
   *  final chunk carrying tool_call_chunks for any functionCalls Gemini
   *  decided to emit.
   *
   *  Fallback: if the primary model returns 503 UNAVAILABLE / 429
   *  RESOURCE_EXHAUSTED (typical for the free-tier Gemma 4 quota),
   *  we retry ONCE with GOOGLE_MODEL_FALLBACK (default gemini-3.5-flash-lite,
   *  previously gemini-2.5-flash until that model was 404'd for new users
   *  by the AI Studio API in late 2026).
   *  The fallback model lives in a different quota pool so a Gemma
   *  capacity blip doesn't take the Coach offline. */
  async *_streamResponseChunks(
    messages: BaseMessage[],
    _options: this["ParsedCallOptions"],
    runManager?: CallbackManagerForLLMRun,
  ): AsyncGenerator<ChatGenerationChunk> {
    const { systemInstruction, contents } = renderMessages(messages);
    const toolConfig = buildToolConfig(this.boundTools);
    const ai = getClient();

    const accumulatedCalls: FunctionCall[] = [];
    let accumulatedText = "";

    const fallbackModel = rawEnv("GOOGLE_MODEL_FALLBACK") || "gemini-3.5-flash-lite";
    const primaryModel = this.modelId;

    // Open the stream; retry once on a capacity error using the
    // fallback model. We only retry on the OPEN — once the stream is
    // emitting chunks, a mid-stream error is surfaced as-is.
    let stream: Awaited<ReturnType<typeof ai.models.generateContentStream>>;
    let activeModel = primaryModel;
    try {
      stream = await ai.models.generateContentStream({
        model: primaryModel,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: this.defaultMaxTokens,
          ...(toolConfig ? { tools: [toolConfig] } : {}),
        },
      });
    } catch (err) {
      if (isCapacityError(err) && fallbackModel !== primaryModel) {
        // Primary is overloaded; try the fallback on a different quota
        // pool. If this throws too, surface the error as-is.
        try {
          stream = await ai.models.generateContentStream({
            model: fallbackModel,
            contents,
            config: {
              systemInstruction,
              maxOutputTokens: this.defaultMaxTokens,
              ...(toolConfig ? { tools: [toolConfig] } : {}),
            },
          });
          activeModel = fallbackModel;
          console.warn(
            `[GoogleGenAIChatModel] ${primaryModel} returned capacity error; retried on ${fallbackModel}`,
          );
        } catch (fallbackErr) {
          throw new Error(
            `GoogleGenAIChatModel stream error: ${err instanceof Error ? err.message : String(err)} ` +
            `(fallback ${fallbackModel} also failed: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)})`,
          );
        }
      } else {
        throw new Error(
          `GoogleGenAIChatModel stream error: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    try {
      for await (const chunk of stream) {
        const text = chunk.text ?? "";
        if (text) {
          accumulatedText += text;
          if (runManager) await runManager.handleLLMNewToken(text);
          yield new ChatGenerationChunkClass({
            text,
            message: new AIMessageChunk({ content: text }),
          });
        }
        // Function calls can appear on any chunk mid-stream; we collect
        // them all and surface on the final chunk so LangGraph's
        // ToolNode gets one clean tool_call_chunks array (matching the
        // SAP adapter's shape).
        const calls = chunk.functionCalls;
        if (calls && calls.length > 0) {
          accumulatedCalls.push(...calls);
        }
      }
    } catch (err) {
      throw new Error(
        `GoogleGenAIChatModel stream error on ${activeModel}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    // Final chunk — empty content so we don't double-stream prose,
    // but carries the tool_call_chunks the ToolNode will consume.
    const toolCalls = extractToolCalls(accumulatedCalls);
    const tool_call_chunks = toolCalls.map((tc, i) => ({
      name: tc.name,
      args: JSON.stringify(tc.args ?? {}),
      id: tc.id,
      index: i,
      type: "tool_call_chunk" as const,
    }));
    yield new ChatGenerationChunkClass({
      text: "",
      message: new AIMessageChunk({
        content: "",
        tool_call_chunks,
      }),
    });
    void accumulatedText; // reserved for logging / metrics (unused today)
  }
}

// ─── Message rendering ──────────────────────────────────────────────────────

/**
 * Convert a LangChain BaseMessage[] into (systemInstruction, Content[]).
 *
 * - SystemMessage(s)  → concatenated into systemInstruction.
 * - HumanMessage       → { role: "user", parts: [{ text }] }
 * - AIMessage          → { role: "model", parts: [text + any functionCall parts] }
 * - ToolMessage        → { role: "user", parts: [{ functionResponse: {...} }] }
 *
 * Tool protocol:
 * - When an AIMessage carries tool_calls (from a previous turn), we
 *   splice them back as functionCall parts alongside any text. Gemini
 *   needs this to maintain context across the ToolNode round-trip.
 * - ToolMessage becomes a functionResponse part. The SDK's expected
 *   shape is { name, response: {...} } — response MUST be an object,
 *   not a string, per Google's docs. We wrap string-valued tool
 *   results as { result: string } to satisfy that contract.
 */
function renderMessages(
  messages: BaseMessage[],
): { systemInstruction: string; contents: Content[] } {
  const systemParts: string[] = [];
  const contents: Content[] = [];

  for (const msg of messages) {
    const type = msg._getType();
    if (type === "system") {
      systemParts.push(stringifyContent(msg.content));
    } else if (type === "human") {
      contents.push({
        role: "user",
        parts: [{ text: stringifyContent(msg.content) }],
      });
    } else if (type === "ai") {
      const ai = msg as AIMessage;
      const parts: Part[] = [];
      const text = stringifyContent(ai.content);
      if (text) parts.push({ text });
      const toolCalls = ai.tool_calls ?? [];
      for (const tc of toolCalls) {
        parts.push({
          functionCall: {
            name: tc.name,
            args: (tc.args as Record<string, unknown>) ?? {},
          },
        });
      }
      if (parts.length > 0) {
        contents.push({ role: "model", parts });
      }
    } else if (type === "tool") {
      const tm = msg as ToolMessage;
      const name = tm.name ?? "tool";
      const body = stringifyContent(tm.content);
      // Gemini wants `response` to be a JSON object. Most LangChain
      // tool outputs come through as strings here; wrap them so the
      // SDK accepts them. If the tool emitted a JSON-shaped string,
      // try to parse — Gemini tolerates richer objects, which gives
      // the model better context than an opaque `result: "..."` blob.
      let responseObj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(body);
        responseObj = (parsed && typeof parsed === "object" && !Array.isArray(parsed))
          ? (parsed as Record<string, unknown>)
          : { result: body };
      } catch {
        responseObj = { result: body };
      }
      contents.push({
        role: "user",
        parts: [{
          functionResponse: {
            name,
            response: responseObj,
          },
        }],
      });
    } else {
      // Unknown message type — best-effort text fallback.
      contents.push({
        role: "user",
        parts: [{ text: stringifyContent(msg.content) }],
      });
    }
  }

  return {
    systemInstruction: systemParts.join("\n\n"),
    contents,
  };
}

function stringifyContent(content: BaseMessage["content"]): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === "string") return block;
        if (block && typeof block === "object" && "type" in block && block.type === "text" && "text" in block) {
          return String(block.text);
        }
        return "";
      })
      .filter(Boolean)
      .join("");
  }
  return "";
}

// ─── Tool declarations + extraction ─────────────────────────────────────────

/** Build the SDK's tools config from LangChain's bound StructuredTool[].
 *  Returns null when no tools are bound — the SDK treats a missing
 *  tools array differently from an empty one, and some Gemma versions
 *  reject the empty shape. */
function buildToolConfig(
  tools: StructuredToolInterface[],
): { functionDeclarations: FunctionDeclaration[] } | null {
  if (tools.length === 0) return null;
  const functionDeclarations: FunctionDeclaration[] = tools.map((tool) => {
    // zodToJsonSchema returns a full JSON Schema envelope. Gemini's
    // parametersJsonSchema expects the inner object-schema shape; it
    // tolerates the OpenAPI subset. We pass it through as-is and let
    // the SDK translate, same way @google/genai's samples do.
    const schema = tool.schema
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? (zodToJsonSchema(tool.schema as never, { target: "openApi3" }) as any)
      : { type: "object", properties: {} };
    return {
      name: tool.name,
      description: tool.description ?? "",
      parametersJsonSchema: schema,
    };
  });
  return { functionDeclarations };
}

/** Convert the SDK's FunctionCall[] into LangChain's AIMessage.tool_calls
 *  shape. Each call gets a unique id for the ToolNode to match the
 *  eventual ToolMessage back to. */
function extractToolCalls(
  calls: FunctionCall[],
): NonNullable<AIMessage["tool_calls"]> {
  return calls.map((call, i) => ({
    name: call.name ?? "",
    args: (call.args as Record<string, unknown>) ?? {},
    id: call.id ?? `call_${Date.now()}_${i}`,
    type: "tool_call" as const,
  }));
}

/** Recognise Google AI Studio's "try again later" errors so we can
 *  retry on the fallback model. The SDK surfaces upstream HTTP
 *  failures as Error objects with the status embedded in `.message`
 *  (and sometimes a `.status` prop). We check the message string for
 *  the canonical signals: HTTP 503, HTTP 429, the enum values
 *  UNAVAILABLE / RESOURCE_EXHAUSTED, and the human-readable "high
 *  demand" / "overloaded" phrases. */
function isCapacityError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again later/i.test(msg);
}
