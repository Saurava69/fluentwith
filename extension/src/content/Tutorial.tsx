// First-use tutorial overlay.
//
// Three-step onboarding that fires inside the Popover the FIRST time
// a user does a successful word lookup after install. Addresses the
// product audit's "users install but don't discover features" finding
// without fighting the user's own flow — by the time it fires they've
// already seen the chip, the popover, and some content loading.
//
// Behavior:
//   - Positioned absolutely INSIDE the popover's shadow root, over
//     the Meaning tab. Dimmed backdrop + one card at a time.
//   - "Next" / "Got it" to advance; "Skip" to dismiss immediately.
//     Both set tutorialSeen=true so this is never shown again.
//   - Respects the user's theme — uses the same tokens as the rest
//     of the popover.

import { useState } from "react";
import { markTutorialSeen } from "@/lib/storage";

interface Step {
  title: string;
  body: string;
}

// Keep copy short — each step should be readable in <10 seconds.
// The audit emphasised "measurable, outcome-first" messaging; these
// lead with the benefit, not the mechanic.
const STEPS: Step[] = [
  {
    title: "Instant meaning + pronunciation",
    body:
      "Dictionary definition, US and UK pronunciation, synonyms, and real examples — no sign-in required.",
  },
  {
    title: "Save a word with one click",
    body:
      "Tap Save to add a word to your deck. Turn on Auto-save in Options if you want every look-up saved automatically.",
  },
  {
    title: "Review what you saved",
    body:
      "Your saved words sync to fluentwith.com/app/saved. Review them with spaced-repetition flashcards to actually remember them.",
  },
];

interface Props {
  /** Called when the user finishes or skips. The caller should
   *  unmount this component. */
  onClose: () => void;
}

export function Tutorial({ onClose }: Props) {
  const [idx, setIdx] = useState(0);
  // Clamp defensively so an out-of-range idx can never surface as
  // `undefined` under noUncheckedIndexedAccess. The useState init (0)
  // and the bounded next() below keep idx in [0, STEPS.length - 1],
  // but explicit clamping makes the reader's job easier.
  const step = STEPS[idx] ?? STEPS[0]!;
  const isLast = idx === STEPS.length - 1;

  function finish() {
    // Fire-and-forget. If it fails (dead context), the tutorial will
    // re-fire next lookup — annoying but not broken.
    void markTutorialSeen();
    onClose();
  }

  function next() {
    if (isLast) finish();
    else setIdx(idx + 1);
  }

  return (
    <div className="fw-tutorial-overlay" role="dialog" aria-label="FluentWith tutorial">
      <div className="fw-tutorial-card">
        <div className="fw-tutorial-step-counter">
          Step {idx + 1} of {STEPS.length}
        </div>
        <h3 className="fw-tutorial-title">{step.title}</h3>
        <p className="fw-tutorial-body">{step.body}</p>
        <div className="fw-tutorial-dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={"fw-tutorial-dot" + (i === idx ? " fw-tutorial-dot--active" : "")}
            />
          ))}
        </div>
        <div className="fw-tutorial-actions">
          <button
            type="button"
            className="fw-tutorial-btn fw-tutorial-btn--ghost"
            onClick={finish}
          >
            Skip
          </button>
          <button
            type="button"
            className="fw-tutorial-btn fw-tutorial-btn--primary"
            onClick={next}
          >
            {isLast ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
