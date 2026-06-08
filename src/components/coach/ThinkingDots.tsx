// Three pulsing dots shown while the coach is "thinking" — i.e. a
// request is in flight but no token has arrived yet. Replaced by the
// real assistant message as soon as the first token streams in.
//
// Animation lives in src/app/app/coach/coach.css (.coach-dots).

export function ThinkingDots() {
  return (
    <span className="coach-dots" aria-label="Coach is thinking">
      <span />
      <span />
      <span />
    </span>
  );
}
