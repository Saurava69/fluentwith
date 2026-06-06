// StreakSection — server component.
//
// 12-week practice heatmap + three big totals + an editorial pull-quote.
// All values rendered at their final state in SSR HTML; the page is
// fully indexable and prints the right numbers even with JS disabled.
//
// Aesthetic: dense and quiet. The heatmap is a calendar in a magazine,
// hairline cells, no rounded corners. Numbers below are huge mono with
// units in small caps. One coral square per row marks "today".

const COLS = 12; // weeks
const ROWS = 7;  // days (Mon-Sun)

// Generate a deterministic, realistic-looking practice pattern. No
// randomness, no effects — the same shape every render so SSR is
// trivial and the result is byte-identical for crawlers.
function buildPattern(): number[][] {
  // Higher values = more practice. 0 = off day. The arc simulates a
  // learner who started light, found rhythm in week 4, dipped in
  // week 9 (life happens), and is back at it now.
  const arc: number[][] = [
    [0, 1, 0, 1, 0, 0, 0],
    [1, 1, 1, 0, 1, 0, 1],
    [1, 1, 2, 1, 1, 0, 1],
    [2, 2, 2, 1, 2, 1, 0],
    [2, 3, 2, 2, 2, 1, 1],
    [3, 2, 3, 3, 2, 2, 1],
    [3, 3, 3, 2, 3, 2, 2],
    [3, 3, 2, 3, 3, 2, 1],
    [1, 0, 0, 1, 0, 0, 0], // dip
    [0, 1, 1, 1, 0, 0, 1],
    [2, 2, 2, 2, 2, 1, 1],
    [3, 3, 2, 3, 2, 0, 0], // up to today
  ];
  // Transpose so we render rows × cols easily.
  const grid: number[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      grid[r]![c] = arc[c]?.[r] ?? 0;
    }
  }
  return grid;
}

const HEAT_COLORS = [
  "bg-[var(--color-paper-2)]",        // 0
  "bg-[var(--color-coral)]/15",       // 1
  "bg-[var(--color-coral)]/45",       // 2
  "bg-[var(--color-coral)]",          // 3
];

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

export function StreakSection() {
  const grid = buildPattern();
  // Aggregate cell-count for the heatmap legend. Per-week / per-month
  // totals were removed when the homepage redesign cut the big-numbers
  // row — the section is now intentionally qualitative (look at the
  // heatmap, read the quote) rather than another stat-strip.
  const totalCells = grid.flat().reduce((s, v) => s + v, 0);

  return (
    <section className="flex flex-col gap-12">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
            fluentwith · ① habit
          </span>
          <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
            Speak <em className="font-light italic text-[var(--color-coral)]">every</em> day.
          </h3>
        </div>
        <p className="max-w-sm text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-right">
          Fluency is a frequency game, not an intensity game. Twelve weeks of
          fifteen minutes a day buries a year of weekend cramming.
        </p>
      </div>

      {/* Heatmap */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
            Last 12 weeks
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
            <span className="text-[var(--color-coral)]">●</span> today · {totalCells} cells
          </span>
        </div>
        <div className="overflow-x-auto">
          <div className="flex gap-3 pb-2">
            {/* Day labels column */}
            <div className="flex flex-col gap-[3px] pt-[18px]">
              {DAY_LABELS.map((d, i) => (
                <span
                  key={i}
                  className={`flex h-[14px] w-3 items-center justify-end pr-1 font-mono text-[9px] uppercase tracking-wider text-[var(--color-mute)] ${
                    i % 2 === 1 ? "opacity-100" : "opacity-0"
                  }`}
                >
                  {d}
                </span>
              ))}
            </div>
            {/* Heatmap cells */}
            <div className="flex gap-[3px]">
              {Array.from({ length: COLS }).map((_, c) => (
                <div key={c} className="flex flex-col gap-[3px]">
                  {/* Week-number tick — only on every 4th week */}
                  <span className="block h-[15px] font-mono text-[9px] tracking-wider text-[var(--color-mute)]">
                    {c % 4 === 0 ? `W${c + 1}` : ""}
                  </span>
                  {Array.from({ length: ROWS }).map((_, r) => {
                    const v = grid[r]![c]!;
                    const isToday = c === COLS - 1 && r === 4;
                    return (
                      <div
                        key={r}
                        title={
                          v === 0 ? "off day" : `${v * 6}-${(v + 1) * 6} min · day ${c * 7 + r + 1}`
                        }
                        className={`h-[14px] w-[14px] ${HEAT_COLORS[v]} ${
                          isToday ? "ring-2 ring-offset-1 ring-[var(--color-ink)]" : ""
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Pull-quote */}
      <figure className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-8">
        <div className="font-serif text-[64px] leading-[0.7] text-[var(--color-coral)] sm:text-[120px]">
          &ldquo;
        </div>
        <blockquote className="flex max-w-2xl flex-col gap-2">
          <p className="font-serif text-2xl italic leading-[1.3] text-[var(--color-ink)] sm:text-3xl">
            The streak isn&apos;t about discipline. It&apos;s about removing the question.
            You don&apos;t decide whether to practice — you just do the thing you do every day at 7am.
          </p>
          <figcaption className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
            from the fluentwith handbook
          </figcaption>
        </blockquote>
      </figure>
    </section>
  );
}

function Stat({
  big,
  unit,
  context,
}: {
  big: number | string;
  unit: string;
  context: string;
}) {
  const display = typeof big === "number" ? String(big) : big;
  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-3xl font-medium tabular-nums leading-none tracking-tight text-[var(--color-ink)] sm:text-6xl">
        {display}
      </span>
      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
        {unit}
      </span>
      <span className="text-xs leading-relaxed text-[var(--color-ink-2)] sm:text-sm">
        {context}
      </span>
    </div>
  );
}
// Kept for future use — the homepage cut the stat row but the helper
// is small and might come back when we have real aggregate numbers.
void Stat;

