// Loading skeleton for /app/history. Matches the list+sparkline layout.

import { Skeleton, SkeletonRow } from "@/components/ui/Skeleton";

export default function HistoryLoading() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-32 w-full rounded-2xl" />
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </div>
    </div>
  );
}
