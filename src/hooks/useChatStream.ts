"use client";

import { useCallback, useRef, useState } from "react";
import type { ChatRequest } from "@/lib/schemas/chat";

interface StreamCallbacks {
  onToken?: (text: string) => void;
  onDone?: (full: string) => void;
  onError?: (message: string) => void;
}

interface UseChatStreamApi {
  isStreaming: boolean;
  /** The text accumulated so far during the current stream. Cleared on each new send. */
  draft: string;
  send: (req: ChatRequest, cbs?: StreamCallbacks) => Promise<string>;
  cancel: () => void;
}

/**
 * Consume the SSE protocol emitted by /api/chat:
 *   event: token  | data: {"text":"..."}
 *   event: done   | data: {"text":"<full>"}
 *   event: error  | data: {"message":"..."}
 */
export function useChatStream(): UseChatStreamApi {
  const [isStreaming, setIsStreaming] = useState(false);
  const [draft, setDraft] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  }, []);

  const send = useCallback(async (req: ChatRequest, cbs: StreamCallbacks = {}): Promise<string> => {
    cancel();
    const ac = new AbortController();
    abortRef.current = ac;
    setIsStreaming(true);
    setDraft("");

    let full = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => res.statusText);
        const msg = `Chat request failed: ${res.status} ${text}`;
        cbs.onError?.(msg);
        throw new Error(msg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Parse SSE frames separated by blank lines.
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          let evt = "message";
          let data = "";
          for (const line of frame.split("\n")) {
            if (line.startsWith("event:")) evt = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (!data) continue;

          let parsed: { text?: string; message?: string };
          try {
            parsed = JSON.parse(data);
          } catch {
            continue;
          }

          if (evt === "token" && parsed.text) {
            full += parsed.text;
            setDraft(full);
            cbs.onToken?.(parsed.text);
          } else if (evt === "done") {
            const finalText = parsed.text || full;
            full = finalText;
            setDraft(finalText);
            cbs.onDone?.(finalText);
          } else if (evt === "error") {
            cbs.onError?.(parsed.message || "Unknown error");
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        const msg = e instanceof Error ? e.message : String(e);
        cbs.onError?.(msg);
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
    return full;
  }, [cancel]);

  return { isStreaming, draft, send, cancel };
}
