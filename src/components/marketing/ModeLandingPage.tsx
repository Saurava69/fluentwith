// Shared layout for SEO-targeted landing pages under /practice/*.
//
// Each page has the same shape — H1 with target keyword, intro, value
// props, "how it works", FAQ, CTA — so we render them through a single
// component fed a config object. New mode = one new config + one new
// route file under /practice/<slug>/page.tsx.
//
// Why a shared layout: every landing page shares 80% of its DOM, so reuse
// keeps the SEO consistency tight (same H2/H3 pattern, same JSON-LD shape,
// same internal-link structure pointing back to "/").

import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export interface ModeLandingConfig {
  /** Slug under /practice/ — e.g. "interview-english". Used in URL + canonical. */
  slug: string;
  /** Primary target keyword, used as the H1 verbatim. */
  h1: string;
  /** Subtitle paragraph below the H1. Front-load secondary keywords. */
  intro: string;
  /** Mode id in src/lib/modes.ts that this page deep-links to. */
  modeId: "casual" | "interview" | "workplace" | "travel" | "networking" | "debate" | "storytelling" | "reading";
  /** Three value-prop cards (h3 + body). Keep h3s keyword-rich. */
  valueProps: { title: string; body: string }[];
  /** Plain-prose body section — the "main content" Google looks for.
   *  Aim for 400+ words across these paragraphs. */
  bodyParagraphs: string[];
  /** FAQ entries. Doubled into FAQPage JSON-LD + visible <details> so the
   *  rendered page matches the schema. Each Q should be a real long-tail
   *  search query. */
  faqs: { q: string; a: string }[];
}

export function ModeLandingPage({ config }: { config: ModeLandingConfig }) {
  const ctaHref = `/login?next=${encodeURIComponent(`/app/practice/${config.modeId}?difficulty=intermediate`)}`;

  // JSON-LD: WebPage + LearningResource (specific to educational pages) +
  // FAQPage. The graph keeps them tied to one URL.
  const url = `https://fluentwith.com/practice/${config.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: config.h1,
        description: config.intro,
        isPartOf: { "@id": "https://fluentwith.com/#webapp" },
      },
      {
        "@type": "LearningResource",
        "@id": `${url}#learningresource`,
        name: config.h1,
        description: config.intro,
        url,
        learningResourceType: "Interactive Practice",
        educationalLevel: "B1, B2, C1 (CEFR)",
        teaches: "English speaking, fluency, pronunciation, conversation skills",
        inLanguage: "en",
        isAccessibleForFree: true,
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: config.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-12 px-4 pb-16 pt-6 sm:gap-16 sm:px-6 sm:pt-10">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      <MarketingNav />

      {/* Hero — H1 is the target keyword, verbatim. */}
      <section className="flex flex-col items-center gap-6 pt-4 text-center sm:gap-8 sm:pt-8">
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          {config.h1}
        </h1>
        <p className="max-w-2xl text-base text-[var(--color-ink-2)] sm:text-lg">
          {config.intro}
        </p>
        <Link
          href={ctaHref}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          Start practicing — free <ArrowRight className="h-4 w-4" />
        </Link>
        <p className="text-xs text-[var(--color-mute)]">No credit card. Sign in with Google.</p>
      </section>

      {/* Value props — three keyword-rich H3 cards. */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {config.valueProps.map((p) => (
          <article
            key={p.title}
            className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-white p-5"
          >
            <CheckCircle2 className="h-5 w-5 text-[var(--color-coral)]" />
            <h3 className="text-base font-semibold tracking-tight">{p.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{p.body}</p>
          </article>
        ))}
      </section>

      {/* Long-form body — the meat that Google reads. Each paragraph gets
         its own <p> for readability + so headings can be added later
         without breaking the existing markup. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-4">
        {config.bodyParagraphs.map((p, i) => (
          <p key={i} className="text-base leading-relaxed text-[var(--color-ink-2)]">{p}</p>
        ))}
      </section>

      {/* FAQ — visible content matching FAQPage JSON-LD. */}
      <section className="flex flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Frequently asked questions
        </h2>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {config.faqs.map((f) => (
            <details
              key={f.q}
              className="group rounded-2xl border border-[var(--color-line)] bg-white p-5 [&>summary]:cursor-pointer"
            >
              <summary className="flex items-center justify-between gap-4 text-base font-semibold tracking-tight">
                {f.q}
                <span className="text-[var(--color-mute)] transition-transform group-open:rotate-180">▾</span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-[var(--color-ink-2)]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Internal-link block — points back to the homepage and to sister
         landing pages. Boosts internal PageRank distribution + helps
         Google discover the cluster. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-3 text-center text-sm text-[var(--color-mute)]">
        <p>
          More ways to practice English speaking with AI:{" "}
          <Link href="/" className="underline hover:text-[var(--color-ink)]">all modes</Link>
          {" · "}
          <Link href="/practice/interview-english" className="underline hover:text-[var(--color-ink)]">interview English practice</Link>
          {" · "}
          <Link href="/practice/business-english" className="underline hover:text-[var(--color-ink)]">business English</Link>
          {" · "}
          <Link href="/practice/english-pronunciation" className="underline hover:text-[var(--color-ink)]">pronunciation practice</Link>
        </p>
      </section>

      {/* Bottom CTA */}
      <section className="flex flex-col items-center gap-4 text-center">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
          Ready to start?
        </h2>
        <Link
          href={ctaHref}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          Start practicing — free <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <SiteFooter />
    </main>
  );
}
