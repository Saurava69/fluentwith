"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils/cn";
import type { SessionTurn } from "@/types/session";

interface TranscriptPaneProps {
  turns: SessionTurn[];
  /** The currently-streaming assistant draft (rendered as a ghost bubble at the end). */
  draft?: string;
  /** Interim STT text from the user (rendered as a ghost user bubble). */
  interim?: string;
  /** Pre-stream waiting state: a request is in flight but no tokens have
   *  arrived yet. Without this, the user stares at an empty pane for the
   *  full server round-trip (often 3–5 s on the opening turn) wondering if
   *  the page is broken. We render a "thinking…" bubble during that gap. */
  thinking?: boolean;
}

export function TranscriptPane({ turns, draft, interim, thinking }: TranscriptPaneProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [turns.length, draft, interim, thinking]);

  const empty = turns.length === 0 && !draft && !interim && !thinking;

  return (
    <div
      ref={ref}
      className="flex h-full flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:p-5"
    >
      {empty && (
        <div className="m-auto max-w-sm text-center text-sm text-[var(--color-mute)]">
          Press the mic to start. Your partner will open the conversation.
        </div>
      )}

      {turns.map((t, i) => (
        <Bubble key={i} role={t.role} text={t.content} />
      ))}

      {/* Show the streaming bubble OR the thinking bubble - never both. Once
          the first token lands, `draft` is non-empty and we switch to the
          live stream. */}
      {draft ? (
        <Bubble role="assistant" text={draft} streaming />
      ) : thinking ? (
        <ThinkingBubble />
      ) : null}
      {interim && <Bubble role="user" text={interim} interim />}
    </div>
  );
}

function Bubble({
  role,
  text,
  streaming,
  interim,
}: {
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  interim?: boolean;
}) {
  const isUser = role === "user";
  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-4 py-2.5 text-[0.95rem] leading-relaxed",
          isUser
            ? "bg-[var(--color-ink)] text-[var(--color-paper)] rounded-br-sm"
            : "bg-[var(--color-paper-2)] text-[var(--color-ink)] rounded-bl-sm",
          interim && "opacity-60 italic",
          streaming && "ring-1 ring-[var(--color-coral)]/30",
        )}
      >
        {text}
        {streaming && <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-current align-middle" />}
      </div>
    </div>
  );
}

/** Three bouncing dots, styled to match the assistant bubble. Rendered only
 *  while a /api/chat request is in flight before the first token. */
function ThinkingBubble() {
  return (
    <div className="flex justify-start" aria-live="polite" aria-label="Partner is typing…">
      <div className="rounded-2xl rounded-bl-sm bg-[var(--color-paper-2)] px-4 py-3 text-[var(--color-ink)]">
        <span className="flex items-center gap-1">
          <Dot delay="0ms" />
          <Dot delay="150ms" />
          <Dot delay="300ms" />
        </span>
      </div>
    </div>
  );
}

function Dot({ delay }: { delay: string }) {
  return (
    <span
      className="inline-block h-2 w-2 animate-bounce rounded-full bg-[var(--color-mute)]"
      style={{ animationDelay: delay }}
    />
  );
}
