// Coach agent runtime.
//
// Glues the SapAiCoreChatModel adapter, the LangChain tool kit, and
// LangGraph's createReactAgent into a single streaming function the
// chat route calls per user turn.
//
// What the agent does:
//   1. Receives the system prompt + the recent conversation as
//      LangChain messages.
//   2. Calls Sonnet with the tool catalog. Streams the model's prose
//      tokens to the caller via the onToken hook.
//   3. If the model emits a ```action JSON envelope, the adapter
//      surfaces it as AIMessage.tool_calls. LangGraph's ToolNode
//      executes the matching tool (which side-effects via the
//      existing executeAction handlers) and feeds the result back
//      as a ToolMessage.
//   4. The model decides to either:
//        - emit more tool calls (loop continues)
//        - reply in prose (loop ends)
//   5. Iteration cap: 6 tool-call rounds, generous on output tokens.
//
// Tools surface their results to the UI via the hooks param — the
// chat route maps onToolStart → SSE "status" event and onToolEnd →
// SSE "action" event so existing card components render unchanged.

import { createReactAgent } from "@langchain/langgraph/prebuilt";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  type BaseMessage,
} from "@langchain/core/messages";

import { getCoachChatModel } from "@/lib/aicore/langchainAdapter";
import { pickCoachChatModel } from "@/lib/aicore/modelSelect";
import { buildCoachTools, type CoachToolHooks } from "./langchainTools";
import type { AIMessage as ProviderMessage } from "@/lib/aicore/provider";

export interface RunCoachArgs {
  userId: string;
  systemPrompt: string;
  /** Conversation window already shaped for the provider — we convert
   *  to LangChain message types here so callers don't need to know. */
  messages: ProviderMessage[];
  hooks: CoachToolHooks & {
    /** Per-token callback. Tokens are stripped of any inline action
     *  fence by the adapter so the caller can pass them straight to
     *  the SSE token event. */
    onToken: (text: string) => void;
  };
  /** Hard cap on agent iterations. Each iteration is one model call
   *  + (optionally) tool execution. 6 is generous for typical coach
   *  flows; the model usually answers in 1-3. */
  maxIterations?: number;
}

/**
 * Run one coach turn. Streams prose to args.hooks.onToken; runs tools
 * with side effects via the existing executeAction handlers; resolves
 * with the final assistant text once the agent stops emitting tools.
 */
export async function runCoachAgent(args: RunCoachArgs): Promise<{ finalText: string }> {
  const { userId, systemPrompt, messages, hooks, maxIterations = 6 } = args;

  const modelId = await pickCoachChatModel();
  // 350 output tokens per LLM call is enough for one coach reply or
  // one batch of tool-call envelopes. The agent loop runs N of these,
  // each capped, so total turn output stays bounded.
  //
  // getCoachChatModel picks the right adapter (SAP ↔ Google) based on
  // AI_PROVIDER. modelId is undefined on Google (modelSelect is
  // SAP-only, per modelSelect.ts); each adapter falls back to its
  // own env-driven default in that case.
  const llm = getCoachChatModel(modelId ?? undefined, 350);

  const tools = buildCoachTools(userId, hooks);

  const agent = createReactAgent({
    llm,
    tools,
    // System message appended via the messages array below; we don't
    // pass a stateModifier here because the adapter already handles
    // tool-protocol injection in its own renderMessages step.
  });

  const lcMessages: BaseMessage[] = [
    new SystemMessage(systemPrompt),
    ...messages.map((m) =>
      m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content),
    ),
  ];

  // Stream events so we can surface tokens AND tool lifecycle to the
  // SSE channel as they happen. streamEvents v2 is the canonical
  // LangChain streaming hook for graphs.
  const eventStream = agent.streamEvents(
    { messages: lcMessages },
    { version: "v2", recursionLimit: maxIterations * 2 + 2 },
  );

  let finalText = "";
  let firstStreamSeen = false;

  for await (const ev of eventStream) {
    if (ev.event === "on_chat_model_stream") {
      const chunk = ev.data?.chunk as { content?: unknown } | undefined;
      const text = stringifyContent(chunk?.content);
      if (text) {
        firstStreamSeen = true;
        hooks.onToken(text);
        finalText += text;
      }
    } else if (ev.event === "on_chat_model_end") {
      // If the model emitted a final prose-only reply (no tool calls),
      // its text is already in finalText via on_chat_model_stream.
      // We don't reset finalText here; it accumulates across
      // iterations and will reflect the latest non-tool reply.
    } else if (ev.event === "on_tool_start") {
      // Reset finalText on tool start — anything streamed before the
      // tool call was a transient "thinking out loud" line; the next
      // post-tool iteration will re-emit the actual reply. Without
      // this, finalText would concatenate every iteration's prose.
      finalText = "";
    }
    // We don't need to handle on_tool_end here; the tool's hooks.onToolEnd
    // (called from inside the tool func) already routes the result to
    // the SSE channel. LangChain's on_tool_end fires after that.
  }

  // Defensive: if the agent never streamed (very rare; would mean an
  // empty reply on every iteration), fall back to a sensible blank
  // string and let the route surface the "no reply" path.
  if (!firstStreamSeen) finalText = "";
  return { finalText: finalText.trim() };
}

function stringifyContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === "string") return block;
        if (block && typeof block === "object" && "type" in block) {
          const b = block as { type: string; text?: string };
          if (b.type === "text" && typeof b.text === "string") return b.text;
        }
        return "";
      })
      .join("");
  }
  return "";
}
