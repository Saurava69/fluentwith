"use client";

// CoachClient — the chat surface. Manages:
//   - message list state (seeded from initialTurns + appended live)
//   - SSE streaming via fetch + reader
//   - action card mounting (parses the streamed `action` event)
//   - the deterministic opener (when initialTurns is empty)
//   - auto-advance after get_data (an empty user turn so the coach
//     reads the injected system message and replies)
//   - the threads drawer (mounted via CoachHeader's hamburger)
//
// Every chat POST includes the active threadId. The page wraps this
// in <main className="coach-surface ...">. Our scoped CSS (coach.css)
// sets --coach-accent inside .coach-surface.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CoachHeader } from "@/components/coach/CoachHeader";
import { AssistantMessage } from "@/components/coach/AssistantMessage";
import { UserMessage } from "@/components/coach/UserMessage";
import { ThinkingDots } from "@/components/coach/ThinkingDots";
import { Composer } from "@/components/coach/Composer";
import { ThreadsDrawer, type ThreadSummary } from "@/components/coach/ThreadsDrawer";
import { QuizCard } from "@/components/coach/cards/QuizCard";
import { QuizUnsuitableCard } from "@/components/coach/cards/QuizUnsuitableCard";
import { FlashcardCard } from "@/components/coach/cards/FlashcardCard";
import { FlashcardsBatchCard } from "@/components/coach/cards/FlashcardsBatchCard";
import { DrillScheduledCard } from "@/components/coach/cards/DrillScheduledCard";
import { GoalUpdateCard } from "@/components/coach/cards/GoalUpdateCard";
import { ProgressSummaryCard } from "@/components/coach/cards/ProgressSummaryCard";
import type { CoachToolCall } from "@/lib/db/schema/sessions";

interface InitialTurn {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  toolCalls: CoachToolCall[] | null;
  position: number;
}

interface Props {
  /** Active thread id. Sent on every chat POST. */
  threadId: string;
  /** Active thread's persisted title. May be null until the auto-titler
   *  runs (after the first user→assistant exchange). */
  threadTitle: string | null;
  firstName: string | null;
  initialTurns: InitialTurn[];
  /** Server-rendered list of the user's non-deleted threads (newest
   *  first). The drawer takes this as initial state and refreshes on
   *  open. */
  initialThreads: ThreadSummary[];
  lastActivityIso: string | null;
  streakDays: number;
  dueReviewCount: number;
  /** Onboarding values surfaced in the settings sheet. The coach
   *  itself reads these server-side per-turn — these props only feed
   *  the editable UI. */
  primaryGoal: string | null;
  nativeLanguage: string | null;
  defaultDifficulty: "beginner" | "intermediate" | "advanced";
}

interface DisplayTurn {
  /** Server id when persisted; "draft-<n>" for the streaming reply
   *  before the server confirms. */
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls: CoachToolCall[] | null;
}

export function CoachClient({
  threadId,
  threadTitle,
  firstName,
  initialTurns,
  initialThreads,
  lastActivityIso,
  streakDays,
  dueReviewCount,
  primaryGoal,
  nativeLanguage,
  defaultDifficulty,
}: Props) {
  // Filter out system rows from the visible list (they're injections
  // for the model, not for the user). Map to the display shape.
  const seedFromTurns = (rows: InitialTurn[]): DisplayTurn[] =>
    rows
      .filter((t) => t.role !== "system")
      .map((t) => ({
        id: t.id,
        role: t.role as "user" | "assistant",
        content: stripFenceForDisplay(t.content),
        toolCalls: t.toolCalls,
      }));

  const [turns, setTurns] = useState<DisplayTurn[]>(() => seedFromTurns(initialTurns));
  const [draft, setDraft] = useState<string>(""); // assistant draft mid-stream
  const [streaming, setStreaming] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Status pill — shows what the agent is currently doing between
  // iterations ("Looking up your saved words…"). Cleared on the next
  // on_token, on_action, or on_done.
  const [status, setStatus] = useState<{ tool: string; label: string } | null>(null);
  // Seed the threads list from the server. The drawer refreshes on
  // open and after every send.
  const [threads, setThreads] = useState<ThreadSummary[]>(initialThreads);
  const abortRef = useRef<AbortController | null>(null);
  const scrollAnchorRef = useRef<HTMLDivElement>(null);
  // Cards that have completed during the current agent run. Kept in
  // a ref (not state) because we batch-promote them onto the
  // assistant turn at on_done; storing them in `turns` directly
  // before the turn is finalized would force a partial assistant
  // turn render that the on_done handler would have to reconcile.
  const inFlightCardsRef = useRef<CoachToolCall[]>([]);
  const router = useRouter();

  // When the user switches threads (URL change), the parent re-mounts
  // this component with new initialTurns, so this effect re-seeds
  // local state. Without it, switching threads would keep showing the
  // old conversation until the next message.
  useEffect(() => {
    setTurns(seedFromTurns(initialTurns));
    setDraft("");
    setStreaming(false);
    setThinking(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  // Refresh the drawer's threads list. Cheap (one GET); called on
  // drawer open and a few seconds after sends so the auto-generated
  // title and the most-recent-message preview catch up.
  async function refreshThreads() {
    try {
      const res = await fetch("/api/coach/threads");
      if (!res.ok) return;
      const data = (await res.json()) as { threads: ThreadSummary[] };
      setThreads(data.threads);
    } catch {
      // soft fail — drawer keeps showing what it had
    }
  }

  // First-ever-visit deterministic opener — only on a brand-new thread.
  const showOpener = turns.length === 0;

  // Scroll to bottom whenever turns or draft change.
  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, draft, thinking]);

  /** Send a user message + open the SSE connection. */
  async function send(text: string, opts?: { silent?: boolean }) {
    if (streaming) return;

    // Add the user turn locally (unless silent — used by auto-advance
    // after a get_data injection, where we don't want a visible empty
    // user bubble).
    if (!opts?.silent) {
      setTurns((t) => [...t, {
        id: `local-${Date.now()}`,
        role: "user",
        content: text,
        toolCalls: null,
      }]);
    }

    setDraft("");
    setStreaming(true);
    setThinking(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId, message: text }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        setThinking(false);
        setStreaming(false);
        // Surface a soft error message inline.
        setTurns((t) => [...t, {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: "Something went wrong reaching the coach. Try again in a moment.",
          toolCalls: null,
        }]);
        return;
      }
      await readSse(res.body, {
        onToken: (chunk) => {
          setThinking(false);
          // Status pill is for inter-iteration moments only; clear
          // it the moment new tokens arrive so the user sees prose,
          // not a stale "looking up..." line.
          setStatus(null);
          setDraft((d) => d + chunk);
        },
        onStatus: ({ tool, label }) => {
          // The model has paused prose to call a tool. Show a
          // status pill while the tool runs. The next on_token (or
          // on_action, depending on order) will clear this.
          setThinking(false);
          setStatus({ tool, label });
        },
        onAction: ({ toolCall }) => {
          // A tool just completed. Append its card to the in-flight
          // accumulator; the assistant turn we promote on `done`
          // will carry every card from this turn. We DON'T promote
          // a turn yet — the agent may still emit more prose.
          setStatus(null);
          inFlightCardsRef.current.push(toolCall);
          // For get_data, the agent loop already auto-feeds the
          // result back in-process; no client-side auto-advance
          // needed (that path was for the pre-agent codepath).
        },
        onDone: ({ text, messageId }) => {
          // Promote the accumulated draft + the tool cards into a
          // single assistant turn. messageId from the server is the
          // canonical id (lets set_goal confirm route work).
          const cleaned = stripFenceForDisplay(text);
          setDraft("");
          setStatus(null);
          const cards = inFlightCardsRef.current.slice();
          inFlightCardsRef.current = [];
          if (!cleaned && cards.length === 0) return;
          setTurns((t) => [...t, {
            id: messageId ?? `stream-${Date.now()}`,
            role: "assistant",
            content: cleaned,
            toolCalls: cards.length > 0 ? cards : null,
          }]);
        },
        onError: (msg) => {
          console.error("[coach SSE] error:", msg);
        },
      });
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") {
        // User clicked Stop — fine.
      } else {
        console.error("[coach] send failed:", e);
      }
    } finally {
      setStreaming(false);
      setThinking(false);
      abortRef.current = null;
      // Refresh the drawer ~3s after the stream completes — gives the
      // server-side fire-and-forget titler time to land.
      setTimeout(() => { void refreshThreads(); }, 3000);
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  // Send-back-quiz-result hook: a user turn that posts the score.
  function sendQuizResult(text: string) {
    void send(text);
  }

  // Drawer actions — exposed to ThreadsDrawer.
  async function handleNewThread() {
    try {
      const res = await fetch("/api/coach/threads", { method: "POST" });
      if (!res.ok) return;
      const data = (await res.json()) as { thread: { id: string } };
      setDrawerOpen(false);
      router.push(`/app/coach/${data.thread.id}`);
    } catch (e) {
      console.error("[coach] new thread failed:", e);
    }
  }

  async function handleRenameThread(id: string, title: string) {
    try {
      const res = await fetch(`/api/coach/threads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) return;
      // Optimistic local update so the drawer reflects immediately.
      setThreads((ts) => ts.map((t) => t.id === id ? { ...t, title } : t));
    } catch (e) {
      console.error("[coach] rename failed:", e);
    }
  }

  async function handleDeleteThread(id: string) {
    if (!window.confirm("Delete this conversation? This can't be undone.")) return;
    try {
      const res = await fetch(`/api/coach/threads/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      // Optimistic remove from local state.
      const remaining = threads.filter((t) => t.id !== id);
      setThreads(remaining);
      // If we just deleted the active thread, route into a sibling
      // (or /app/coach which will pick or create one).
      if (id === threadId) {
        const next = remaining[0]?.id;
        setDrawerOpen(false);
        router.push(next ? `/app/coach/${next}` : "/app/coach");
      }
    } catch (e) {
      console.error("[coach] delete failed:", e);
    }
  }

  return (
    <>
      <CoachHeader
        title={threadTitle}
        lastActivityIso={lastActivityIso}
        streakDays={streakDays}
        dueReviewCount={dueReviewCount}
        primaryGoal={primaryGoal}
        nativeLanguage={nativeLanguage}
        defaultDifficulty={defaultDifficulty}
        onOpenDrawer={() => {
          setDrawerOpen(true);
          void refreshThreads();
        }}
      />

      {/* Message list. Generous vertical rhythm between turns. */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Coach conversation"
        className="flex flex-1 flex-col gap-6 py-4"
      >
        {showOpener && (
          <AssistantMessage
            text={
              firstName
                ? `Hey ${firstName}! I'm your FluentWith coach. I can quiz you, save flashcards, queue drills, and walk through your progress. What do you want to work on?`
                : `Hi! I'm your FluentWith coach. I can quiz you, save flashcards, queue drills, and walk through your progress. What do you want to work on?`
            }
          />
        )}

        {turns.map((t) =>
          t.role === "user" ? (
            <UserMessage key={t.id} text={t.content} />
          ) : (
            <AssistantMessage key={t.id} text={t.content}>
              {renderActionCards(t, sendQuizResult)}
            </AssistantMessage>
          ),
        )}

        {/* Pre-stream "thinking" — only shown while we're between
            request-fired and first-token-arrived. */}
        {thinking && draft === "" && streaming && !status && (
          <AssistantMessage text="">
            <ThinkingDots />
          </AssistantMessage>
        )}

        {/* Live streaming draft. */}
        {streaming && draft !== "" && (
          <AssistantMessage text={stripFenceForDisplay(draft)} streaming />
        )}

        {/* Status pill — the agent paused prose to run a tool. The
            label is set by the server; we show it as a muted line
            with the same visual rhythm as the thinking dots. */}
        {streaming && status && (
          <div className="flex items-center gap-2 pl-4 text-sm text-[var(--color-mute)]">
            <span
              aria-hidden
              className="h-1.5 w-1.5 animate-pulse rounded-full"
              style={{ backgroundColor: "var(--coach-accent)" }}
            />
            {status.label}
          </div>
        )}

        <div ref={scrollAnchorRef} />
      </div>

      <Composer
        onSend={(text) => send(text)}
        onStop={stop}
        streaming={streaming}
        showSuggestions={turns.length === 0 && !streaming}
        sessionId={threadId}
      />

      <ThreadsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        threads={threads}
        activeThreadId={threadId}
        onNewThread={handleNewThread}
        onSelectThread={(id) => {
          setDrawerOpen(false);
          router.push(`/app/coach/${id}`);
        }}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
      />
    </>
  );
}

// ─── SSE reader ──────────────────────────────────────────────────────────────

interface SseHandlers {
  onToken: (chunk: string) => void;
  onStatus: (payload: { tool: string; label: string }) => void;
  onDone: (payload: { text: string; messageId: string | null }) => void;
  onAction: (payload: { messageId: string | null; toolCall: CoachToolCall }) => void;
  onError: (msg: string) => void;
}

async function readSse(
  body: ReadableStream<Uint8Array>,
  h: SseHandlers,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    // SSE frames are separated by a blank line.
    let idx = buf.indexOf("\n\n");
    while (idx >= 0) {
      const frame = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      idx = buf.indexOf("\n\n");
      const ev = parseSseFrame(frame);
      if (!ev) continue;
      if (ev.event === "token") {
        h.onToken(ev.data.text ?? "");
      } else if (ev.event === "status") {
        h.onStatus({
          tool: String(ev.data.tool ?? ""),
          label: String(ev.data.label ?? ""),
        });
      } else if (ev.event === "done") {
        h.onDone({
          text: ev.data.text ?? "",
          messageId: (ev.data.messageId as string | null | undefined) ?? null,
        });
      } else if (ev.event === "action") {
        h.onAction(ev.data as { messageId: string | null; toolCall: CoachToolCall });
      } else if (ev.event === "error") {
        h.onError(ev.data.message ?? "stream error");
      }
      // event: system is informational; the server already persisted
      // the system row and the agent will see it on its next turn
      // (or has already, since the agent loop runs in-process).
    }
  }
}

function parseSseFrame(frame: string): { event: string; data: { text?: string; tool?: string; label?: string; message?: string; messageId?: string | null; toolCall?: CoachToolCall } } | null {
  let event = "message";
  let dataStr = "";
  for (const line of frame.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
  }
  if (!dataStr) return null;
  try {
    return { event, data: JSON.parse(dataStr) };
  } catch {
    return null;
  }
}

// ─── Card rendering ──────────────────────────────────────────────────────────

function renderActionCards(turn: DisplayTurn, onSendResult: (text: string) => void): React.ReactNode {
  const calls = turn.toolCalls;
  if (!calls || calls.length === 0) return null;
  return calls.map((tc, i) => {
    switch (tc.action) {
      case "create_quiz": {
        // Two possible result shapes:
        //   1. { quiz: { questions: [...] } }     — render <QuizCard>.
        //   2. { unsuitable: true, reason }       — the topic doesn't
        //      work as multi-choice (e.g. "interview questions").
        //      Render the redirect card instead of an empty quiz.
        const r = tc.result as
          | { quiz?: { questions: Array<{ prompt: string; options: string[]; correctIndex: number; explanation: string }> }; unsuitable?: boolean; reason?: string }
          | undefined;
        const params = tc.params as { topic?: string };
        if (r?.unsuitable && r.reason) {
          return (
            <QuizUnsuitableCard
              key={i}
              topic={params.topic ?? "this topic"}
              reason={r.reason}
            />
          );
        }
        if (!r?.quiz) return null;
        return (
          <QuizCard
            key={i}
            questions={r.quiz.questions}
            topic={params.topic}
            onSendResult={onSendResult}
          />
        );
      }
      case "save_flashcard": {
        const r = tc.result as { word: string; definition: string; example?: string; partOfSpeech?: string; ipa?: string } | undefined;
        if (!r) return null;
        return (
          <FlashcardCard
            key={i}
            word={r.word}
            definition={r.definition}
            example={r.example}
            partOfSpeech={r.partOfSpeech}
            ipa={r.ipa}
          />
        );
      }
      case "save_flashcards": {
        const r = tc.result as {
          saved: { word: string; definition: string; example?: string; partOfSpeech?: string; ipa?: string }[];
          skipped: { word: string; reason: "already-saved" | "error" }[];
        } | undefined;
        if (!r) return null;
        return (
          <FlashcardsBatchCard
            key={i}
            saved={r.saved}
            skipped={r.skipped}
          />
        );
      }
      case "schedule_drill": {
        const params = tc.params as { type: string; ruleKey?: string };
        const r = tc.result as {
          ruleKey?: string | null;
          ruleDescription?: string | null;
          generatedType?: string | null;
          empty?: boolean;
          reason?: string;
          error?: string;
        } | undefined;
        return (
          <DrillScheduledCard
            key={i}
            type={params.type}
            generatedType={r?.generatedType ?? null}
            ruleKey={r?.ruleKey ?? params.ruleKey ?? null}
            ruleDescription={r?.ruleDescription ?? null}
            empty={r?.empty}
            emptyReason={r?.reason ?? null}
          />
        );
      }
      case "set_goal": {
        const r = tc.result as { oldGoal?: string | null; newGoal?: string } | undefined;
        const params = tc.params as { goal?: string };
        if (!r?.newGoal && !params.goal) return null;
        return (
          <GoalUpdateCard
            key={i}
            messageId={turn.id}
            oldGoal={r?.oldGoal ?? null}
            newGoal={r?.newGoal ?? params.goal ?? ""}
            alreadyConfirmed={!!tc.confirmedAt}
          />
        );
      }
      case "summarize_progress": {
        const r = tc.result as { text: string; topPatterns: { ruleKey: string; category: string; count: number }[] } | undefined;
        if (!r) return null;
        return (
          <ProgressSummaryCard
            key={i}
            text={r.text}
            topPatterns={r.topPatterns}
          />
        );
      }
      case "get_data":
        // Invisible to the user — the data was injected as a system
        // message and the coach reads it on the next turn.
        return null;
      default:
        return null;
    }
  });
}

/** Strip the ```action JSON envelope from text shown to the user. */
function stripFenceForDisplay(s: string): string {
  return s
    .replace(/```action\s*[\s\S]*?```\s*$/i, "")
    .replace(/```action\s*[\s\S]*?```/i, "")
    .trim();
}
