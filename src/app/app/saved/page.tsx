// /app/saved - list of every word + sentence the user has saved across
// all video sessions.
//
// Server component pre-loads the first page. Filter / search updates
// re-fetch via the GET /api/saved-items endpoint client-side. We don't
// stream the full list upfront because users with weeks of practice
// will accumulate hundreds of saves.

import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { countSavedByKind, listSavedItems } from "@/lib/db/queries/savedItems";
import { SavedListClient } from "./SavedListClient";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  // Pre-load the first 50 + the per-kind counts. Subsequent filter / search
  // changes re-fetch via the API.
  const [items, counts] = await Promise.all([
    listSavedItems(userId, { limit: 50 }),
    countSavedByKind(userId),
  ]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Home</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Saved</h1>
        <span className="w-10" />
      </header>

      {/* Stats bar. Mobile: single line. Desktop: card with bigger numbers. */}
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 sm:py-4">
        <div className="flex items-baseline justify-between gap-3 text-sm sm:gap-6">
          <Stat label="Total" value={counts.total} />
          <Stat label="Words" value={counts.word} />
          <Stat label="Sentences" value={counts.sentence} />
        </div>
      </div>

      <SavedListClient initialItems={items} />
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
