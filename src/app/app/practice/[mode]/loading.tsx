// Loading skeleton for /app/practice/[mode]. The practice page does heavy
// client-side init (mic permission, recognition setup), so this skeleton
// mirrors the conversation layout: header + transcript pane + control bar.

import { Skeleton } from "@/components/ui/Skeleton";

export default function PracticeLoading() {
  return (
    <div className="flex flex-col min-h-screen">
      <div className="border-b border-ink/10 px-4 py-3">
        <div className="mx-auto max-w-4xl flex items-center justify-between gap-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>
      <div className="flex-1 mx-auto w-full max-w-4xl px-4 py-6 space-y-4">
        <Skeleton className="h-16 w-3/4 rounded-2xl" />
        <Skeleton className="h-20 w-2/3 rounded-2xl ml-auto" />
        <Skeleton className="h-16 w-3/4 rounded-2xl" />
      </div>
      <div className="border-t border-ink/10 px-4 py-4">
        <div className="mx-auto max-w-4xl flex items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-full" />
          <Skeleton className="h-12 flex-1 rounded-xl" />
          <Skeleton className="h-12 w-24 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
