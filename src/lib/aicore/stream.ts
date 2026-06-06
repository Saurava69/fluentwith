// Wrap streamAI() into a ReadableStream emitting our own SSE protocol so
// /api/chat can return it directly from a Route Handler.
//
//   event: token  | data: {"text":"..."}
//   event: done   | data: {"text":"<full reply>"}
//   event: error  | data: {"message":"..."}
//
// Optional `onComplete(fullText)` callback fires once the assistant has
// finished streaming — used by /api/chat to persist the assistant message.

import { streamAI, type AIMessage, type StreamOptions } from "./provider";

export interface ReadableStreamOptions extends StreamOptions {
  onComplete?: (fullText: string) => Promise<void> | void;
}

export function streamAIToReadableStream(
  messages: AIMessage[],
  systemPrompt: string,
  opts: ReadableStreamOptions = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const { onComplete, ...streamOpts } = opts;

  return new ReadableStream({
    async start(controller) {
      let accumulated = "";

      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        await streamAI(
          messages,
          systemPrompt,
          (event) => {
            if (event.type === "token") {
              accumulated += event.data.text;
              send("token", { text: event.data.text });
            } else if (event.type === "complete") {
              const finalText = event.data.content || accumulated;
              accumulated = finalText;
              send("done", { text: finalText });
            } else {
              send("error", { message: event.data.message });
            }
          },
          streamOpts,
        );
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        send("error", { message });
      } finally {
        // Fire the post-stream side effect (persist assistant message, etc.)
        // before closing the controller. Errors here are swallowed so the
        // stream still terminates cleanly for the client.
        if (onComplete && accumulated) {
          try {
            await onComplete(accumulated);
          } catch (e) {
            console.error("[stream] onComplete failed", e);
          }
        }
        controller.close();
      }
    },
  });
}
