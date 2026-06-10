// /extension — public landing page for the FluentWith browser extension.
//
// SEO targets:
//   primary:    "english vocabulary chrome extension"
//   long-tail:  "save english words browser extension",
//               "chrome extension to save and practice vocabulary",
//               "spaced repetition chrome extension english",
//               "ielts vocabulary chrome extension"
//
// Why a standalone layout (not ModeLandingPage):
//   - The CTA points OUT to the Chrome Web Store, not into /app/practice.
//   - The schema is SoftwareApplication, not LearningResource.
//   - The "value props" need to talk about a tool, not a practice mode.
//
// The Web Store listing URL is published only after Google approves the
// submission. We read it from NEXT_PUBLIC_CHROME_STORE_URL so we can ship
// the page now and flip the env var when the listing goes live. While
// it's unset, the CTA falls back to the public source repo / a "coming
// soon" state that still looks intentional rather than broken.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CheckCircle2, Chrome, Lock, MousePointerClick, Sparkles } from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

const APP_URL = process.env.APP_URL || "https://fluentwith.com";
const STORE_URL = process.env.NEXT_PUBLIC_CHROME_STORE_URL ?? null;

export const metadata: Metadata = {
  title: "English Vocabulary Chrome Extension — Save Words from Any Webpage",
  description:
    "Free Chrome extension that lets you save English words from any webpage, look up definitions, translate, and practice them later with spaced-repetition flashcards and AI speaking drills on FluentWith.",
  alternates: { canonical: `${APP_URL}/extension` },
  keywords: [
    "english vocabulary chrome extension",
    "save english words extension",
    "vocabulary builder chrome extension",
    "english dictionary chrome extension",
    "spaced repetition chrome extension english",
    "ielts vocabulary chrome extension",
    "toefl vocabulary extension",
    "translate and save words extension",
    "english learning browser extension",
  ],
  openGraph: {
    title: "FluentWith Chrome Extension — Save English Words from Any Webpage",
    description:
      "Highlight any word, save it to your FluentWith library, and practice it later with spaced-repetition drills and AI speaking sessions.",
    type: "website",
    url: `${APP_URL}/extension`,
    images: [
      {
        // Reuses the standard logo OG until a dedicated extension hero
        // is shot. Once the screenshots from screenshot-brief.md exist,
        // swap to /og/extension.png (1200×630) for higher CTR on shares.
        url: "/fluentwithlogo.jpg",
        alt: "FluentWith — Save English Words browser extension",
      },
    ],
  },
};

const VALUE_PROPS: { icon: React.ComponentType<{ className?: string }>; title: string; body: string }[] = [
  {
    icon: MousePointerClick,
    title: "Highlight, save, done",
    body: "Select any word or sentence on any English webpage. A small chip appears with definition, translation, and a one-click Save. Adds to your FluentWith library in under a second.",
  },
  {
    icon: Sparkles,
    title: "Saved words become speaking practice",
    body: "Saved vocabulary feeds straight into your spaced-repetition queue and into AI conversation drills. The words you actually encountered show up in tomorrow's practice — not a generic list.",
  },
  {
    icon: Lock,
    title: "Private by design",
    body: "Lookups go directly from your browser to the dictionary service. The 'Explain' tab runs entirely on-device via Chrome's built-in AI. Only the Save action sends data to FluentWith — and only when you click it.",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "What does the FluentWith Chrome extension do?",
    a: "It lets you save English words and sentences from any webpage with one click. The chip that appears when you select text shows the definition (Free Dictionary API), a translation into your native language (MyMemory), and a plain-language explanation generated on-device. Saving a word adds it to your FluentWith library where you can practice with flashcards, spaced-repetition drills, and AI speaking sessions.",
  },
  {
    q: "Is the extension free?",
    a: "Yes. The extension is free, and FluentWith itself is free to sign up and use. No credit card. Look-up and translate work without an account; only Save needs you to be signed in to FluentWith.",
  },
  {
    q: "Which browsers does it support?",
    a: "Chrome 120+ (and Chromium-based browsers like Edge, Brave, Arc). The 'Explain simply' feature requires Chrome 138+ with on-device AI enabled — if your browser doesn't support it, the rest of the extension still works.",
  },
  {
    q: "How is this different from other vocabulary or dictionary extensions?",
    a: "Most save-words extensions stop at the save. FluentWith closes the loop: every word you save is automatically scheduled for spaced-repetition review and surfaces in AI speaking drills. You don't end up with a 400-word graveyard list — you actually use the words in conversation practice within a day or two.",
  },
  {
    q: "What data does the extension send?",
    a: "When you click Save: the selected word, the surrounding sentence, the page URL, and the page title — sent only to your FluentWith account. Look-ups and translations go directly to the dictionary / translation service. Explain runs entirely on your device. No analytics, no tracking, no remote code. Source is publicly readable.",
  },
  {
    q: "Does it work on Google Docs or Gmail?",
    a: "Google Docs renders text inside a <canvas>, so the browser's selection API can't read it — the chip won't appear there. Embedded iframes (Gmail compose, some readers) aren't covered in v1. Regular webpages, articles, news sites, blogs, Reddit, Twitter, Wikipedia, and YouTube descriptions all work.",
  },
  {
    q: "Is it good for IELTS / TOEFL preparation?",
    a: "Yes — saving vocabulary as you read English news, opinion pieces, and academic articles is one of the highest-leverage habits for IELTS and TOEFL. The spaced-repetition queue keeps the words from fading, and the AI speaking drills force you to use them out loud, which is exactly what the speaking sections test.",
  },
];

export default function ExtensionLandingPage() {
  // SoftwareApplication JSON-LD — triggers rich-result eligibility
  // (free-app badge, rating stars once we collect them) when this page
  // ranks for extension-related queries. The FAQPage block mirrors the
  // visible <details> below so the schema and the rendered DOM match.
  const url = `${APP_URL}/extension`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        "@id": `${url}#software`,
        name: "FluentWith — Save Words for English Practice",
        applicationCategory: "BrowserApplication",
        operatingSystem: "Chrome 120+, Edge, Brave, Arc",
        url,
        ...(STORE_URL ? { downloadUrl: STORE_URL, installUrl: STORE_URL } : {}),
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        publisher: {
          "@type": "Organization",
          name: "FluentWith",
          url: APP_URL,
        },
        description:
          "Save English words from any webpage. Look up definitions, translate, and practice them later with spaced-repetition flashcards and AI speaking drills.",
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: FAQS.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  // Primary CTA: Web Store if approved, otherwise a soft secondary CTA
  // pointing to /login so the page still has a working action while the
  // listing is in review.
  const primaryCta = STORE_URL
    ? { href: STORE_URL, label: "Add to Chrome — free", external: true }
    : { href: "/login", label: "Try FluentWith free", external: false };

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-12 px-4 pb-16 pt-6 sm:gap-16 sm:px-6 sm:pt-10">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      <MarketingNav />

      {/* Hero — H1 carries the target keyword. The chrome icon sits to
          the left of the H1 on desktop so the page reads visually as
          "this is a browser extension" before the user even reads. */}
      <section className="flex flex-col items-center gap-6 pt-4 text-center sm:gap-8 sm:pt-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1 text-xs uppercase tracking-[0.18em] text-[var(--color-mute)]">
          <Chrome className="h-3.5 w-3.5" />
          Chrome extension · free
        </div>
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          Save English words from any webpage. Practice them tomorrow.
        </h1>
        <p className="max-w-2xl text-base text-[var(--color-ink-2)] sm:text-lg">
          The FluentWith browser extension lets you highlight any word or sentence on the web,
          look it up, translate it, and save it to your vocabulary library — where it
          automatically becomes spaced-repetition flashcards and AI speaking drills.
        </p>
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          {primaryCta.external ? (
            <a
              href={primaryCta.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              {primaryCta.label} <ArrowUpRight className="h-4 w-4" />
            </a>
          ) : (
            <Link
              href={primaryCta.href}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              {primaryCta.label} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          {!STORE_URL && (
            <span className="text-xs text-[var(--color-mute)]">
              Extension launching on the Chrome Web Store soon.
            </span>
          )}
        </div>
        <p className="text-xs text-[var(--color-mute)]">
          Works with Chrome, Edge, Brave, Arc · Chrome 120+
        </p>
      </section>

      {/* Value props — three keyword-rich H3s. */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {VALUE_PROPS.map((p) => (
          <article
            key={p.title}
            className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5"
          >
            <p.icon className="h-5 w-5 text-[var(--color-coral)]" />
            <h3 className="text-base font-semibold tracking-tight">{p.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{p.body}</p>
          </article>
        ))}
      </section>

      {/* "How it works" — numbered prose so Google can extract the
          step list as a structured snippet. Each step intentionally
          starts with a verb. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          How the extension works
        </h2>
        <ol className="flex flex-col gap-3 text-base leading-relaxed text-[var(--color-ink-2)]">
          {[
            "Install the FluentWith extension from the Chrome Web Store.",
            "Open any English webpage — an article, Reddit thread, blog post, Twitter, Wikipedia, news site.",
            "Select a word or sentence. A small floating chip appears next to your selection.",
            "Click for definition (with IPA and examples), translation into your native language, or a plain-language explanation generated on-device.",
            "Click Save. The word goes to your FluentWith library with the surrounding sentence, page URL, and title for context.",
            "Open fluentwith.com to practice — spaced-repetition flashcards review the words on schedule, and AI speaking drills work them into conversation.",
          ].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="font-mono text-xs text-[var(--color-mute)] sm:pt-1">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Long-form body — the keyword-rich prose Google reads. ~450 words
          across these paragraphs; covers vocabulary builder, IELTS,
          spaced repetition, and the "why other extensions don't stick"
          angle so we sit on the right cluster. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-4">
        <h2 className="text-2xl font-semibold tracking-tight">
          Why a vocabulary extension that&apos;s tied to speaking practice
        </h2>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Most English learners read more English than they speak. Articles, Reddit, work emails,
          documentation, captions, news. Every day, dozens of new words and phrases pass through —
          and almost all of them slip away. You see <em>contingent</em>, you sort of get it from
          context, you keep reading, and a week later you couldn&apos;t use it in a sentence.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Save-words browser extensions exist, but most of them just dump the word into a
          forgotten list. The FluentWith Chrome extension is built on a different bet: a saved
          word is only useful if you actually <em>review it on schedule</em> and <em>say it out
          loud</em> in a real sentence. That&apos;s why every word you save flows directly into
          spaced-repetition flashcards (so it comes back at the moment you&apos;re about to forget
          it) and into AI speaking drills (so the next time you have a casual or interview
          conversation with the FluentWith AI, the word naturally surfaces).
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          The extension is especially useful for IELTS and TOEFL candidates, who need to grow
          academic vocabulary fast. Save while you read The Economist, The Guardian, Aeon,
          Wikipedia, or any technical blog. By exam day, the words you saved aren&apos;t a list — they&apos;re
          things you&apos;ve already said out loud in twenty different contexts. That&apos;s the difference
          between recognising a word and owning it.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Privacy was a hard constraint. The extension only does anything when you actively
          select text. Look-ups go directly from your browser to the public Free Dictionary API
          and MyMemory translation service — FluentWith&apos;s servers never see them. The &ldquo;Explain
          simply&rdquo; feature uses Chrome&apos;s built-in on-device AI (Chrome 138+), so the explanation
          generation happens entirely on your computer. Only the Save action sends anything to
          FluentWith, and it sends only what you&apos;d expect: the word, the sentence, the page URL,
          the title. No background reading. No analytics. No remote code. The source is publicly
          readable and the bundle on the Chrome Web Store is built from it.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Free. The extension is free, FluentWith is free to sign up, and the speaking practice
          and SRS reviews are free to use. Connect the extension to your account using a
          personal access token (revocable any time) so the extension never sees your login.
        </p>
      </section>

      {/* FAQ — visible content matching FAQPage JSON-LD. */}
      <section className="flex flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Frequently asked questions
        </h2>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {FAQS.map((f) => (
            <details
              key={f.q}
              className="group rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 [&>summary]:cursor-pointer"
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

      {/* Cross-link to mode landing pages — mirror the internal-link
          pattern from ModeLandingPage so PageRank flows through the
          marketing cluster uniformly. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-3 text-center text-sm text-[var(--color-mute)]">
        <p>
          Pair the extension with focused speaking practice:{" "}
          <Link href="/practice/casual-english" className="underline hover:text-[var(--color-ink)]">Casual</Link>
          {" · "}
          <Link href="/practice/interview-english" className="underline hover:text-[var(--color-ink)]">Interview</Link>
          {" · "}
          <Link href="/practice/business-english" className="underline hover:text-[var(--color-ink)]">Business</Link>
          {" · "}
          <Link href="/practice/english-pronunciation" className="underline hover:text-[var(--color-ink)]">Pronunciation</Link>
          {" · "}
          <Link href="/" className="underline hover:text-[var(--color-ink)]">all modes</Link>
        </p>
      </section>

      {/* Bottom CTA — repeat of the hero action. */}
      <section className="flex flex-col items-center gap-4 text-center">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
          Stop losing the English words you read.
        </h2>
        <p className="max-w-xl text-sm text-[var(--color-ink-2)]">
          Install the extension, save what you encounter, and practice it tomorrow.
        </p>
        {primaryCta.external ? (
          <a
            href={primaryCta.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            {primaryCta.label} <ArrowUpRight className="h-4 w-4" />
          </a>
        ) : (
          <Link
            href={primaryCta.href}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            {primaryCta.label} <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </section>

      <SiteFooter />
    </main>
  );
}
