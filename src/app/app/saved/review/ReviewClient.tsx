"use client";

// Drill UI for /app/saved/review.
//
// Renders one question at a time, calls /api/saved-items/[id]/review on
// each answer, advances to the next item. At the end shows a small
// summary screen with "Done" + "Review more" buttons.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, X, Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { cn } from "@/lib/utils/cn";
import type { SavedItemRow } from "@/lib/db/schema/video";
import { buildQuestion, type ReviewQuestion } from "@/lib/srs/questions";
import type { SrsRating } from "@/lib/srs/fsrs";

// Server hands us rows with ISO strings on the date columns. We rebuild
// to Date locally only when the SRS-aware code paths need them - none
// inside this component do (we just pass the row to buildQuestion which
// reads non-date fields).
type ClientRow = Omit<SavedItemRow, "createdAt" | "srsDueAt" | "srsLastReviewedAt"> & {
  createdAt: string;
  srsDueAt: string;
  srsLastReviewedAt: string | null;
};

interface Props {
  initialQueue: ClientRow[];
  distractors: ClientRow[];
}

interface AnsweredRecord {
  itemId: string;
  question: ReviewQuestion;
  picked: string;
  correct: boolean;
}

export function ReviewClient({ initialQueue, distractors }: Props) {
  const [queue] = useState<ClientRow[]>(initialQueue);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<AnsweredRecord[]>([]);
  const [done, setDone] = useState(false);

  const current = queue[idx];

  // Rebuild question when the index advances. Memoized so a re-render
  // (e.g. picked changes) doesn't reshuffle the options under the user.
  const question = useMemo<ReviewQuestion | null>(() => {
    if (!current) return null;
    return buildQuestion(current as unknown as SavedItemRow, {
      others: distractors as unknown as SavedItemRow[],
    });
  }, [current, distractors]);

  // Shuffle option order once per question. Stored separately from the
  // question so we don't fight the memo above.
  const [shuffled, setShuffled] = useState<string[]>([]);
  useEffect(() => {
    if (!question) return;
    setShuffled(shuffle(question.options));
    setPicked(null);
  }, [question]);

  if (!current || !question) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-sm text-[var(--color-mute)]">Nothing to review.</p>
        <Link
          href="/app/saved"
          className="rounded-full bg-[var(--color-ink)] px-4 py-2 text-sm font-medium text-[var(--color-paper)]"
        >
          Back to saved
        </Link>
      </main>
    );
  }

  if (done) {
    const correctCount = history.filter((h) => h.correct).length;
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 py-8">
        <Link
          href="/app/saved"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to saved
        </Link>
        <Card>
          <CardBody className="flex flex-col items-center gap-3 pt-6 text-center">
            <Trophy className="h-10 w-10 text-[var(--color-coral)]" />
            <h1 className="text-lg font-semibold tracking-tight">Session done</h1>
            <p className="text-sm text-[var(--color-ink-2)]">
              {correctCount} of {history.length} correct.
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
                Review more
              </Button>
              <Link
                href="/app/saved"
                className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-4 py-2 text-sm font-medium text-[var(--color-paper)]"
              >
                Done
              </Link>
            </div>
          </CardBody>
        </Card>

        {/* Per-item recap so the user can see what they got right/wrong. */}
        <ul className="flex flex-col gap-2">
          {history.map((h, i) => (
            <li
              key={`${h.itemId}-${i}`}
              className="flex items-start gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-3 text-sm"
            >
              {h.correct ? (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-good)]" />
              ) : (
                <X className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-bad)]" />
              )}
              <div className="flex flex-col gap-1">
                <span className="font-medium">{h.question.prompt}</span>
                {!h.correct && (
                  <span className="text-xs text-[var(--color-mute)]">
                    You picked: <span className="italic">{h.picked}</span>
                  </span>
                )}
                <span className="text-xs text-[var(--color-mute)]">
                  Answer: <span className="italic">{h.question.correctAnswer}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </main>
    );
  }

  const reveal = picked !== null;
  const isCorrect = reveal && picked === question.correctAnswer;

  // Map "did the user get it right" + "did they hesitate" → SM-2 rating.
  // We don't have a hesitation signal yet (no per-question timer), so:
  //   correct → "good"
  //   wrong   → "again"
  // Adding a self-rating step (Again/Hard/Good/Easy buttons after the
  // reveal) is a worthwhile follow-up; for now we keep the loop tight.
  async function submit(rating: SrsRating) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await fetch(`/api/saved-items/${current!.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
    } catch (e) {
      console.error("review submit failed", e);
    }
    setSubmitting(false);

    setHistory((h) => [
      ...h,
      {
        itemId: current!.id,
        question: question!,
        picked: picked!,
        correct: isCorrect,
      },
    ]);
    if (idx + 1 >= queue.length) {
      setDone(true);
    } else {
      setIdx(idx + 1);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 py-6 pt-14">
      {/* Title sits below the floating FocusExitButton (which is fixed
          top-left). Counter centered. The exit chip handles "back to
          saved" so we don't double-render a back affordance. */}
      <h1 className="text-center text-base font-semibold tracking-tight">
        Review · {idx + 1} / {queue.length}
      </h1>

      <Card>
        <CardBody className="flex flex-col gap-4 pt-5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            {questionTypeLabel(question.type)}
          </span>
          <p className="text-lg font-medium leading-snug">{question.prompt}</p>

          <ul className="flex flex-col gap-2">
            {shuffled.map((opt, i) => {
              const isThisCorrect = opt === question.correctAnswer;
              const isThisPicked = picked === opt;
              const showRight = reveal && isThisCorrect;
              const showWrong = reveal && isThisPicked && !isThisCorrect;
              return (
                // Index key (not opt): the padder produces duplicate "—"
                // strings when the user hasn't saved enough items to fill
                // four distinct distractors. Using opt would give React
                // colliding keys. The list never reorders within a single
                // question (shuffle runs once on question change), so the
                // index is stable.
                <li key={i}>
                  <button
                    type="button"
                    disabled={reveal}
                    onClick={() => setPicked(opt)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-2xl border bg-[var(--color-paper)] px-4 py-3 text-left text-sm transition",
                      "border-[var(--color-line)]",
                      !reveal && "hover:border-[var(--color-ink-2)]",
                      isThisPicked && !reveal && "border-[var(--color-ink)]",
                      showRight && "border-[var(--color-good)] bg-[var(--color-good)]/10",
                      showWrong && "border-[var(--color-bad)] bg-[var(--color-bad)]/10",
                    )}
                  >
                    <span>{opt}</span>
                    {showRight && <Check className="h-4 w-4 text-[var(--color-good)]" />}
                    {showWrong && <X className="h-4 w-4 text-[var(--color-bad)]" />}
                  </button>
                </li>
              );
            })}
          </ul>

          {!reveal && (
            <Button
              variant="primary"
              onClick={() => setPicked((p) => p ?? "")}
              disabled
              className="self-end"
            >
              Pick an answer
            </Button>
          )}

          {reveal && (
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {!isCorrect && (
                <Button variant="secondary" size="sm" onClick={() => submit("again")} disabled={submitting}>
                  Again
                </Button>
              )}
              {isCorrect && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => submit("hard")} disabled={submitting}>
                    Hard
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => submit("good")} disabled={submitting}>
                    Good
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => submit("easy")} disabled={submitting}>
                    Easy
                  </Button>
                </>
              )}
            </div>
          )}
        </CardBody>
      </Card>
    </main>
  );
}

function questionTypeLabel(t: ReviewQuestion["type"]): string {
  switch (t) {
    case "recall": return "Pick the meaning";
    case "recognize": return "Pick the word";
    case "cloze": return "Fill the blank";
    case "paraphrase": return "Pick the paraphrase";
  }
}

function shuffle<T>(xs: T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
