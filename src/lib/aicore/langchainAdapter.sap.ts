// LangChain adapter for SAP AI Core.
//
// Why this exists: SAP AI Core's gateway (which this app uses for all
// LLM access) does not expose Anthropic / OpenAI native function-
// calling. Tool calls have to ride on the prose channel. This adapter:
//
//   1. Subclasses BaseChatModel so LangChain, LangGraph, and
//      createReactAgent can drive it like any other chat model.
//   2. Delegates token streaming + buffered calls to the existing
//      src/lib/aicore/provider.ts (streamAI + callAI).
//   3. Translates LangChain's bound StructuredTool[] into a system-
//      prompt addendum that documents the JSON-fence protocol the
//      model already knows how to follow (matches what's in
//      src/lib/prompts/coach.ts).
//   4. On every model reply, parses out any ```action JSON envelope
//      and surfaces it back to LangChain as AIMessage.tool_calls.
//      The framework then runs the matching tool and feeds the
//      ToolMessage back into the next iteration of the agent loop.
//
// The adapter is intentionally minimal: no completion-model surface,
// no batching, no caching, no token usage reporting. It's a single
// chat surface that streams tokens and emits tool calls. That's what
// createReactAgent needs.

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

import { streamAI, callAI, type AIMessage as ProviderMessage } from "@/lib/aicore/provider";
import { tryExtractTaggedJson } from "@/lib/utils/jsonExtract";

interface SapAiCoreChatModelInput extends BaseChatModelParams {
  /** Resolved SAP AI Core deployment id (e.g. "anthropic--claude-4.6-sonnet").
   *  Pass undefined to use whichever model the provider's default points to. */
  model?: string;
  /** Default max output tokens per LLM call. The agent loop runs many
   *  short calls; 350 is the right size for a single coach reply.
   *  Override per call via the `options.maxTokens` runtime arg. */
  maxTokens?: number;
}

/**
 * LangChain ChatModel adapter for the SAP AI Core gateway.
 *
 * Inherits all the LangChain niceties (streamEvents, structured-output,
 * .pipe, etc.) without changing the underlying transport. Tool-calling
 * uses the same JSON-fence protocol the rest of the coach codebase
 * already speaks.
 */
export class SapAiCoreChatModel extends BaseChatModel<BaseChatModelCallOptions> {
  private readonly modelId: string | undefined;
  private readonly defaultMaxTokens: number;

  /** Tools currently bound via .bindTools(). Populated by the
   *  override below; consulted on every call to render the tool
   *  catalog into the system prompt and parse tool_calls back. */
  private boundTools: StructuredToolInterface[] = [];

  constructor(input: SapAiCoreChatModelInput = {}) {
    super(input);
    this.modelId = input.model;
    this.defaultMaxTokens = input.maxTokens ?? 350;
  }

  _llmType(): string {
    return "sap-aicore";
  }

  /**
   * LangChain's tool-binding hook. We don't talk a real function-
   * calling protocol on the wire — instead we capture the tool
   * definitions so we can describe them in the system prompt + parse
   * the model's JSON-fence reply back into a tool_calls array.
   *
   * Returning the same instance (cast) is fine because the binding is
   * scoped to a single agent run; the caller never reuses the
   * pre-binding model. createReactAgent builds a fresh executor with
   * the bound model on every invocation.
   */
  bindTools(
    tools: StructuredToolInterface[],
  ): Runnable<BaseLanguageModelInput, AIMessageChunk, BaseChatModelCallOptions> {
    const next = new SapAiCoreChatModel({
      model: this.modelId,
      maxTokens: this.defaultMaxTokens,
    });
    next.boundTools = tools;
    return next as unknown as Runnable<BaseLanguageModelInput, AIMessageChunk, BaseChatModelCallOptions>;
  }

  /**
   * Buffered (non-streaming) generation. createReactAgent uses this
   * path when a node doesn't request streaming. We still call
   * streamAI under the hood (the provider doesn't expose a separate
   * non-streaming endpoint) and surface the buffered text.
   */
  async _generate(
    messages: BaseMessage[],
    options: this["ParsedCallOptions"],
    runManager?: CallbackManagerForLLMRun,
  ): Promise<ChatResult> {
    const { systemPrompt, conversation } = renderMessages(messages, this.boundTools);
    const text = await callAI(conversation, systemPrompt, {
      model: this.modelId,
      maxTokens: this.defaultMaxTokens,
    });
    if (runManager) {
      // Surface the full text as a single token event so callbacks
      // that listen on on_chat_model_stream still see something.
      await runManager.handleLLMNewToken(text);
    }
    const aiMessage = parseAssistantMessage(text, this.boundTools);
    return {
      generations: [{ text: aiMessage.content as string, message: aiMessage }],
    };
  }

  /**
   * Streaming generation. LangChain's streamEvents will pump
   * on_chat_model_stream events out of this iterator. We accumulate
   * the full text alongside, then on the FINAL chunk, parse for tool
   * calls and attach them to the chunk's tool_call_chunks so
   * createReactAgent's ToolNode picks them up.
   */
  async *_streamResponseChunks(
    messages: BaseMessage[],
    options: this["ParsedCallOptions"],
    runManager?: CallbackManagerForLLMRun,
  ): AsyncGenerator<ChatGenerationChunk> {
    const { systemPrompt, conversation } = renderMessages(messages, this.boundTools);

    // The provider streams via a callback rather than an iterator;
    // bridge with a queue + a resolved-on-complete promise.
    const queue: Array<string | { kind: "done"; full: string } | { kind: "error"; message: string }> = [];
    let waiter: ((v: void) => void) | null = null;
    const wakeUp = () => {
      if (waiter) { waiter(); waiter = null; }
    };
    const streamPromise = streamAI(
      conversation,
      systemPrompt,
      (event) => {
        if (event.type === "token") {
          queue.push(event.data.text);
          wakeUp();
        } else if (event.type === "complete") {
          queue.push({ kind: "done", full: event.data.content });
          wakeUp();
        } else {
          queue.push({ kind: "error", message: event.data.message });
          wakeUp();
        }
      },
      { model: this.modelId, maxTokens: this.defaultMaxTokens },
    ).catch((e) => {
      queue.push({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      wakeUp();
    });

    let accumulated = "";
    while (true) {
      if (queue.length === 0) {
        await new Promise<void>((r) => { waiter = r; });
        continue;
      }
      const item = queue.shift()!;
      if (typeof item === "string") {
        accumulated += item;
        if (runManager) await runManager.handleLLMNewToken(item);
        // Yield prose tokens as they arrive. We deliberately strip
        // any inline ```action fence from the visible chunk so callers
        // streaming UI text don't see the raw JSON. The complete
        // version (with the fence) is what we parse for tool_calls
        // on the final chunk.
        yield new ChatGenerationChunkClass({
          text: stripActionFence(item),
          message: new AIMessageChunk({ content: stripActionFence(item) }),
        });
      } else if (item.kind === "done") {
        // Final chunk: parse the accumulated text for tool calls and
        // emit a chunk that carries tool_call_chunks. createReactAgent
        // / LangGraph's ToolNode reads these to dispatch tools.
        const finalText = accumulated || item.full;
        const aiMessage = parseAssistantMessage(finalText, this.boundTools);
        const toolCalls = aiMessage.tool_calls ?? [];
        const tool_call_chunks = toolCalls.map((tc, i) => ({
          name: tc.name,
          args: JSON.stringify(tc.args ?? {}),
          id: tc.id,
          index: i,
          type: "tool_call_chunk" as const,
        }));
        // Visible content of the final chunk should be empty so we
        // don't double-stream the prose; the prose has already been
        // yielded in earlier chunks above.
        yield new ChatGenerationChunkClass({
          text: "",
          message: new AIMessageChunk({
            content: "",
            tool_call_chunks,
          }),
        });
        break;
      } else {
        throw new Error(`SapAiCoreChatModel stream error: ${item.message}`);
      }
    }
    await streamPromise;
  }
}

// ─── Message rendering ──────────────────────────────────────────────────────

/**
 * Convert a LangChain BaseMessage[] into the (systemPrompt, conversation)
 * pair the provider expects.
 *
 * - LangChain SystemMessage(s) → concatenated into systemPrompt + the
 *   tool catalog rendered into the same prompt (since SAP AI Core has
 *   no native tool channel).
 * - HumanMessage / AIMessage → conversation entries verbatim.
 * - ToolMessage → rendered as a user-role "[TOOL_RESULT for <name>]"
 *   message so the model sees the tool's output before its next turn.
 *   We don't have a real "tool" role on this transport, but the
 *   bracketed marker gives the model a clear signal.
 */
function renderMessages(
  messages: BaseMessage[],
  tools: StructuredToolInterface[],
): { systemPrompt: string; conversation: ProviderMessage[] } {
  const systemParts: string[] = [];
  const conversation: ProviderMessage[] = [];

  for (const msg of messages) {
    const type = msg._getType();
    if (type === "system") {
      systemParts.push(stringifyContent(msg.content));
    } else if (type === "human") {
      conversation.push({ role: "user", content: stringifyContent(msg.content) });
    } else if (type === "ai") {
      const ai = msg as AIMessage;
      let text = stringifyContent(ai.content);
      // If a previous AI turn carried tool_calls but its content was
      // empty (because we stripped the fence on the final chunk), we
      // need to put the JSON envelope back when echoing the message
      // to the model — otherwise the model loses the context that it
      // already requested those tools. Render each tool call as the
      // same fenced JSON the model originally emitted.
      const toolCalls = ai.tool_calls ?? [];
      if (toolCalls.length > 0) {
        const fences = toolCalls
          .map((tc) => "```action\n" + JSON.stringify({ action: tc.name, params: tc.args }) + "\n```")
          .join("\n");
        text = text ? `${text}\n${fences}` : fences;
      }
      if (text) conversation.push({ role: "assistant", content: text });
    } else if (type === "tool") {
      const tm = msg as ToolMessage;
      const name = tm.name ?? "tool";
      const body = stringifyContent(tm.content);
      conversation.push({
        role: "user",
        content: `[TOOL_RESULT name=${name}]\n${body}`,
      });
    } else {
      // Unknown message type — best-effort fallback.
      conversation.push({ role: "user", content: stringifyContent(msg.content) });
    }
  }

  // Tool catalog appended to the system prompt so the model knows
  // exactly which tools exist + the JSON fence format. We keep this
  // succinct: name + description + Zod-derived JSON schema.
  if (tools.length > 0) {
    const catalog = tools.map((tool) => {
      const schema = tool.schema ? zodToJsonSchema(tool.schema as never, { target: "openApi3" }) : { type: "object" };
      return [
        `### ${tool.name}`,
        tool.description ? tool.description : "",
        "Parameters JSON schema:",
        "```json",
        JSON.stringify(schema, null, 2),
        "```",
      ].filter(Boolean).join("\n");
    }).join("\n\n");

    systemParts.push(
      [
        "TOOLS AVAILABLE",
        "When you decide to call a tool, end your reply with one or more fenced JSON blocks in this exact format:",
        "```action",
        '{"action": "<tool_name>", "params": {...}}',
        "```",
        "You may emit MULTIPLE action blocks in one reply (one per tool call). The system will execute each in order and feed the results back to you on the next turn so you can decide what to do next. If you have nothing left to do, reply with prose only — no action block — and the conversation ends.",
        "",
        "Each tool's parameters JSON schema is below. Validate your params against the schema before emitting.",
        "",
        catalog,
      ].join("\n"),
    );
  }

  return {
    systemPrompt: systemParts.join("\n\n"),
    conversation,
  };
}

function stringifyContent(content: BaseMessage["content"]): string {
  if (typeof content === "string") return content;
  // LangChain supports content blocks (image, text, etc.). The
  // provider only handles plain text; concatenate text blocks and
  // drop everything else.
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

// ─── Tool-call extraction ───────────────────────────────────────────────────

/**
 * Parse a model reply (full buffered text) into an AIMessage that
 * carries any extracted tool_calls. The model may emit MULTIPLE
 * ```action fenced JSON blocks in one reply — we pull them all out
 * and validate each name against the bound tools list. Unknown tool
 * names are dropped (the agent will just see no tool calls and
 * decide what to do).
 */
function parseAssistantMessage(
  text: string,
  tools: StructuredToolInterface[],
): AIMessage {
  const toolNames = new Set(tools.map((t) => t.name));
  const visible = stripActionFence(text).trim();

  // Find all ```action ...``` blocks. tryExtractTaggedJson only
  // extracts ONE; we need all of them. Use a manual regex sweep that
  // mirrors the same fence shape.
  const fenceRegex = /```action\s*([\s\S]*?)```/gi;
  const toolCalls: AIMessage["tool_calls"] = [];
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = fenceRegex.exec(text)) !== null) {
    const body = match[1].trim();
    if (!body) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      // Try the project's tolerant extractor as a fallback.
      const extracted = tryExtractTaggedJson("```action\n" + body + "\n```", "action");
      if (extracted.reason !== "ok" || extracted.object === null) continue;
      parsed = extracted.object;
    }
    if (!parsed || typeof parsed !== "object") continue;
    const obj = parsed as { action?: string; params?: unknown };
    if (typeof obj.action !== "string" || !toolNames.has(obj.action)) continue;
    toolCalls!.push({
      name: obj.action,
      args: (obj.params as Record<string, unknown>) ?? {},
      id: `call_${Date.now()}_${i++}`,
      type: "tool_call",
    });
  }

  return new AIMessage({
    content: visible,
    tool_calls: toolCalls,
  });
}

/** Strip every ```action ...``` block from the visible text. The
 *  tool-call payload is rendered as a card by the UI; we never want
 *  the user to see the raw JSON. */
function stripActionFence(s: string): string {
  return s.replace(/```action\s*[\s\S]*?```/gi, "").replace(/[ \t]+\n/g, "\n").trim();
}
