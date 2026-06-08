// QuizCard — interactive multi-choice quiz inline in the coach chat.
//
// Each question shows the prompt + 4 options. Once an option is
// picked, the row collapses to "✓ at — correct" or "✗ in — answer
// was *at*" with the explanation. After all questions are answered,
// a footer surfaces the score and a button to send the result back
// to the coach as a user turn so it can react.

"use client";

import { useState } from "react";
import { Check, GraduationCap, X } from "lucide-react";
import { CardShell } from "./CardShell";
import { cn } from "@/lib/utils/cn";

interface QuizQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface Props {
  questions: QuizQuestion[];
  topic?: string;
  /** Called when the user clicks "Send to coach". The string is what
   *  gets posted as the next user turn. */
  onSendResult: (text: string) => void;
}

export function QuizCard({ questions, topic, onSendResult }: Props) {
  const [picked, setPicked] = useState<(number | null)[]>(() =>
    questions.map(() => null),
  );
  const [sent, setSent] = useState(false);

  const allAnswered = picked.every((p) => p !== null);
  const correctCount = picked.filter((p, i) => p === questions[i]!.correctIndex).length;

  function pick(qIdx: number, optIdx: number) {
    if (picked[qIdx] !== null) return; // first answer wins
    const next = picked.slice();
    next[qIdx] = optIdx;
    setPicked(next);
  }

  function send() {
    if (sent) return;
    setSent(true);
    const summary = `I just took your quiz: ${correctCount}/${questions.length} correct.`;
    onSendResult(summary);
  }

  return (
    <CardShell
      icon={GraduationCap}
      title={topic ? `Quiz · ${topic}` : "Quick quiz"}
      meta={`${questions.length} question${questions.length === 1 ? "" : "s"}`}
      footer={
        allAnswered ? (
          <>
            <span className="mr-auto text-xs text-[var(--color-mute)]">
              Score: <span className="font-semibold tabular-nums text-[var(--color-ink)]">{correctCount}/{questions.length}</span>
            </span>
            <button
              type="button"
              onClick={send}
              disabled={sent}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-paper)] transition hover:opacity-90 disabled:opacity-50"
            >
              {sent ? "Sent ✓" : "Send to coach"}
            </button>
          </>
        ) : null
      }
    >
      <ol className="flex flex-col gap-4">
        {questions.map((q, qIdx) => {
          const userPick = picked[qIdx];
          const answered = userPick !== null;
          const correct = answered && userPick === q.correctIndex;
          return (
            <li key={qIdx} className="flex flex-col gap-2">
              <p className="text-sm text-[var(--color-ink)]">
                <span className="mr-1.5 text-xs font-semibold text-[var(--color-mute)]">{qIdx + 1}.</span>
                {q.prompt}
              </p>
              {!answered ? (
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, oIdx) => (
                    <li key={oIdx}>
                      <button
                        type="button"
                        onClick={() => pick(qIdx, oIdx)}
                        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-left text-sm text-[var(--color-ink-2)] transition hover:border-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                      >
                        {opt}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className={cn(
                    "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm",
                    correct
                      ? "border-[var(--color-good,#2d8f5d)]/30 bg-[var(--color-good,#2d8f5d)]/10 text-[var(--color-ink)]"
                      : "border-[var(--color-bad,#c0392b)]/30 bg-[var(--color-bad,#c0392b)]/10 text-[var(--color-ink)]",
                  )}>
                    {correct
                      ? <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-good,#2d8f5d)]" />
                      : <X className="h-3.5 w-3.5 shrink-0 text-[var(--color-bad,#c0392b)]" />}
                    <span className="flex-1">
                      {q.options[userPick]} {!correct && (
                        <span className="text-[var(--color-mute)]">— answer was <em>{q.options[q.correctIndex]}</em></span>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-mute)]">{q.explanation}</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </CardShell>
  );
}
