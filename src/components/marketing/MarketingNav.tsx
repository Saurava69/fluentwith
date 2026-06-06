// Marketing nav — public pages (landing, /privacy, /terms, /help). Differs
// from HomeHeader because it doesn't depend on auth state and never shows
// account controls.

import Link from "next/link";
import { auth } from "@/lib/auth";
import { BrandLockup } from "./BrandLockup";

export async function MarketingNav() {
  const session = await auth();
  return (
    <header className="flex items-center justify-between">
      <Link href="/" aria-label="fluentwith home">
        <BrandLockup size={32} />
      </Link>
      <nav className="flex items-center gap-1.5 sm:gap-3 text-sm">
        <Link href="/blog" className="hidden text-[var(--color-ink-2)] hover:text-[var(--color-ink)] sm:inline">
          Blog
        </Link>
        <Link href="/help" className="hidden text-[var(--color-ink-2)] hover:text-[var(--color-ink)] sm:inline">
          Help
        </Link>
        {session?.user ? (
          <Link
            href="/app"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Open app
          </Link>
        ) : (
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}
