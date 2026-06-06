// Skeleton primitives — used by loading.tsx files at every route.
//
// The point of a skeleton is "show me the SHAPE of the page so I know
// something is coming, and the layout doesn't shift when content lands."
// We use a soft shimmer that's subtle in light mode and not distracting.
//
// Tailwind v4: relies on `animate-pulse` (built-in) plus our paper/ink
// theme tokens.

import { cn } from "@/lib/utils/cn";

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Tailwind sizing utilities, e.g. "h-4 w-32". */
  className?: string;
}

export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-pulse rounded-md bg-ink/10",
        className,
      )}
      {...props}
    />
  );
}

/** A placeholder for a one-line text block. */
export function SkeletonText({ className }: { className?: string }) {
  return <Skeleton className={cn("h-4 w-full", className)} />;
}

/** A placeholder for a card. Renders a stack of muted bars inside a bordered
 *  container that matches the production card shape. */
export function SkeletonCard({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={cn("rounded-2xl border border-ink/10 bg-paper p-6 space-y-3", className)}>
      <Skeleton className="h-5 w-2/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "h-4 w-1/2" : "h-4 w-full"} />
      ))}
    </div>
  );
}

/** A placeholder for a list row. */
export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-4 rounded-xl border border-ink/10 bg-paper p-4", className)}>
      <Skeleton className="h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
      <Skeleton className="h-8 w-20 rounded-md" />
    </div>
  );
}
