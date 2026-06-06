// Loading skeleton for /app/report/[sessionId]. Mirrors the score-grid layout.

import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

export default function ReportLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <Skeleton className="h-8 w-64" />
      {/* Score rings row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-3 p-4 rounded-2xl border border-ink/10 bg-paper">
            <Skeleton className="h-20 w-20 rounded-full" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
      </div>
      {/* Tabs */}
      <div className="flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-md" />
        ))}
      </div>
      {/* Tab content */}
      <SkeletonCard lines={5} />
      <SkeletonCard lines={3} />
    </div>
  );
}
