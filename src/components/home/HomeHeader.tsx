// Server component - fetches the current Auth.js session and renders the
// home page header with a sign-in / sign-out control. Used from the home page.

import Link from "next/link";
import { History, LineChart, Sparkles } from "lucide-react";
import { auth, signOut } from "@/lib/auth";
import { BrandLockup } from "@/components/marketing/BrandLockup";
import { SignOutForm } from "@/components/home/SignOutForm";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export async function HomeHeader() {
  const session = await auth();

  return (
    <header className="flex items-center justify-between">
      <Link href="/" aria-label="fluentwith home">
        <BrandLockup size={32} />
      </Link>

      {session?.user ? (
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/app/drills"
            aria-label="Drills"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
          >
            <Sparkles className="h-4 w-4" /> <span className="hidden sm:inline">Drills</span>
          </Link>
          <Link
            href="/app/progress"
            aria-label="Progress"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
          >
            <LineChart className="h-4 w-4" /> <span className="hidden sm:inline">Progress</span>
          </Link>
          <Link
            href="/app/history"
            aria-label="History"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
          >
            <History className="h-4 w-4" /> <span className="hidden sm:inline">History</span>
          </Link>
          <ThemeToggle />
          <Link href="/account" aria-label="Account" title="Account">
            <UserChip name={session.user.name} email={session.user.email} image={session.user.image} />
          </Link>
          <SignOutForm
            signOutAction={async () => {
              "use server";
              await signOut({ redirectTo: "/" });
            }}
          />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Sign in
          </Link>
        </div>
      )}
    </header>
  );
}

function UserChip({
  name,
  email,
  image,
}: {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}) {
  const display = name || email || "";
  return (
    <div className="flex items-center gap-2 rounded-full bg-[var(--color-paper-2)] px-2 py-1 text-xs font-medium">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="h-5 w-5 rounded-full" />
      ) : (
        <div className="h-5 w-5 rounded-full bg-[var(--color-ink)] text-[10px] uppercase text-[var(--color-paper)] flex items-center justify-center">
          {display[0] || "·"}
        </div>
      )}
      <span className="hidden max-w-[14ch] truncate sm:inline">{display}</span>
    </div>
  );
}
