// Composer — pinned to the bottom of the coach <main>. Auto-grows
// from 1 line up to 6 lines. Send button is coral; during a streaming
// reply it becomes a stop-icon button so the user can interrupt.
//
// Mic button (left of textarea): hold-to-talk. While held, records
// via the shared recorder hook; on release, posts to /api/transcribe
// and APPENDS the transcript to the current draft. The user can then
// edit + send normally. Reuses the same Groq-Whisper pipeline as
// practice mode.
//
// Empty-state suggested prompts ("Quiz me", "What should I work
// on?") render as horizontal chips above the textarea on first-ever
// session use. They're plain UX — clicking a chip just fills the
// textarea; the user still has to send.

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Square } from "lucide-react";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useTranscribe } from "@/hooks/useTranscribe";

interface Props {
  onSend: (text: string) => void;
  onStop?: () => void;
  /** True while a reply is streaming. Switches Send to Stop. */
  streaming: boolean;
  /** Show the empty-state suggested prompts. Caller decides this
   *  (true when the message list is genuinely empty AND we haven't
   *  yet sent anything). */
  showSuggestions?: boolean;
  /** Coach session id — forwarded to /api/transcribe as a correlation
   *  token (logs only). Falls back to a synthetic value when called
   *  before the first send has resolved a real id. */
  sessionId: string;
}

const SUGGESTED_PROMPTS = [
  "Quiz me on prepositions",
  "What should I work on?",
  "Save 'meticulous' as a flashcard",
];

export function Composer({ onSend, onStop, streaming, showSuggestions, sessionId }: Props) {
  const [draft, setDraft] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const recorder = useAudioRecorder();
  const { transcribe, isTranscribing, error: transcribeError } = useTranscribe();
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  // Auto-resize: grow up to ~6 lines, then scroll. Resets when the
  // textarea empties. We measure scrollHeight after every input.
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    const max = 6 * 24; // ~6 lines at 24px line-height
    ta.style.height = Math.min(ta.scrollHeight, max) + "px";
  }, [draft]);

  function send() {
    const text = draft.trim();
    if (!text || streaming) return;
    onSend(text);
    setDraft("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends; Shift+Enter inserts a newline (default behavior).
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
      return;
    }
    // Escape cancels a streaming reply if one is in progress.
    if (e.key === "Escape" && streaming && onStop) {
      e.preventDefault();
      onStop();
    }
  }

  // Hold-to-talk handlers. We deliberately gate state transitions on
  // recorder.recording rather than just our local flag so a missed
  // pointerup (window blur, modal) doesn't strand the recorder.
  async function startRecording() {
    if (recording || streaming || !recorder.supported) return;
    setMicError(null);
    try {
      await recorder.start();
      setRecording(true);
    } catch (e) {
      setMicError(e instanceof Error ? e.message : "Couldn't start mic");
    }
  }

  async function stopRecording() {
    if (!recording) return;
    setRecording(false);
    try {
      const clip = await recorder.stop();
      if (!clip) return;
      // Skip very short clips (<200ms) — usually accidental taps.
      if (clip.durationMs < 200) return;
      const transcript = await transcribe(clip.blob, sessionId, clip.mimeType);
      const trimmed = transcript.trim();
      if (!trimmed) return;
      // Append to the existing draft so the user can hold mic, dictate,
      // edit, and add more. Insert a space if there's already content.
      setDraft((prev) => (prev ? `${prev.trimEnd()} ${trimmed}` : trimmed));
      // Re-focus the textarea so the user can continue editing.
      taRef.current?.focus();
    } catch (e) {
      setMicError(e instanceof Error ? e.message : "Couldn't transcribe");
    }
  }

  // If the pointer leaves the button while held, treat as release.
  function cancelHold() {
    if (recording) void stopRecording();
  }

  const micBusy = recording || isTranscribing;
  const micDisabled = streaming || !recorder.supported;

  return (
    <div
      className="sticky bottom-0 -mx-4 mt-4 border-t border-[var(--color-line)] bg-[var(--color-paper)]/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
    >
      {showSuggestions && (
        <div className="mb-2 flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setDraft(p);
                taRef.current?.focus();
              }}
              className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs text-[var(--color-ink-2)] transition hover:border-[var(--color-ink-2)]"
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {(micError || transcribeError) && (
        <p className="mb-2 text-xs text-[var(--color-coral)]">
          {micError ?? transcribeError}
        </p>
      )}

      <div className="flex items-end gap-2">
        {/* Hold-to-talk mic button. Press to start, release to send to
            transcription. While transcribing, the button shows a soft
            pulse so the user understands it's still working. */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            void startRecording();
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            void stopRecording();
          }}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          disabled={micDisabled}
          aria-label={recording ? "Recording — release to send" : "Hold to dictate"}
          aria-pressed={recording}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border transition ${
            recording
              ? "border-[var(--color-coral)] bg-[var(--color-coral)] text-white"
              : isTranscribing
                ? "border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] animate-pulse"
                : "border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:border-[var(--color-ink-2)]"
          } disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <Mic className="h-4 w-4" strokeWidth={2} />
        </button>

        <textarea
          ref={taRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            recording
              ? "Listening… release to send"
              : isTranscribing
                ? "Transcribing…"
                : streaming
                  ? "Coach is replying — Esc to stop"
                  : "Ask the coach…"
          }
          rows={1}
          // 16px to prevent iOS Safari auto-zoom on focus.
          style={{ fontSize: 16, lineHeight: "24px" }}
          className="flex-1 resize-none rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3.5 py-2.5 text-[var(--color-ink)] placeholder:text-[var(--color-mute)] focus:border-[var(--color-ink-2)] focus:outline-none disabled:opacity-60"
          disabled={micBusy}
        />
        {streaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop reply"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] transition hover:bg-[var(--color-line)]"
          >
            <Square className="h-4 w-4" fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            onClick={send}
            disabled={!draft.trim() || micBusy}
            aria-label="Send message"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--color-coral)] text-white transition hover:opacity-90 disabled:opacity-40"
          >
            <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  );
}
