// Top-level loading shown during initial /app route resolution
// (auth lookup + onboarding check + page query). Mirrors the dashboard
// layout - header, mode-card grid, recent sessions strip - so users see
// a familiar shape, not a spinner.

import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

export default function AppLoading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      {/* Header strip */}
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>

      {/* Streak / quick stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonCard key={i} lines={1} />
        ))}
      </div>

      {/* Mode cards grid */}
      <div className="space-y-3">
        <Skeleton className="h-6 w-40" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} lines={2} />
          ))}
        </div>
      </div>
    </div>
  );
}
