// Page title — shared <h1> + optional right-side action slot. Replaces
// the per-page back-only headers (which are now redundant: the global
// nav handles "where am I" + "go back"). Pages render this at the top
// of their body in place of the old <header> block.
//
// Usage:
//   <PageTitle title="Saved" right={<ReviewDuePill />} />

import type { ReactNode } from "react";

interface Props {
  title: string;
  /** Optional accessory rendered on the right side at the same baseline
   *  as the title. Used for things like the "Review N due" pill on
   *  /app/saved or filter chips on /app/history. */
  right?: ReactNode;
  /** Optional small subtitle / kicker rendered above the title. Use
   *  sparingly - prefer plain titles. */
  kicker?: string;
}

export function PageTitle({ title, right, kicker }: Props) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        {kicker && (
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
            {kicker}
          </span>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)] sm:text-3xl">
          {title}
        </h1>
      </div>
      {right}
    </div>
  );
}
