"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Flame, History, Mic, Sparkles, Square, X, Loader2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useTranscribe } from "@/hooks/useTranscribe";
import { useMicShortcut } from "@/hooks/useMicShortcut";
import type { ExercisePayload } from "@/lib/db/schema/exercises";

interface ExerciseRow {
  id: string;
  type: "fill_blank" | "rewrite" | "minimal_pair" | "scenario_prompt" | "shadowing" | "vocab_swap";
  prompt: string;
  payload: ExercisePayload;
  difficulty: "beginner" | "intermediate" | "advanced";
  targetRuleKeys: string[];
  status: "queued" | "active" | "completed" | "dismissed";
  createdAt: string;
}

interface Streak {
  current: number;
  longest: number;
}

export default function DrillsPage() {
  const [list, setList] = useState<ExerciseRow[] | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    try {
      const [exRes, stRes] = await Promise.all([
        fetch("/api/me/exercises"),
        fetch("/api/me/streak"),
      ]);
      const exData = await exRes.json();
      const stData = await stRes.json();
      setList(exData.exercises ?? []);
      setStreak({ current: stData.current ?? 0, longest: stData.longest ?? 0 });
    } catch {
      setList([]);
      setStreak({ current: 0, longest: 0 });
    }
  }

  async function dismiss(id: string) {
    try {
      await fetch(`/api/exercises/${id}/dismiss`, { method: "POST" });
    } catch {
      /* ignore - reload refreshes state */
    }
    void load();
  }

  const today = list?.find((ex) => ex.status === "queued") ?? null;
  const rest = list?.filter((ex) => ex.id !== today?.id) ?? [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/app" className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Home</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Drills</h1>
        <div className="flex items-center gap-2">
          {streak && streak.current > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[var(--color-coral-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-coral)]"
              title={`Longest: ${streak.longest} day${streak.longest === 1 ? "" : "s"}`}
            >
              <Flame className="h-3.5 w-3.5" /> {streak.current}
            </span>
          )}
          <Link
            href="/app/drills/history"
            aria-label="Drill history"
            title="Drill history"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-2.5 py-1 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
          >
            <History className="h-3.5 w-3.5" /> <span className="hidden sm:inline">History</span>
          </Link>
        </div>
      </header>

      {list === null ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : list.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-10 text-center">
            <Sparkles className="h-6 w-6 text-[var(--color-mute)]" />
            <p className="text-base font-medium">No drills queued yet.</p>
            <p className="max-w-sm text-sm text-[var(--color-mute)]">
              Drills appear after we spot a recurring pattern across your sessions. Practice 2–3 times this week and yours will land here.
            </p>
            <Link href="/app" className="text-sm font-medium underline">
              Start a session
            </Link>
          </CardBody>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {today && (
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-coral)]">
                Today&apos;s drill
              </h2>
              <ExerciseCard
                exercise={today}
                isActive={activeId === today.id}
                onOpen={() => setActiveId(today.id)}
                onClose={() => {
                  setActiveId(null);
                  void load();
                }}
                onDismiss={() => dismiss(today.id)}
                highlighted
              />
            </section>
          )}

          {rest.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
                Up next
              </h2>
              <div className="flex flex-col gap-3">
                {rest.map((ex) => (
                  <ExerciseCard
                    key={ex.id}
                    exercise={ex}
                    isActive={activeId === ex.id}
                    onOpen={() => setActiveId(ex.id)}
                    onClose={() => {
                      setActiveId(null);
                      void load();
                    }}
                    onDismiss={() => dismiss(ex.id)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}

function ExerciseCard({
  exercise,
  isActive,
  onOpen,
  onClose,
  onDismiss,
  highlighted,
}: {
  exercise: ExerciseRow;
  isActive: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDismiss: () => void;
  highlighted?: boolean;
}) {
  return (
    <Card className={highlighted ? "ring-2 ring-[var(--color-coral)]/30" : undefined}>
      <CardBody className="flex flex-col gap-3 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="coral">{exercise.type.replace("_", " ")}</Badge>
          <Badge>{exercise.difficulty}</Badge>
          {/* Starter drills (auto-inserted when the personalized queue is
              empty) have no targetRuleKeys. Show "Warm-up" so the user
              knows it's a generic practice drill rather than something
              targeting their recurring patterns. */}
          {exercise.targetRuleKeys.length === 0 ? (
            <span className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-mute)]">
              Warm-up
            </span>
          ) : (
            exercise.targetRuleKeys.slice(0, 2).map((k) => (
              <span key={k} className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] text-[var(--color-mute)]">
                {k}
              </span>
            ))
          )}
          {!isActive && (
            <button
              type="button"
              onClick={onDismiss}
              className="ml-auto rounded-full p-1 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-bad)]"
              aria-label="Dismiss drill"
              title="Dismiss"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p className="text-sm leading-relaxed text-[var(--color-ink)]">{exercise.prompt}</p>
        {!isActive ? (
          <div>
            <Button size="sm" onClick={onOpen}>Start drill</Button>
          </div>
        ) : (
          <ExerciseRunner exercise={exercise} onDone={onClose} />
        )}
      </CardBody>
    </Card>
  );
}

function ExerciseRunner({ exercise, onDone }: { exercise: ExerciseRow; onDone: () => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean | null; feedback: string } | null>(null);

  async function submit(response: unknown) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/exercises/${exercise.id}/attempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(response),
      });
      const data = await res.json();
      setFeedback(data);
    } finally {
      setSubmitting(false);
    }
  }

  if (feedback) {
    const tone = feedback.isCorrect === true ? "good" : feedback.isCorrect === false ? "bad" : "neutral";
    return (
      <div className="flex flex-col gap-3">
        <div className={`rounded-xl px-3 py-2 text-sm ${tone === "good" ? "bg-[color-mix(in_oklab,var(--color-good),white_88%)] text-[var(--color-good)]"
            : tone === "bad" ? "bg-[color-mix(in_oklab,var(--color-bad),white_88%)] text-[var(--color-bad)]"
              : "bg-[var(--color-paper-2)]"
          }`}>
          {feedback.feedback}
        </div>
        <div>
          <Button size="sm" onClick={onDone}>Done</Button>
        </div>
      </div>
    );
  }

  switch (exercise.type) {
    case "fill_blank": {
      const payload = exercise.payload as { items: { sentence: string; correct: string; options: string[] }[] };
      return <FillBlankRunner items={payload.items} disabled={submitting} onSubmit={(answers) => submit({ answers })} />;
    }
    case "vocab_swap": {
      const payload = exercise.payload as { items: { source: string; awkwardSpan: string; betterOptions: string[]; correct: string }[] };
      return <VocabSwapRunner items={payload.items} disabled={submitting} onSubmit={(answers) => submit({ answers })} />;
    }
    case "rewrite": {
      const payload = exercise.payload as { source: string; hint: string };
      return <RewriteRunner source={payload.source} hint={payload.hint} disabled={submitting} onSubmit={(rewrite) => submit({ rewrite })} />;
    }
    case "scenario_prompt": {
      const payload = exercise.payload as { prompt: string };
      return <ScenarioRunner prompt={payload.prompt} disabled={submitting} onSubmit={(transcript) => submit({ transcript })} />;
    }
    default:
      return <p className="text-sm text-[var(--color-mute)]">This drill type isn&apos;t playable yet.</p>;
  }
}

function FillBlankRunner({
  items,
  disabled,
  onSubmit,
}: {
  items: { sentence: string; options: string[] }[];
  disabled: boolean;
  onSubmit: (answers: string[]) => void;
}) {
  const [answers, setAnswers] = useState<string[]>(() => items.map(() => ""));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(answers);
      }}
    >
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          <span className="text-sm">{item.sentence.replace("___", "_____")}</span>
          <div className="flex flex-wrap gap-1.5">
            {item.options.map((opt) => (
              <button
                type="button"
                key={opt}
                onClick={() => setAnswers((a) => a.map((v, j) => (j === i ? opt : v)))}
                className={`rounded-full border px-3 py-1 text-xs transition ${answers[i] === opt
                    ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                    : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:bg-[var(--color-line)]"
                  }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Button size="sm" type="submit" disabled={disabled || answers.some((a) => !a)}>
        {disabled && !answers.some((a) => !a) ? (
          <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Submitting…</>
        ) : (
          "Submit"
        )}
      </Button>
    </form>
  );
}

function VocabSwapRunner({
  items,
  disabled,
  onSubmit,
}: {
  items: { source: string; awkwardSpan: string; betterOptions: string[] }[];
  disabled: boolean;
  onSubmit: (answers: string[]) => void;
}) {
  const [answers, setAnswers] = useState<string[]>(() => items.map(() => ""));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(answers);
      }}
    >
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          <span className="text-sm">
            {item.source.split(item.awkwardSpan).flatMap((part, idx, arr) =>
              idx < arr.length - 1
                ? [part, <mark key={idx} className="bg-[var(--color-coral-soft)] px-0.5">{item.awkwardSpan}</mark>]
                : [part],
            )}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {item.betterOptions.map((opt) => (
              <button
                type="button"
                key={opt}
                onClick={() => setAnswers((a) => a.map((v, j) => (j === i ? opt : v)))}
                className={`rounded-full border px-3 py-1 text-xs transition ${answers[i] === opt
                    ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                    : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:bg-[var(--color-line)]"
                  }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Button size="sm" type="submit" disabled={disabled || answers.some((a) => !a)}>
        {disabled && !answers.some((a) => !a) ? (
          <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Submitting…</>
        ) : (
          "Submit"
        )}
      </Button>
    </form>
  );
}

function RewriteRunner({
  source,
  hint,
  disabled,
  onSubmit,
}: {
  source: string;
  hint: string;
  disabled: boolean;
  onSubmit: (rewrite: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit(text.trim());
      }}
    >
      <div className="rounded-xl bg-[var(--color-paper-2)] px-3 py-2 text-sm">{source}</div>
      <p className="text-xs text-[var(--color-mute)]">{hint}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-ink)] focus:outline-none"
        placeholder="Your rewrite…"
      />
      <Button size="sm" type="submit" disabled={disabled || !text.trim()}>
        {disabled && text.trim() ? (
          <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Submitting…</>
        ) : (
          "Submit"
        )}
      </Button>
    </form>
  );
}

function ScenarioRunner({
  prompt,
  disabled,
  onSubmit,
}: {
  prompt: string;
  disabled: boolean;
  onSubmit: (transcript: string) => void;
}) {
  const recorder = useAudioRecorder();
  const { transcribe, isTranscribing } = useTranscribe();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [elapsedMs, setElapsedMs] = useState(0);
  /** Total speaking time across all completed mic segments. Frozen except
   *  during stopMic() where we fold in the just-ended segment. */
  const accumulatedMsRef = useRef(0);
  /** Wall-clock start of the current (open) segment, null when stopped. */
  const segmentStartedAtRef = useRef<number | null>(null);

  // ── Timer ───────────────────────────────────────────────────────────────
  // Tracks ACCUMULATED speaking time. Pressing stop folds the current
  // segment into the accumulator and freezes the display. Pressing start
  // opens a new segment that adds onto the accumulator.
  useEffect(() => {
    if (!recorder.recording) return;
    if (segmentStartedAtRef.current === null) {
      segmentStartedAtRef.current = Date.now();
    }
    const segmentStart = segmentStartedAtRef.current;
    const accumulated = accumulatedMsRef.current;
    const i = window.setInterval(() => {
      setElapsedMs(accumulated + (Date.now() - segmentStart));
    }, 250);
    return () => window.clearInterval(i);
  }, [recorder.recording]);

  // Tear down on unmount + on tab close. cancel() releases the mic share
  // immediately; the shared-stream refcount handles the actual track stop.
  useEffect(() => {
    const tearDown = () => {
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

  const elapsedSec = Math.floor(elapsedMs / 1000);
  const targetMin = 60;
  const targetMax = 90;
  const inRange = elapsedSec >= targetMin && elapsedSec <= targetMax;
  const overTime = elapsedSec > targetMax;

  function startMic() {
    setError(null);
    segmentStartedAtRef.current = Date.now();
    void recorder.start().catch((e) => {
      setError(e instanceof Error ? e.message : "Couldn't start recording.");
    });
  }

  async function stopMic() {
    // Fold the current segment into the accumulator BEFORE awaiting - so
    // the visible timer freezes immediately rather than continuing to tick
    // while we wait on Whisper.
    if (segmentStartedAtRef.current !== null) {
      accumulatedMsRef.current += Date.now() - segmentStartedAtRef.current;
      setElapsedMs(accumulatedMsRef.current);
      segmentStartedAtRef.current = null;
    }

    const clip = await recorder.stop();
    if (!clip) return;

    let segText = "";
    try {
      segText = await transcribe(clip.blob, "drill", clip.mimeType);
    } catch (e) {
      setError(
        e instanceof Error
          ? `Transcription failed - ${e.message}. Tap mic to try again.`
          : "Transcription failed.",
      );
      return;
    }
    if (!segText) return;

    // Append the new segment after whatever is already in the textarea.
    // The user is free to edit between mic-on/off; we treat the textarea
    // as a single source of truth and just append.
    setText((prev) => (prev ? `${prev} ${segText}`.trim() : segText));
  }

  function toggleMic() {
    if (recorder.recording) void stopMic();
    else startMic();
  }

  // Same chord (Cmd/Ctrl+Shift+M) as the practice page so muscle memory
  // transfers. Disabled while transcribing so a fast double-tap doesn't
  // start a new segment before the previous one finishes.
  useMicShortcut({
    onToggle: toggleMic,
    enabled: recorder.supported && !disabled && !isTranscribing,
  });

  function handleSubmit() {
    if (!text.trim()) return;
    try { recorder.cancel(); } catch { /* ignore */ }
    onSubmit(text.trim());
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl bg-[var(--color-paper-2)] px-3 py-2 text-sm">{prompt}</div>

      {recorder.supported && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2">
          <button
            type="button"
            onClick={toggleMic}
            disabled={disabled || isTranscribing}
            aria-label={recorder.recording ? "Stop recording" : "Start recording"}
            title={recorder.recording ? "Stop (Ctrl/⌘+Shift+M)" : "Start (Ctrl/⌘+Shift+M)"}
            className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full transition ${recorder.recording
                ? "mic-listening bg-[var(--color-coral)] text-white"
                : "bg-[var(--color-ink)] text-[var(--color-paper)] hover:scale-105"
              } disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {recorder.recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
          </button>
          <div className="flex flex-1 flex-col gap-0.5">
            <div className="flex items-center justify-between text-sm">
              <span
                className={
                  inRange
                    ? "font-mono text-[var(--color-good)]"
                    : overTime
                      ? "font-mono text-[var(--color-warn)]"
                      : "font-mono text-[var(--color-mute)]"
                }
              >
                {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:
                {String(elapsedSec % 60).padStart(2, "0")}
              </span>
              <span className="text-[11px] text-[var(--color-mute)]">
                {isTranscribing ? "Transcribing…" : `target ${targetMin}–${targetMax}s`}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--color-paper-2)]">
              <div
                className={`h-1 rounded-full transition-[width] duration-200 ${inRange ? "bg-[var(--color-good)]" : overTime ? "bg-[var(--color-warn)]" : "bg-[var(--color-coral)]"
                  }`}
                style={{ width: `${Math.min(100, (elapsedSec / targetMax) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-ink)] focus:outline-none disabled:opacity-50"
        placeholder={
          recorder.supported
            ? "Tap the mic and speak. Edit your transcript here before submitting."
            : "Voice input isn't supported in this browser - type your response."
        }
        disabled={disabled}
      />

      {error && (
        <div className="rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-3 py-2 text-sm text-[var(--color-bad)]">
          {error}
        </div>
      )}

      <Button size="sm" type="button" onClick={handleSubmit} disabled={disabled || !text.trim() || isTranscribing}>
        {disabled && text.trim() ? (
          <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Submitting…</>
        ) : (
          "Submit"
        )}
      </Button>
    </div>
  );
}
