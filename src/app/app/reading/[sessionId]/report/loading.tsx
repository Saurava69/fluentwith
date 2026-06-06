// Loading for the reading-session report.

import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

export default function ReadingReportLoading() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-6">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-3 p-4 rounded-2xl border border-ink/10 bg-paper">
            <Skeleton className="h-16 w-16 rounded-full" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
      </div>
      <SkeletonCard lines={6} />
      <SkeletonCard lines={3} />
    </div>
  );
}
