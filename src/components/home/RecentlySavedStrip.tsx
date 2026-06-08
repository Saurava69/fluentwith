// Horizontal scroller of the user's most recent saved items. Shown on
// the home dashboard so users see their growing word library at a
// glance and have a one-click path back into review.
//
// Server component — receives the rows directly (page already loaded
// them). Empty state nudges the user toward the extension or video,
// depending on what's faster for them.

import Link from "next/link";
import { Bookmark, ArrowRight } from "lucide-react";
import type { SavedItemRow } from "@/lib/db/schema/video";

interface Props {
  items: SavedItemRow[];
}

export function RecentlySavedStrip({ items }: Props) {
  if (items.length === 0) {
    return (
      <section className="flex flex-col gap-3">
        <SectionHeader title="Saved words" subtitle="Your library starts the moment you save your first word." />
        <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 text-center text-sm text-[var(--color-ink-2)]">
          <p>
            Tap a word in any video, or install the extension to save words from any webpage.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/app/video"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-paper)]"
            >
              Start a video <ArrowRight className="h-3 w-3" />
            </Link>
            <Link
              href="/account/extension"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]"
            >
              Install extension
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="Saved words"
        subtitle="Tap to review."
        right={
          <Link
            href="/app/saved"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            View all <ArrowRight className="h-3 w-3" />
          </Link>
        }
      />
      {/* Single responsive grid: 2 cols on mobile, 3 on small screens,
          6 on lg+. No horizontal scroller anywhere — a scrollbar on a
          desktop strip looks broken under 6 cards, and the
          neg-margin/padding bleed pattern was leaking a viewport-level
          horizontal scroll on Home. Cap at 6 visible; "View all →" in
          the section header takes the user to the full library. */}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {items.slice(0, 6).map((item) => (
          <li key={item.id}>
            <SavedCard item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SectionHeader({
  title,
  subtitle,
  right,
}: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)] sm:text-sm">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm text-[var(--color-ink-2)]">{subtitle}</p>
        )}
      </div>
      {right}
    </div>
  );
}

function masteryColor(item: SavedItemRow): string {
  const c = item.srsCorrectCount;
  const w = item.srsIncorrectCount;
  if (c >= 3 && w <= c / 2) return "var(--color-good, #2d8f5d)";
  if (c > 0) return "#d4a73a";
  if (w > 0) return "var(--color-bad, #c0392b)";
  return "var(--color-line)";
}

/** Saved-item tile. Lives inside a responsive grid; the parent decides
 *  how many columns. The card itself is always full-width within its
 *  cell so there's no fixed-pixel widths fighting the grid. */
function SavedCard({ item }: { item: SavedItemRow }) {
  return (
    <Link
      href={`/app/saved/review?ids=${item.id}`}
      className="group flex h-full w-full flex-col gap-1 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-3 transition hover:border-[var(--color-ink-2)]"
    >
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: masteryColor(item) }} />
        <Bookmark className="h-3 w-3 shrink-0 text-[var(--color-mute)]" />
      </div>
      <span className="line-clamp-2 text-sm font-medium tracking-tight">
        {item.surface}
      </span>
      <span className="mt-auto text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
        {item.kind === "word" ? "Word" : "Sentence"}
      </span>
    </Link>
  );
}
