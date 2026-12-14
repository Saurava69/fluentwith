// Chrome opens this URL when the user uninstalls the extension (set via
// chrome.runtime.setUninstallURL in extension/src/background/index.ts).
// The page is a short, anonymous churn survey — one required reason
// dropdown and one optional note. No PII, no sign-in, no tracking.

import type { Metadata } from "next";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { GoodbyeForm } from "./GoodbyeForm";

export const metadata: Metadata = {
  title: "Goodbye — fluentwith",
  description:
    "Help us improve by sharing one quick note on why you uninstalled the FluentWith extension. Anonymous — no sign-in required.",
  alternates: { canonical: "https://fluentwith.com/goodbye" },
  // Don't index — the page is a dead-end survey destination, not content
  // we want ranking in search.
  robots: { index: false, follow: false },
};

export default function GoodbyePage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string }>;
}) {
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <article className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Sorry to see you go.
          </h1>
          <p className="text-[var(--color-ink-2)]">
            One minute of feedback helps us build something you&apos;d want to come back
            to. No sign-in, no email, nothing identifiable — just one dropdown and
            an optional note.
          </p>
        </header>

        <GoodbyeForm searchParams={searchParams} />
      </article>

      <SiteFooter />
    </main>
  );
}
