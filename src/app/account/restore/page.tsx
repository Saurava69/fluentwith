// /account/restore - entry point for users who previously requested
// deletion and have signed back in within the 30-day grace period.
//
// Two clear actions:
//   • Restore - clears users.deletedAt, drops the user back into /app
//     with all their data intact.
//   • Permanently delete now - runs the immediate cascade + signs out.
//
// The page is a server component that re-checks the deletion state, so
// stale tabs / replays can't render a confusing "you're pending deletion"
// screen for a user who already restored elsewhere.

import { redirect } from "next/navigation";
import Link from "next/link";
import { requireAuthAllowDeleted } from "@/lib/requireAuth";
import { getDeletedAt } from "@/lib/db/queries/users";
import { RestoreActions } from "./RestoreActions";

export const dynamic = "force-dynamic";

export default async function RestorePage() {
  // Use the allow-deleted variant: this is the ONE page where a soft-
  // deleted user is supposed to land. Plain requireAuth would bounce them
  // to /account/restore in an infinite loop.
  const { userId } = await requireAuthAllowDeleted("/account/restore");
  const deletedAt = await getDeletedAt(userId);

  // If the user is NOT pending deletion (e.g., they hit this URL by
  // bookmark or accident), bounce them to the app.
  if (!deletedAt) redirect("/app");

  // Compute the purge cutoff. The cron uses a 30-day window from
  // deletedAt; show the user when their data will actually be wiped if
  // they don't act.
  const purgeAt = new Date(deletedAt.getTime() + 30 * 24 * 3600_000);
  const daysLeft = Math.max(0, Math.ceil((purgeAt.getTime() - Date.now()) / (24 * 3600_000)));

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-8 sm:gap-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Welcome back.
        </h1>
        <p className="text-sm text-[var(--color-ink-2)] sm:text-base">
          You requested to delete this account on{" "}
          <strong>
            {deletedAt.toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </strong>
          . It&apos;s scheduled for permanent deletion in{" "}
          <strong>{daysLeft} day{daysLeft === 1 ? "" : "s"}</strong>.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
        <h2 className="text-base font-semibold tracking-tight">What would you like to do?</h2>
        <p className="mt-1 text-sm text-[var(--color-ink-2)]">
          Pick one. We won&apos;t let you keep using the app while it&apos;s pending deletion - that would just
          mean you lose your work on the purge date.
        </p>

        <div className="mt-5 flex flex-col gap-3">
          <RestoreActions />
        </div>
      </section>

      <p className="text-center text-xs text-[var(--color-mute)]">
        If you didn&apos;t request this deletion, restoring is safe - your data is untouched until the
        purge date.{" "}
        <Link href="/help" className="underline hover:text-[var(--color-ink)]">Get help</Link>
      </p>
    </main>
  );
}
