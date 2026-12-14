// In-popover daily review tab.
//
// Added Dec 2026 as part of Round 2 of the extension overhaul. The tab
// appears only when the user has at least one saved item currently due
// (FSRS srs_due_at <= now()); the parent Popover probes on mount and
// hides this component entirely when the queue is empty.
//
// Flow:
//   1. Mount with the first question already fetched by the parent
//      (passed via `initial` prop so we avoid a double-fetch).
//   2. User picks an option → show correctness feedback → pick a grade
//      (Again / Hard / Good / Easy).
//   3. Send REVIEW_GRADE message, get the next question back in the
//      same round-trip. Advance locally.
//   4. When `next` comes back null, show a tiny "done for today"
//      screen with a link to the webapp's /app/saved/review page for
//      a longer session.
//
// Design nods:
//   - Questions are 4-option multiple choice. The order of options
//     is shuffled per question so the correct answer isn't always
//     first.
//   - Grading only unlocks AFTER the user picks an option — we don't
//     want a user to grade "Easy" without even reading the options.
//   - All UI tokens are the extension's existing ones (--fw-coral,
//     --fw-paper-2, etc.); no new vars. New classes live in
//     theme.css under the "Review tab" section.

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ReviewQuestionPayload,
  ReviewNextResult,
  ExtMessage,
  ExtResponse,
  ReviewNextResponse,
  ReviewGradeResponse,
} from "@/lib/messages";

type Rating = "again" | "hard" | "good" | "easy";

interface Props {
  /** The first question is handed in by the parent so we don't double-
   *  fetch on mount. */
  initial: NonNullable<ReviewNextResult["next"]>;
  /** The initial due count. Used for the "N left" label. */
  initialDueCount: number;
  /** Fires when the queue is exhausted so the parent can update the
   *  tab badge and (optionally) auto-close the Review tab. */
  onQueueEmpty: () => void;
  /** Fires on every state transition with the latest due count so
   *  the parent's tab badge stays in sync. */
  onDueCountChange: (count: number) => void;
}

export function ReviewTab({ initial, initialDueCount, onQueueEmpty, onDueCountChange }: Props) {
  // Current question + the item it's about. Replaced on every grade
  // by the server's returned `next`.
  const [current, setCurrent] = useState<NonNullable<ReviewNextResult["next"]>>(initial);
  const [dueCount, setDueCount] = useState<number>(initialDueCount);

  // Which option the user picked (null = haven't picked yet).
  const [picked, setPicked] = useState<string | null>(null);
  // In-flight grade. Prevents double-click from submitting twice.
  const [grading, setGrading] = useState(false);
  // Error from the last grade submission, surfaced inline rather than
  // as a toast so the user can retry without context switching.
  const [gradeErr, setGradeErr] = useState<string | null>(null);
  // Set when the server says we're done. Shows the "all caught up"
  // state inline (we don't auto-close so the user can read it).
  const [done, setDone] = useState(false);

  // Shuffle options once per question. Stored separately so re-renders
  // (picked changes) don't reshuffle under the user mid-decision.
  const shuffled = useMemo(() => shuffle(current.question.options), [current.question.itemId]);

  // Reset local state whenever the question changes. Without this, a
  // stale `picked` from the previous card would highlight the wrong
  // option on the new card.
  const prevItemIdRef = useRef(current.question.itemId);
  useEffect(() => {
    if (prevItemIdRef.current !== current.question.itemId) {
      prevItemIdRef.current = current.question.itemId;
      setPicked(null);
      setGradeErr(null);
    }
  }, [current.question.itemId]);

  const correctAnswer = current.question.correctAnswer;
  const isCorrect = picked !== null && picked === correctAnswer;

  async function grade(rating: Rating) {
    if (grading) return;
    // Require the user to pick an option first. Grading "Easy" without
    // even looking at the options defeats the point.
    if (picked === null) return;
    setGrading(true);
    setGradeErr(null);
    try {
      const res = (await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
        type: "REVIEW_GRADE",
        itemId: current.item.id,
        rating,
      })) as ReviewGradeResponse;
      if (!res.ok) {
        setGradeErr(res.error || "Grade failed");
        setGrading(false);
        return;
      }
      setDueCount(res.result.dueCount);
      onDueCountChange(res.result.dueCount);
      if (res.result.next) {
        setCurrent(res.result.next);
        // picked/gradeErr reset via the item-id effect above.
      } else {
        setDone(true);
        onQueueEmpty();
      }
    } catch (err) {
      setGradeErr(err instanceof Error ? err.message : String(err));
    } finally {
      setGrading(false);
    }
  }

  if (done) {
    return (
      <div className="fw-review-done">
        <div className="fw-review-done-icon" aria-hidden="true">✓</div>
        <div className="fw-review-done-title">All caught up</div>
        <div className="fw-review-done-body">
          Come back tomorrow for the next batch. For a longer session with
          more variety, open the full review on the web.
        </div>
      </div>
    );
  }

  return (
    <div className="fw-review">
      <div className="fw-review-header">
        <span className="fw-review-prompt-label">
          {promptLabel(current.question.type)}
        </span>
        <span className="fw-review-count">{dueCount} left</span>
      </div>

      <div className="fw-review-prompt">{current.question.prompt}</div>

      <div className="fw-review-options">
        {shuffled.map((opt) => {
          const isPicked = picked === opt;
          const isRight = opt === correctAnswer;
          // When the user has picked, show which was correct (green)
          // and which was picked-but-wrong (red). Unpicked wrong
          // options stay neutral so the user focuses on the one they
          // picked and the one that was right.
          const stateClass = picked === null
            ? "fw-review-option"
            : isRight
              ? "fw-review-option fw-review-option--correct"
              : isPicked
                ? "fw-review-option fw-review-option--wrong"
                : "fw-review-option fw-review-option--muted";
          return (
            <button
              key={opt}
              type="button"
              className={stateClass}
              onClick={() => picked === null && setPicked(opt)}
              disabled={picked !== null}
              onMouseDown={(e) => e.preventDefault()}
            >
              {opt}
            </button>
          );
        })}
      </div>

      {picked !== null && (
        <>
          <div className={"fw-review-feedback" + (isCorrect ? " fw-review-feedback--ok" : " fw-review-feedback--bad")}>
            {isCorrect ? "Correct" : `Correct answer: ${correctAnswer}`}
          </div>
          <div className="fw-review-grades">
            <button
              type="button"
              className="fw-review-grade fw-review-grade--again"
              onClick={() => grade("again")}
              disabled={grading}
              onMouseDown={(e) => e.preventDefault()}
            >
              Again
            </button>
            <button
              type="button"
              className="fw-review-grade fw-review-grade--hard"
              onClick={() => grade("hard")}
              disabled={grading}
              onMouseDown={(e) => e.preventDefault()}
            >
              Hard
            </button>
            <button
              type="button"
              className="fw-review-grade fw-review-grade--good"
              onClick={() => grade("good")}
              disabled={grading}
              onMouseDown={(e) => e.preventDefault()}
            >
              Good
            </button>
            <button
              type="button"
              className="fw-review-grade fw-review-grade--easy"
              onClick={() => grade("easy")}
              disabled={grading}
              onMouseDown={(e) => e.preventDefault()}
            >
              Easy
            </button>
          </div>
          {gradeErr && (
            <div className="fw-review-grade-err">{gradeErr}</div>
          )}
        </>
      )}
    </div>
  );
}

/** Human-readable label for the question type — shown as a small
 *  eyebrow above the prompt so the user has context. */
function promptLabel(type: ReviewQuestionPayload["type"]): string {
  switch (type) {
    case "recall": return "What does this word mean?";
    case "recognize": return "Pick the word for this definition";
    case "cloze": return "Fill in the blank";
    case "paraphrase": return "Which paraphrase matches?";
  }
}

/** Fisher-Yates shuffle, stable across React re-renders via the
 *  useMemo wrapping this component uses. */
function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
