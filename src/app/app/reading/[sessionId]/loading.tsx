// Loading for an active reading session. Mirrors the teleprompter + control bar.

import { Skeleton } from "@/components/ui/Skeleton";

export default function ReadingSessionLoading() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>
      <Skeleton className="h-80 w-full rounded-2xl" />
      <div className="flex justify-center gap-3">
        <Skeleton className="h-12 w-32 rounded-xl" />
        <Skeleton className="h-12 w-32 rounded-xl" />
      </div>
    </div>
  );
}
