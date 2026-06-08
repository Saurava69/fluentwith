// Soft blinking caret rendered at the end of the streaming assistant
// reply. Disappears when the stream completes.
//
// Animation lives in src/app/app/coach/coach.css (.coach-cursor).

export function TypingCursor() {
  return <span className="coach-cursor" aria-hidden="true" />;
}
