// MarketingNav — public-page header.
//
// Used on landing, /privacy, /terms, /help, etc. Differs from
// HomeHeader in that it doesn't depend on auth state for its layout
// and never shows account controls (we link to /app when signed in,
// otherwise to /login).
//
// Aesthetic: matches the editorial / magazine direction of the
// homepage redesign. Tracked small-caps nav links with the brand
// lockup on the left and a thin hairline rule below. The "live"
// pulse on the right is the one micro-motion in the header — it
// connects the page back to the homepage's masthead idea without
// re-introducing the affected "FLUENTWITH · VOL.1 · 2026" ribbon
// that we cut earlier.
//
// Sign-in CTA is intentionally outlined rather than filled. The
// homepage hero has a high-contrast primary CTA below the H1; if
// the nav button were ALSO solid, the first viewport would have
// two competing primary actions. The outlined nav button reads
// as "your shortcut, but the H1 below is the main move".

import Link from "next/link";
import { auth } from "@/lib/auth";
import { BrandLockup } from "./BrandLockup";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export async function MarketingNav() {
  const session = await auth();
  const ctaHref = session?.user ? "/app" : "/login";
  const ctaLabel = session?.user ? "Open app" : "Sign in";

  return (
    <header className="flex flex-col gap-4 pt-2 sm:gap-5 sm:pt-3">
      {/* Top status rail — replaces the FLUENTWITH · VOL.1 masthead
          ribbon we cut. Tiny tracked-out mono, hairline below, with
          the "live" pulse on the right. Hidden on small viewports
          where it'd compete with the brand for vertical space. */}
      <div className="hidden items-center justify-between border-b border-[var(--color-line)] pb-2 font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--color-mute)] sm:flex">
        <span>fluentwith · english speaking · ai</span>
        <span className="flex items-center gap-1.5">
          <span className="relative inline-flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-coral)] opacity-50" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-coral)]" />
          </span>
          live
        </span>
      </div>

      {/* Main header row */}
      <nav className="flex items-center justify-between gap-3">
        {/* Brand block — wordmark always shown so the brand name lives
            in the nav even when the rest of the page doesn't repeat
            it. Hover lifts the wordmark very slightly. */}
        <Link
          href="/"
          aria-label="fluentwith home"
          className="group inline-flex items-center gap-2.5"
        >
          <BrandLockup iconOnly size={22} />
          <span className="text-base font-semibold tracking-tight text-[var(--color-ink)] transition-colors group-hover:text-[var(--color-coral)] sm:text-lg">
            fluentwith
          </span>
        </Link>

        {/* Right cluster — small-caps nav links + theme toggle +
            outlined CTA. The toggle sits between the nav links and
            the CTA so it reads as a settings affordance rather than
            a primary action. */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <NavLink href="/blog">Blog</NavLink>
          <NavLink href="/help">Help</NavLink>
          <ThemeToggle />
          <Link
            href={ctaHref}
            className="ml-1 inline-flex items-center gap-1.5 border border-[var(--color-line)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] transition hover:border-[var(--color-coral)] hover:bg-[var(--color-coral)] hover:text-[var(--color-paper)] sm:px-4 sm:py-2 sm:text-sm"
          >
            {ctaLabel}
          </Link>
        </div>
      </nav>
    </header>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="hidden font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)] transition hover:text-[var(--color-ink)] sm:inline-flex sm:items-center sm:px-2 sm:py-1.5 sm:text-[11px]"
    >
      {children}
    </Link>
  );
}
