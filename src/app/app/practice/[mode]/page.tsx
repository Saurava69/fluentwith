"use client";

import { useEffect, useRef, useState, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Send, StopCircle, Loader2 } from "lucide-react";
import { MicButton } from "@/components/practice/MicButton";
import { TranscriptPane } from "@/components/practice/TranscriptPane";
import { LiveSignals } from "@/components/practice/LiveSignals";
import { MobileSignalBar } from "@/components/practice/MobileSignalBar";
import { BrowserSupportNotice } from "@/components/practice/BrowserSupportNotice";
import { VoiceDisclosureModal } from "@/components/practice/VoiceDisclosureModal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useSpeech } from "@/hooks/useSpeech";
import { useChatStream } from "@/hooks/useChatStream";
import { useTelemetry } from "@/hooks/useTelemetry";
import { useAudioMeter } from "@/hooks/useAudioMeter";
import { useAudioRecorder, type RecordedClip } from "@/hooks/useAudioRecorder";
import { useTranscribe } from "@/hooks/useTranscribe";
import { useMicShortcut, micShortcutLabel } from "@/hooks/useMicShortcut";
import { getMode, type Difficulty } from "@/lib/modes";
import type { SessionTurn } from "@/types/session";

interface PageProps {
  params: Promise<{ mode: string }>;
}

export default function PracticePage({ params }: PageProps) {
  const { mode: modeParam } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const difficulty = (search.get("difficulty") || "intermediate") as Difficulty;
  const mode = getMode(modeParam);

  const speech = useSpeech();
  const chat = useChatStream();
  const audio = useAudioMeter();
  const recorder = useAudioRecorder();
  const { transcribe, isTranscribing } = useTranscribe();
  const { telemetry, ingestSpeechSegment, ingestUserTurn, setMicOpen, reset } =
    useTelemetry();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [voiceDisclosureTrigger, setVoiceDisclosureTrigger] = useState(false);
  /** Editable buffer holding the current turn's transcript before Send.
   *  Filled by Whisper transcription on mic-stop; user can edit before
   *  hitting Send. */
  const [pendingTurn, setPendingTurn] = useState("");

  const sessionStartRef = useRef<number>(Date.now());
  const lastAssistantStartRef = useRef<number>(0);
  const turnsRef = useRef<SessionTurn[]>([]);
  turnsRef.current = turns;
  const userTurnIndexRef = useRef<number>(0);
  /** Timestamps from the most recently transcribed clip - used as the
   *  user-turn's startedAt/endedAt for telemetry/log correlation. */
  const lastClipTimingRef = useRef<{ startedAtMs: number; endedAtMs: number } | null>(null);

  // ── Elapsed timer ─────────────────────────────────────────────────────────
  useEffect(() => {
    const tick = () => setElapsedMs(Date.now() - sessionStartRef.current);
    const i = window.setInterval(tick, 500);
    return () => window.clearInterval(i);
  }, []);

  // ── Create the practice_session row, then trigger the AI's opening turn ──
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current || !mode) return;
    openedRef.current = true;
    void (async () => {
      try {
        // Optional ?wotd=word1,word2,word3 from the home Word-of-the-Day
        // card. We pass these to /api/sessions so the system prompt + the
        // deterministic opener can weave them in. Cap to 10 client-side
        // (the server caps too; defense in depth keeps the URL bounded).
        const wotdParam = search.get("wotd");
        const focusWords = wotdParam
          ? wotdParam.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 10)
          : undefined;
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: mode.id,
            difficulty,
            ...(focusWords && focusWords.length > 0 ? { focusWords } : {}),
          }),
        });
        if (!res.ok) throw new Error(`Couldn't start session (${res.status})`);
        const { id } = await res.json();
        setSessionId(id);
        sessionStartRef.current = Date.now();

        // Fetch the deterministic opener. This used to be a streaming
        // /api/chat call on a synthetic "Let's begin." user message -
        // 1-3 seconds of LLM latency for content that's now hardcoded
        // per mode. /opener returns text instantly and persists it as
        // the assistant's first turn so downstream /chat calls see it
        // in their sliding window.
        //
        // We pass:
        //   - the user's local hour and weekday so time-aware variants
        //     fire correctly (a Tokyo learner at midnight sees a
        //     night-themed line even though our server is in Singapore).
        //   - the variant ids we've shown this user recently for THIS
        //     mode, kept in localStorage. The server picks from
        //     unseen variants first, falling back when everything's
        //     been cycled. Result: 30+ openers per mode, rotating
        //     across sessions instead of feeling scripted.
        const recents = readRecentOpeners(mode.id);
        const now = new Date();
        const opener = await fetch(`/api/sessions/${id}/opener`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            hour: now.getHours(),
            weekday: now.getDay(),
            firstName: "", // will be wired from auth profile in a future pass
            recentlySeenIds: recents,
          }),
        });
        if (!opener.ok) throw new Error(`Couldn't fetch opener (${opener.status})`);
        const { text, id: openerId } = (await opener.json()) as {
          text: string;
          id: string | null;
        };
        // Track the variant we showed so we don't repeat it. Skip when
        // the server returned an existing message (no new variant id).
        if (openerId) recordRecentOpener(mode.id, openerId);

        const ts = performance.timeOrigin + performance.now();
        const openerTurn: SessionTurn = {
          role: "assistant",
          content: text,
          startedAt: ts,
          endedAt: ts,
        };
        setTurns((prev) => [...prev, openerTurn]);
        if (speech.supported.tts) {
          void speech.speak(text);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, difficulty]);

  // ── Audio meter starts ONLY when the user begins recording, stops when
  //    they stop or leave the page. The meter feeds VAD-derived telemetry
  //    (pauses, RMS std-dev, pitch). The meter shares the mic stream with
  //    the recorder via the refcounted shared-stream singleton.
  useEffect(() => {
    if (recorder.recording) {
      void audio.start({
        onSpeechEnd: (seg) => ingestSpeechSegment(seg),
      });
    } else {
      audio.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording]);

  useEffect(() => {
    const tearDown = () => {
      audio.stop();
      try { speech.cancelSpeak(); } catch { /* ignore */ }
      try { recorder.cancel(); } catch { /* ignore */ }
    };
    window.addEventListener("pagehide", tearDown);
    window.addEventListener("beforeunload", tearDown);
    return () => {
      window.removeEventListener("pagehide", tearDown);
      window.removeEventListener("beforeunload", tearDown);
      tearDown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMicOpen(recorder.recording);
  }, [recorder.recording, setMicOpen]);

  // ── Send the user's turn to /api/chat ──────────────────────────────────
  // Driven by the Send button (or ⌘/Ctrl+Enter on the textarea). The mic
  // toggle records audio; tapping mic-off transcribes the clip and fills
  // `pendingTurn`. Send reads `pendingTurn`, dispatches the turn, and
  // clears the buffer.
  function handleSendTurn() {
    if (!sessionId) return;
    const text = pendingTurn.trim();
    if (!text) return;
    const timing = lastClipTimingRef.current;
    const now = Date.now();
    const startedAt = timing?.startedAtMs ?? now - 1000;
    const endedAt = timing?.endedAtMs ?? now;
    const turn: SessionTurn = { role: "user", content: text, startedAt, endedAt };
    const idx = userTurnIndexRef.current++;
    ingestUserTurn(text, idx);
    setTurns((prev) => [...prev, turn]);
    setPendingTurn("");
    lastClipTimingRef.current = null;
    void runAssistantTurn(sessionId, text, startedAt, endedAt);
  }

  async function runAssistantTurn(
    sid: string,
    userMessage: string,
    startedAtMs?: number,
    endedAtMs?: number,
  ) {
    if (!mode) return;
    setError(null);
    lastAssistantStartRef.current = performance.timeOrigin + performance.now();

    try {
      const reply = await chat.send(
        {
          sessionId: sid,
          message: userMessage,
          startedAtMs: startedAtMs ? Math.round(startedAtMs) : undefined,
          endedAtMs: endedAtMs ? Math.round(endedAtMs) : undefined,
        },
        {
          onError: (msg) => setError(msg),
        },
      );
      if (!reply) return;

      const endedAt = performance.timeOrigin + performance.now();
      const assistantTurn: SessionTurn = {
        role: "assistant",
        content: reply,
        startedAt: lastAssistantStartRef.current,
        endedAt,
      };
      setTurns((prev) => [...prev, assistantTurn]);

      if (speech.supported.tts) {
        await speech.speak(reply);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  // ── Manual text submit (fallback for non-STT browsers) ───────────────────
  function handleTypedSubmit(text: string) {
    if (!sessionId) return;
    const now = Date.now();
    const turn: SessionTurn = {
      role: "user",
      content: text,
      startedAt: now - 1000,
      endedAt: now,
    };
    const idx = userTurnIndexRef.current++;
    ingestUserTurn(text, idx);
    setTurns((prev) => [...prev, turn]);
    void runAssistantTurn(sessionId, text, turn.startedAt, turn.endedAt);
  }

  // ── End session: POST /api/sessions/:id/end + navigate to report ────────
  async function endSession() {
    if (!sessionId || (turns.length === 0 && !chat.isStreaming)) {
      router.push("/");
      return;
    }
    if (!mode) return;
    setEnding(true);
    try { recorder.cancel(); } catch { /* ignore */ }
    speech.cancelSpeak();
    audio.stop();

    const durationSec = Math.round((Date.now() - sessionStartRef.current) / 1000);
    const telemetryPayload = {
      wpm: telemetry.wpm,
      fillers: telemetry.fillers,
      pauses: telemetry.intraTurnPauses.map((p) => ({ atMs: p.atMs, durationMs: p.durationMs })),
      durationSec,
      userSpeakingMs: Math.round(telemetry.speakingMs),
      voiceActivityRatio: telemetry.voiceActivityRatio,
      intraTurnPauseCount: telemetry.intraTurnPauses.length,
      pitchHz: telemetry.pitchHz,
      pitchStdDev: telemetry.pitchStdDev,
      rmsStdDev: telemetry.rmsStdDev,
      hedges: telemetry.hedges,
      repeatedWords: telemetry.repeatedWords,
      selfCorrections: telemetry.selfCorrections,
      vocabUniqueRatio: telemetry.vocabUniqueRatio,
      totalWords: telemetry.totalWords,
    };

    try {
      const res = await fetch(`/api/sessions/${sessionId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telemetry: telemetryPayload, durationSec }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `End-session failed (${res.status})`);
      }
      router.push(`/app/report/${sessionId}`);
    } catch (e) {
      console.error("Failed to end session", e);
      setError(e instanceof Error ? e.message : "Couldn't end session.");
      setEnding(false);
    }
  }

  void reset;

  const micState: "idle" | "listening" | "speaking" | "thinking" = speech.isSpeaking
    ? "speaking"
    : chat.isStreaming || isTranscribing
      ? "thinking"
      : recorder.recording
        ? "listening"
        : "idle";

  const onMicToggle = async () => {
    if (recorder.recording) {
      // Stop recording → transcribe → fill the textarea. The user reviews
      // and clicks Send when ready.
      const clip: RecordedClip | null = await recorder.stop();
      if (!clip) return;
      lastClipTimingRef.current = { startedAtMs: clip.startedAtMs, endedAtMs: clip.endedAtMs };
      try {
        const text = await transcribe(clip.blob, sessionId ?? "practice", clip.mimeType);
        if (text) {
          setPendingTurn((prev) => (prev ? `${prev} ${text}`.trim() : text));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Transcription failed.");
      }
    } else {
      resetError();
      // Show the voice-data-flow disclosure first (auto-skips if previously acknowledged).
      setVoiceDisclosureTrigger(true);
    }
  };
  const resetError = () => setError(null);

  // Keyboard shortcut: Cmd/Ctrl+Shift+M toggles the mic, mirroring the
  // button. Disabled while AI is speaking, the chat is streaming, a
  // transcription is in flight, or the voice-disclosure modal is open -
  // i.e. exactly the same conditions that disable the visible mic button,
  // so the shortcut never does something the button can't.
  //
  // MUST live above the `if (!mode)` early-return below - React's rules-
  // of-hooks require every render path to call the same hooks in the same
  // order. (Earlier this file had this hook call below the early-return,
  // which broke production builds with a rules-of-hooks lint error.)
  useMicShortcut({
    onToggle: () => void onMicToggle(),
    enabled:
      !!mode &&
      recorder.supported &&
      !speech.isSpeaking &&
      !chat.isStreaming &&
      !isTranscribing &&
      !voiceDisclosureTrigger,
  });

  if (!mode) {
    return (
      <div className="m-auto flex min-h-dvh items-center justify-center px-6">
        <div className="text-center">
          <p className="text-lg">Unknown mode.</p>
          <Button className="mt-4" onClick={() => router.push("/")}>
            Back home
          </Button>
        </div>
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-4 px-4 py-4 pt-14 sm:gap-5 sm:px-6 sm:py-6 sm:pt-16">
      {/* Header: focus mode hides the global nav, FocusExitButton provides
          the back affordance fixed top-left. We keep mode/difficulty
          badges + End-session button here for the session-critical
          actions only. */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Badge tone="coral" className="max-w-[12ch] truncate sm:max-w-none">{mode.label}</Badge>
          <Badge className="hidden sm:inline-flex">{difficulty}</Badge>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={endSession}
          disabled={ending}
          aria-label="End session"
          className="!px-3 sm:!px-4"
          title="End session"
        >
          {ending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <StopCircle className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">{ending ? "Ending…" : "End session"}</span>
        </Button>
      </header>

      {/* Mobile-only condensed signal bar above the chat. */}
      <MobileSignalBar
        telemetry={telemetry}
        elapsedMs={elapsedMs}
        difficulty={difficulty}
        currentRms={audio.lastFrame?.rms ?? 0}
      />

      <div className="grid flex-1 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1fr_300px]">
        <div className="flex min-h-[55vh] flex-col gap-3 sm:min-h-[60vh] sm:gap-4">
          <div className="flex-1">
            <TranscriptPane
              turns={turns}
              draft={chat.isStreaming ? chat.draft : undefined}
              // Two cases where the user is waiting on the server with nothing
              // visible yet:
              //   1. /api/sessions is still in flight (sessionId not set) and
              //      no turns exist - i.e. first paint of the page.
              //   2. /api/chat is in flight but no tokens have streamed yet
              //      (chat.isStreaming && !chat.draft) - typical 3–5s gap on
              //      the opening turn.
              // In both cases, render a "thinking…" bubble so the page never
              // looks dead.
              thinking={
                (!sessionId && turns.length === 0) ||
                (chat.isStreaming && !chat.draft)
              }
            />
          </div>

          <div className="flex flex-col items-stretch gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-3 sm:gap-4 sm:px-4 sm:py-5">
            {recorder.supported ? (
              <>
                <div className="flex flex-col items-center gap-1.5 sm:gap-2">
                  <MicButton state={micState} onToggle={() => void onMicToggle()} />
                  {/* Small shortcut hint. Hidden on touch-only devices via
                     the @media hover query - the chip is meaningless on a
                     phone. Hidden when the AI is speaking / thinking, so
                     it doesn't promise something the disabled button can't
                     do. */}
                  {!speech.isSpeaking && !chat.isStreaming && !isTranscribing && (
                    <ShortcutHint />
                  )}
                </div>

                {/* Editable turn buffer. The mic records audio; on stop we
                    transcribe via Whisper and append the text here. The
                    user reviews/edits and clicks Send when ready. */}
                <div className="flex flex-col gap-2 rounded-xl bg-[var(--color-paper-2)] p-3">
                  <div className="flex items-center justify-end gap-2">
                    {pendingTurn && (
                      <button
                        type="button"
                        onClick={() => setPendingTurn("")}
                        className="text-xs text-[var(--color-mute)] hover:text-[var(--color-bad)]"
                        disabled={chat.isStreaming || speech.isSpeaking}
                      >
                        Clear
                      </button>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleSendTurn}
                      disabled={!pendingTurn.trim() || chat.isStreaming || speech.isSpeaking || isTranscribing}
                      title="Send (⌘/Ctrl+Enter)"
                    >
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </div>
                  <textarea
                    value={pendingTurn}
                    onChange={(e) => setPendingTurn(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        handleSendTurn();
                      }
                    }}
                    placeholder={
                      recorder.recording
                        ? "Listening…"
                        : isTranscribing
                          ? "Transcribing…"
                          : "Click the mic, or type."
                    }
                    rows={3}
                    className="w-full resize-y rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm leading-relaxed focus:border-[var(--color-ink)] focus:outline-none disabled:opacity-50"
                    disabled={chat.isStreaming || speech.isSpeaking}
                  />
                </div>
              </>
            ) : (
              <BrowserSupportNotice onSubmit={handleTypedSubmit} disabled={chat.isStreaming || speech.isSpeaking} />
            )}
            {error && (
              <div className="rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-4 py-2 text-sm text-[var(--color-bad)]">
                {error}
              </div>
            )}
          </div>
        </div>

        <aside className="hidden lg:sticky lg:top-6 lg:block lg:self-start">
          <LiveSignals
            telemetry={telemetry}
            elapsedMs={elapsedMs}
            difficulty={difficulty}
            currentRms={audio.lastFrame?.rms ?? 0}
          />
        </aside>
      </div>

      <VoiceDisclosureModal
        triggerOpen={voiceDisclosureTrigger}
        onAcknowledge={() => {
          setVoiceDisclosureTrigger(false);
          void recorder.start().catch((e) => {
            setError(e instanceof Error ? e.message : "Couldn't start recording.");
          });
        }}
        onCancel={() => setVoiceDisclosureTrigger(false)}
      />
    </main>
  );
}

/**
 * Tiny "press X to toggle mic" hint. SSR-safe: renders the cross-platform
 * label first, swaps to the mac glyph after hydration if applicable.
 * Hidden on touch-only devices via the `@media (hover: hover)` rule -
 * the keyboard shortcut is meaningless on a phone.
 */
function ShortcutHint() {
  const [label, setLabel] = useState("Ctrl+Shift+M");
  useEffect(() => setLabel(micShortcutLabel()), []);
  return (
    <span className="hidden items-center gap-1 text-[10px] text-[var(--color-mute)] [@media(hover:hover)]:inline-flex">
      <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[10px]">
        {label}
      </kbd>
      <span>to toggle</span>
    </span>
  );
}

// ─── Recent-opener tracking ─────────────────────────────────────────────
//
// localStorage-backed cache of the last N opener variant ids the user
// has seen, scoped per mode. The /api/sessions/[id]/opener route uses
// this list to avoid showing the same opener twice in a row.
//
// Per-user separation isn't needed at this level - localStorage is
// already per-browser-profile, and a shared device case is rare enough
// that "Bob saw the same opener Alice saw last week" doesn't matter.
//
// The list is bounded at RECENTS_MAX entries to keep storage tiny and
// to ensure we eventually re-show variants after the pool's been
// cycled (otherwise after enough sessions every variant would be
// "recent" and the dedup would have nothing to filter on).

const RECENTS_MAX = 12;
const RECENTS_KEY = (mode: string) => `english-practice:opener-recents:${mode}`;

function readRecentOpeners(mode: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY(mode));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === "string").slice(0, RECENTS_MAX);
  } catch {
    return [];
  }
}

function recordRecentOpener(mode: string, id: string): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readRecentOpeners(mode);
    // Push to front, dedupe, cap.
    const next = [id, ...existing.filter((x) => x !== id)].slice(0, RECENTS_MAX);
    window.localStorage.setItem(RECENTS_KEY(mode), JSON.stringify(next));
  } catch {
    // localStorage full / disabled - skip silently. Worst case we'll
    // occasionally show the same opener twice in a row, which is fine.
  }
}
