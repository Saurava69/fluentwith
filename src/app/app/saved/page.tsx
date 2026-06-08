// /app/saved - list of every word + sentence the user has saved across
// all video sessions.
//
// Server component pre-loads the first page. Filter / search updates
// re-fetch via the GET /api/saved-items endpoint client-side. We don't
// stream the full list upfront because users with weeks of practice
// will accumulate hundreds of saves.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { countDueForReview, countSavedByKind, listSavedItems } from "@/lib/db/queries/savedItems";
import { PageTitle } from "@/components/nav/PageTitle";
import { SavedListClient } from "./SavedListClient";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  // Pre-load the first 50 + the per-kind counts + the due-now count for
  // the "Review N due" pill in the list header.
  const [items, counts, dueCount] = await Promise.all([
    listSavedItems(userId, { limit: 50 }),
    countSavedByKind(userId),
    countDueForReview(userId),
  ]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6">
      <PageTitle title="Saved" />

      {/* Stats bar. Mobile: single line. Desktop: card with bigger numbers. */}
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 sm:py-4">
        <div className="flex items-baseline justify-between gap-3 text-sm sm:gap-6">
          <Stat label="Total" value={counts.total} />
          <Stat label="Words" value={counts.word} />
          <Stat label="Sentences" value={counts.sentence} />
        </div>
      </div>

      <SavedListClient initialItems={items} initialDueCount={dueCount} />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-start gap-0.5 sm:gap-1">
      <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">{label}</span>
      <span className="text-lg font-semibold tracking-tight text-[var(--color-ink)] sm:text-2xl">{value}</span>
    </div>
  );
}
