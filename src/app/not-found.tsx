import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export default function NotFound() {
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-12 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--color-mute)]">404</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">This page wandered off.</h1>
        <p className="max-w-md text-sm text-[var(--color-ink-2)]">
          The link might be old, or the page never existed. Either way - let&apos;s get you back to a working one.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full bg-[var(--color-ink)] px-5 py-2 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            Home
          </Link>
          <Link
            href="/help"
            className="inline-flex items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-5 py-2 text-sm font-medium hover:bg-[var(--color-line)]"
          >
            Help
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
