// DemoReport — server component.
//
// Simulates a finished session report so marketing visitors see the
// product output instead of reading about it. All numbers, transcript
// turns, annotations, and the recurring-pattern callout are rendered
// at their final values in SSR HTML — crawlers and slow-JS visitors
// see the full thing.
//
// Aesthetic: numbers are the hero. Big mono digits, hairline rules,
// the coral accent only on score deltas, transcript annotations, and
// the recurring-pattern emphasis. No gradients, no rounded blobs.
//
// Interactivity: tooltips on annotated transcript spans use CSS
// :hover (the .group / .group-hover pattern) instead of React state,
// so they work without JavaScript. The single decorative motion —
// score bars filling in — is a CSS keyframe animation that runs on
// page load; it's a one-shot ambient touch, not a scroll trigger.

interface ScoreData {
  label: string;
  value: number; // 0-100
  delta: number; // change vs last session, signed
}

const SCORES: ScoreData[] = [
  { label: "Fluency", value: 78, delta: +6 },
  { label: "Confidence", value: 71, delta: +9 },
  { label: "Clarity", value: 84, delta: +2 },
  { label: "Grammar", value: 88, delta: +1 },
  { label: "Naturalness", value: 69, delta: +12 },
];

interface Annotation {
  start: number;
  end: number;
  kind: "filler" | "upgrade" | "pace" | "good";
  note: string;
}

interface Turn {
  speaker: "you" | "ai";
  text: string;
  annotations: Annotation[];
}

const TRANSCRIPT: Turn[] = [
  {
    speaker: "ai",
    text: "Tell me about a time you handled a tough deadline at work.",
    annotations: [],
  },
  {
    speaker: "you",
    text:
      "Um, so basically last quarter we had this project that, like, was really really delayed and I had to kind of step in.",
    annotations: [
      { start: 0, end: 2, kind: "filler", note: "Filler — try a deliberate pause instead." },
      { start: 22, end: 31, kind: "filler", note: '"Basically" weakens the opening.' },
      { start: 51, end: 57, kind: "filler", note: '"Like" — fills space without adding meaning.' },
      { start: 58, end: 73, kind: "upgrade", note: 'Try: "significantly delayed"' },
      { start: 86, end: 96, kind: "filler", note: '"Kind of" softens — be direct.' },
    ],
  },
  {
    speaker: "ai",
    text: "What did stepping in look like specifically?",
    annotations: [],
  },
  {
    speaker: "you",
    text:
      "I rewrote the timeline, brought in two engineers from another team, and we shipped on the original date.",
    annotations: [
      { start: 0, end: 17, kind: "good", note: "Strong, specific opening." },
      { start: 78, end: 103, kind: "good", note: "Concrete result — exactly what STAR rewards." },
    ],
  },
];

const ANNOTATION_STYLES: Record<Annotation["kind"], { bg: string; text: string; label: string }> = {
  filler: { bg: "bg-[var(--color-bad)]/10", text: "text-[var(--color-bad)]", label: "filler" },
  upgrade: { bg: "bg-[var(--color-coral-soft)]", text: "text-[var(--color-coral)]", label: "upgrade" },
  pace: { bg: "bg-[var(--color-amber)]/15", text: "text-[var(--color-amber)]", label: "pace" },
  good: { bg: "bg-[var(--color-good)]/10", text: "text-[var(--color-good)]", label: "good" },
};

const UPGRADES: { from: string; to: string; register: string }[] = [
  { from: "really really delayed", to: "significantly delayed", register: "neutral" },
  { from: "kind of step in", to: "stepped in", register: "direct" },
  { from: "this project that…", to: "the Acme launch", register: "specific" },
  { from: "we shipped", to: "we delivered on time", register: "formal" },
];

export function DemoReport() {
  return (
    <div className="flex flex-col gap-10">
      {/* Header */}
      <div className="flex flex-col items-start gap-1 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
        <div className="flex flex-col">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
            fluentwith · session report · sample · 12 min · interview
          </span>
          <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">
            What you get back, every time.
          </h3>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
          Today · 09:42
        </span>
      </div>

      {/* Score row */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-5">
        {SCORES.map((s, i) => (
          <ScoreCell key={s.label} score={s} delay={i * 120} />
        ))}
      </div>

      {/* Two-column body: transcript + insights */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              Annotated transcript · hover the highlights
            </span>
          </div>
          <div className="flex flex-col gap-5 font-serif text-base leading-relaxed text-[var(--color-ink)] sm:text-[17px]">
            {TRANSCRIPT.map((turn, tIdx) => (
              <p key={tIdx} className="flex flex-col gap-1.5">
                <span className="font-sans font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
                  {turn.speaker === "you" ? "You" : "Coach"}
                </span>
                <span>{renderTurn(turn)}</span>
              </p>
            ))}
          </div>
        </div>

        {/* Right column — vocabulary upgrades + recurring pattern */}
        <div className="flex flex-col gap-6">
          <div className="border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              Vocabulary upgrades
            </span>
            <ul className="mt-3 flex flex-col divide-y divide-[var(--color-line)]">
              {UPGRADES.map((u) => (
                <li
                  key={u.from}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 sm:flex-nowrap sm:justify-between"
                >
                  <span className="min-w-0 break-words font-mono text-xs text-[var(--color-mute)] line-through">
                    {u.from}
                  </span>
                  <span className="min-w-0 break-words text-sm font-medium text-[var(--color-ink)]">
                    → {u.to}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--color-coral)]">
                    {u.register}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              Recurring pattern · 7 sessions
            </span>
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink)]">
              You start sentences with{" "}
              <em className="not-italic font-medium text-[var(--color-coral)]">
                &ldquo;um, so basically&rdquo;
              </em>{" "}
              when answering hard questions.{" "}
              <strong className="font-medium">A drill is queued for tomorrow:</strong>{" "}
              5 prompts, 30 seconds each, no opening filler allowed.
            </p>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--color-line)] pt-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              CEFR estimate
            </span>
            <span className="font-mono text-2xl font-medium tracking-tight">B2 → C1</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Single score: big number + delta + bar that fills in via CSS keyframe.
 *  No client state — the bar's final width is set in inline style; the
 *  fill animation is a one-shot CSS keyframe driven by `animation-delay`
 *  so multiple cells stagger nicely on page load. */
function ScoreCell({ score, delay }: { score: ScoreData; delay: number }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
        {score.label}
      </span>
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-5xl font-medium tabular-nums tracking-tight text-[var(--color-ink)] sm:text-6xl">
          {score.value}
        </span>
        <span
          className={`font-mono text-xs ${
            score.delta >= 0 ? "text-[var(--color-good)]" : "text-[var(--color-bad)]"
          }`}
        >
          {score.delta >= 0 ? "+" : ""}
          {score.delta}
        </span>
      </div>
      <div className="mt-1 h-[2px] w-full bg-[var(--color-line)]">
        <div
          className="score-bar h-full bg-[var(--color-ink)]"
          style={{
            // Final width set via custom property so the keyframe can
            // animate from 0 → final without us repeating the value.
            // The `score-bar-fill` keyframe lives in globals.css.
            ["--bar-w" as string]: `${score.value}%`,
            animationDelay: `${delay}ms`,
          }}
        />
      </div>
    </div>
  );
}

/** Render one transcript turn with hover-tooltip annotations.
 *
 *  CSS-only tooltip: each annotation span is a `group`, and the
 *  tooltip <span> has `group-hover` visibility + `group-hover` opacity
 *  transitions. No React state, no JavaScript needed.
 *
 *  Sorted left-to-right by start offset; non-overlapping by contract
 *  (the demo data is hand-authored). */
function renderTurn(turn: Turn): React.ReactNode {
  if (turn.annotations.length === 0) return turn.text;
  const out: React.ReactNode[] = [];
  let cursor = 0;
  const sorted = [...turn.annotations].sort((a, b) => a.start - b.start);
  sorted.forEach((ann) => {
    if (ann.start > cursor) {
      out.push(<span key={`t-${cursor}`}>{turn.text.slice(cursor, ann.start)}</span>);
    }
    const styles = ANNOTATION_STYLES[ann.kind];
    out.push(
      <span
        key={`a-${ann.start}`}
        className={`group relative inline cursor-help rounded-[2px] px-0.5 transition ${styles.bg} ${styles.text} hover:ring-2 hover:ring-[var(--color-ink)]/20`}
        // The native title gives mobile / no-hover users the same content.
        title={`${styles.label}: ${ann.note}`}
      >
        {turn.text.slice(ann.start, ann.end)}
        <span
          role="tooltip"
          className="pointer-events-none absolute left-0 top-full z-10 mt-1 hidden max-w-xs translate-y-1 items-center gap-1.5 whitespace-nowrap border border-[var(--color-line)] bg-[var(--color-ink)] px-2.5 py-1.5 font-sans text-[11px] font-medium text-[var(--color-paper)] shadow-lg group-hover:inline-flex"
        >
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] opacity-70">
            {styles.label}
          </span>
          <span>{ann.note}</span>
        </span>
      </span>,
    );
    cursor = ann.end;
  });
  if (cursor < turn.text.length) {
    out.push(<span key="t-tail">{turn.text.slice(cursor)}</span>);
  }
  return out;
}
