// First-save celebration nudge.
//
// Fires exactly once, immediately after the user's very first
// SUCCESSFUL Save (not an "existed" dedup hit — a genuinely new row).
// The goal is to teach ONE idea at the moment it becomes relevant:
// "the words you save become flashcards, and the Review tab is where
// you come back to them". No feature discovery past that; the
// standalone /extension/guide page carries the broader tour.
//
// Distinct from Tutorial.tsx:
//   - Tutorial fires on the first LOOKUP (teaches the chip + tabs).
//   - This nudge fires on the first SAVE (teaches the deck + review loop).
//
// Both use the same storage one-shot pattern (markXxxShown) and the
// same shadow-root overlay styling so the two never overlap visually
// (they can't temporally overlap either — the tutorial has to close
// before the user could reach the Save button).

interface Props {
  onClose: () => void;
  /** URL to open when the user clicks "View deck" — their saved
   *  items page on the webapp. Passed in because the Popover already
   *  resolves safeBase for its other links. */
  deckUrl: string;
  /** URL to the extension guide on the webapp. */
  guideUrl: string;
}

export function FirstSaveNudge({ onClose, deckUrl, guideUrl }: Props) {
  return (
    <div
      className="fw-firstsave-overlay"
      role="dialog"
      aria-label="Saved to your vocabulary"
      onClick={onClose}
    >
      <div
        className="fw-firstsave-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-firstsave-icon" aria-hidden="true">✨</div>
        <h3 className="fw-firstsave-title">Nice — first word saved.</h3>
        <p className="fw-firstsave-body">
          This word is now in your vocabulary library. Open the{" "}
          <strong>Review</strong> tab anywhere, anytime to grade it with
          a quick multiple-choice drill. The scheduler shows it to you
          again right before you&apos;re likely to forget.
        </p>
        <div className="fw-firstsave-actions">
          <a
            className="fw-firstsave-primary"
            href={deckUrl}
            target="_blank"
            rel="noopener"
            onClick={onClose}
          >
            View my deck →
          </a>
          <a
            className="fw-firstsave-secondary"
            href={guideUrl}
            target="_blank"
            rel="noopener"
            onClick={onClose}
          >
            Full guide
          </a>
          <button
            type="button"
            className="fw-firstsave-dismiss"
            onClick={onClose}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
