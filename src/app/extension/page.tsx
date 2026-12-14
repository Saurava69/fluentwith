// /extension — public landing page for the FluentWith browser extension.
//
// Positioning (broadened in 2026-06):
//   The extension helps users *understand any English they read or watch
//   on the web* — translate, look up, explain on-device, and (optionally)
//   save selections to a vocabulary library that flows into spaced-
//   repetition flashcards and AI speaking drills. The save-and-practice
//   loop is one card among several, not the headline. Translate and the
//   YouTube-caption interactions lead because that's what users actually
//   search for ("translate any sentence", "youtube caption translator",
//   "english dictionary chrome extension").
//
// SEO targets (front-loaded into title + headline + first paragraph):
//   primary:    "translate english chrome extension"
//   long-tail:  "youtube caption translator extension",
//               "english dictionary chrome extension",
//               "on-device ai translator chrome",
//               "spaced repetition vocabulary chrome extension",
//               "ielts vocabulary chrome extension"
//
// Why a standalone layout (not ModeLandingPage):
//   - The CTA points OUT to the Chrome Web Store, not into /app/practice.
//   - The schema is SoftwareApplication, not LearningResource.
//   - The "value props" need to talk about a tool, not a practice mode.
//
// The Web Store listing went live in June 2026 at the URL stored in
// NEXT_PUBLIC_CHROME_STORE_URL (read via the shared storeUrl util so a
// future URL change, UTM tag, or conditional logic only edits one
// file). When the env var is set, the CTA renders "Add to Chrome —
// free" and the JSON-LD carries downloadUrl/installUrl. When unset
// (misconfigured deploy), the CTA falls back to /login and a small
// "launching soon" pill renders below it — the safety net.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Brain, Chrome, Languages, Lock, Youtube } from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { CHROME_STORE_URL } from "@/lib/extension/storeUrl";

const APP_URL = process.env.APP_URL || "https://fluentwith.com";
const STORE_URL = CHROME_STORE_URL;
// Public source repository for the extension. The bundle on the Chrome
// Web Store is built reproducibly from this exact source. Reviewers and
// privacy-conscious users can audit the code before installing.
const SOURCE_URL = "https://github.com/Saurava69/FluentWithExtension";

export const metadata: Metadata = {
  title: "Translate Any Sentence on the Web — FluentWith Chrome Extension",
  description:
    "Free Chrome extension. Translate any word or sentence, look up definitions, click any word in a YouTube caption, and explain text on-device with Chrome AI. Optional: save what's worth practicing.",
  alternates: { canonical: `${APP_URL}/extension` },
  keywords: [
    "translate english chrome extension",
    "youtube caption translator",
    "english dictionary chrome extension",
    "translate any sentence",
    "on-device ai translator chrome",
    "english learning browser extension",
    "vocabulary builder chrome extension",
    "spaced repetition chrome extension english",
    "ielts vocabulary chrome extension",
    "explain english text chrome extension",
  ],
  openGraph: {
    title: "FluentWith Chrome Extension — Translate, Explain, and Learn English",
    description:
      "Translate any word or sentence on the web. Click any word in a YouTube caption to look it up. Explain on-device with Chrome AI. Save what you actually want to practice.",
    type: "website",
    url: `${APP_URL}/extension`,
    images: [
      {
        // Reuses the standard logo OG until a dedicated extension hero
        // is shot. Once the screenshots from screenshot-brief.md exist,
        // swap to /og/extension.png (1200×630) for higher CTR on shares.
        url: "/fluentwithlogo.jpg",
        alt: "FluentWith — translate, explain and learn English browser extension",
      },
    ],
  },
};

const VALUE_PROPS: { icon: React.ComponentType<{ className?: string }>; title: string; body: string }[] = [
  {
    icon: Languages,
    title: "Translate any word or sentence",
    body: "Highlight a single word or a full sentence on any English webpage. The chip translates into your native language (Hindi, Spanish, French, German, Portuguese, Japanese, Chinese, Arabic, Russian) — direct from your browser to the translation service. We never see the request.",
  },
  {
    icon: Youtube,
    title: "Click any word in a YouTube caption",
    body: "On YouTube, click any word inside a caption to look it up — the video pauses, the popover opens. A small AI icon at the top-right of the caption translates or explains the whole line. Saved captions link back to the exact frame so you can replay the moment you learned the word.",
  },
  {
    icon: Brain,
    title: "Practice what's worth practicing",
    body: "Optional: save a word to your FluentWith library and it automatically becomes a spaced-repetition flashcard and shows up in AI speaking drills. The vocabulary you actually encountered ends up in your speech — not stuck in a forgotten list.",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "What does the FluentWith Chrome extension do?",
    a: "It helps you understand any English text you meet on the web. Highlight a word or sentence on any page (or click a word inside a YouTube caption) and the chip shows: a translation into your native language, a dictionary definition with IPA pronunciation, and a plain-language explanation generated on-device by Chrome's built-in AI. Saving is optional — when you do save, the word feeds straight into spaced-repetition flashcards and AI speaking drills on FluentWith.",
  },
  {
    q: "Does Translate need an account?",
    a: "No. Translate, Look up, and Explain all work without a FluentWith account. Only the optional Save action — sending the word to your vocabulary library — requires you to be signed in.",
  },
  {
    q: "What languages does Translate support?",
    a: "The Options page exposes nine native languages: Hindi, Spanish, French, German, Portuguese, Japanese, Chinese, Arabic, and Russian. Translation runs through MyMemory, which supports many more language pairs in the back end — we ship the dropdown with the most-requested ones for English learners and add to the list as users ask.",
  },
  {
    q: "Does it really work on YouTube?",
    a: "Yes — fully. Click any word in a YouTube caption to look it up (the video pauses; closing the popover resumes from the same frame). A small AI icon at the top-right of the caption box translates or explains the whole line in one click. When you save a caption, the link includes the timestamp so you can replay the exact moment.",
  },
  {
    q: "Is the extension free?",
    a: "Yes. The extension is free, and FluentWith itself is free to sign up and use. No credit card. Translate, Look up, and Explain work without an account; only Save needs you to be signed in to FluentWith.",
  },
  {
    q: "Which browsers does it support?",
    a: "Chrome 120+ and Chromium-based browsers (Edge, Brave, Arc). Explain prefers Chrome's on-device AI (Chrome 138+ with the built-in Prompt API enabled). If your browser doesn't support on-device AI and you're signed into FluentWith, Explain falls back to a server-side model. If neither is available, the Explain tab is hidden silently — Translate, Look up, and Save still work normally.",
  },
  {
    q: "How is this different from other translator or dictionary extensions?",
    a: "Three things. First, sentence-level translation — most dictionary extensions only handle single words; we translate full sentences in the same chip. Second, Explain prefers Chrome's on-device Prompt API, so when your browser supports it the paraphrase is generated entirely on your computer with no network roundtrip; if your browser doesn't support on-device AI we fall back to a server-side model (only when you're signed in). Third, the optional practice loop — when you do save, the word automatically becomes a spaced-repetition flashcard and surfaces in AI speaking drills, so vocabulary actually ends up in your speech rather than in a forgotten list.",
  },
  {
    q: "What data does the extension send?",
    a: "Translation requests carry only the selected text plus a target-language code; they go directly from your browser to MyMemory. Look-ups go directly to the Free Dictionary API. Explain runs on-device when your browser supports it (Chrome 138+); when it doesn't and you're signed into FluentWith, the selected text is sent to our server-side model — that's the only path where Explain text leaves your device, and it requires you to be signed in. Save sends the selection, the surrounding sentence, the page URL, and the page title (plus the timestamped video URL when saved from a YouTube caption). No analytics, no tracking, no remote code. The source is publicly readable on GitHub at github.com/Saurava69/FluentWithExtension.",
  },
  {
    q: "Does it work on Google Docs, Gmail, or Netflix?",
    a: "Google Docs renders text inside a <canvas>, so the browser's selection API can't read it — the chip won't appear there. Embedded iframes (Gmail compose, some readers) aren't covered in v1. Streaming services that render captions inside a <video> shadow root (Disney+ Hotstar, Coursera, Udemy, and similar) are also silent for now. Regular webpages — articles, Reddit, Twitter, Wikipedia, news, blogs — and YouTube watch pages all work.",
  },
  {
    q: "Is it good for IELTS / TOEFL preparation?",
    a: "Yes. Reading English news, opinion pieces, and academic articles is one of the highest-leverage habits for the IELTS / TOEFL reading and writing sections. Translate gets you past confusing sentences without breaking flow; Look up and Explain ground new vocabulary; saving puts the words into spaced-repetition review and AI speaking drills, which is exactly what the speaking sections test.",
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
        name: "FluentWith — Translate, Explain & Learn English",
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
          "Translate any word or sentence on the web, look up definitions, explain text on-device with Chrome's built-in AI, and click any word in a YouTube caption to look it up. Optional: save selections to your FluentWith vocabulary library for spaced-repetition flashcards and AI speaking drills.",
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

      {/* Hero — H1 carries the primary keyword cluster (translate +
          english + chrome extension). The chrome icon sits to the left
          of the H1 on desktop so the page reads visually as "this is a
          browser extension" before the user even reads. */}
      <section className="flex flex-col items-center gap-6 pt-4 text-center sm:gap-8 sm:pt-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1 text-xs uppercase tracking-[0.18em] text-[var(--color-mute)]">
          <Chrome className="h-3.5 w-3.5" />
          Chrome extension · free
        </div>
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          Translate, explain, and learn English on any webpage.
        </h1>
        <p className="max-w-2xl text-base text-[var(--color-ink-2)] sm:text-lg">
          The FluentWith browser extension translates any word or sentence into your native
          language, looks up definitions, and explains tricky lines on-device with Chrome AI.
          On YouTube, click any word in a caption to look it up — the video pauses around the
          popover. Save what&apos;s worth practicing and it flows straight into spaced-repetition
          flashcards and AI speaking drills.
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
          Works with Chrome, Edge, Brave, Arc · Chrome 120+ · Explain needs Chrome 138+
        </p>
      </section>

      {/* Value props — three keyword-rich H3s. Translate leads (highest
          search volume), then YouTube captions (long-tail with intent),
          then the optional practice loop. */}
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

      {/* Privacy strip — short visual reassurance after the value props.
          Reviewers (and privacy-conscious searchers) want this on the
          page, not buried at the bottom. */}
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 text-center">
        <Lock className="h-5 w-5 text-[var(--color-coral)]" />
        <h3 className="text-base font-semibold tracking-tight">Private by design</h3>
        <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
          Translation goes direct from your browser to MyMemory. Look-ups go direct to the Free
          Dictionary API. Explain prefers Chrome&apos;s built-in on-device AI (Chrome 138+) — when
          your browser supports it, nothing leaves your computer; otherwise, if you&apos;re signed
          into FluentWith, Explain falls back to our server. Only the Save action and the Explain
          fallback ever talk to FluentWith, and only when you ask for them. No analytics, no
          tracking, no remote code. Source is publicly readable on{" "}
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[var(--color-ink)]"
          >
            GitHub
          </a>
          {" "}(MIT licence).
        </p>
      </section>

      {/* "How it works" — numbered prose so Google can extract the
          step list as a structured snippet. Each step intentionally
          starts with a verb. The YouTube step gets its own beat. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          How the extension works
        </h2>
        <ol className="flex flex-col gap-3 text-base leading-relaxed text-[var(--color-ink-2)]">
          {[
            "Install the FluentWith extension from the Chrome Web Store.",
            "Open any English webpage — an article, Reddit thread, blog post, Twitter, Wikipedia, news site.",
            "Select a word or sentence. A small floating chip appears next to your selection.",
            "Click for translation into your native language, dictionary definition with IPA, or a plain-language explanation generated on-device.",
            "On YouTube, click any word inside a caption — the video pauses, the popover opens with the word looked up. Or click the AI icon at the top-right of the caption to translate or explain the whole line.",
            "Optional: click Save. The word goes to your FluentWith library with the surrounding sentence, page URL, and (on YouTube) the timestamped video URL.",
            "Open fluentwith.com to practice — saved vocabulary flows into spaced-repetition flashcards and naturally surfaces in AI speaking drills.",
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

      {/* Long-form body — the keyword-rich prose Google reads. ~500 words
          across these paragraphs; covers translate, YouTube captions,
          on-device AI, IELTS/TOEFL, the practice loop, and privacy. */}
      <section className="mx-auto flex max-w-3xl flex-col gap-4">
        <h2 className="text-2xl font-semibold tracking-tight">
          A translator, a dictionary, and a way to actually remember what you read
        </h2>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Most English learners read more English than they speak — articles, Reddit, work emails,
          documentation, captions, news. Every day, dozens of unfamiliar words and phrases pass
          through, and almost all of them slip away. You see <em>contingent</em>, you sort of get
          it from context, you keep reading, and a week later you couldn&apos;t use it in a
          sentence. The FluentWith extension is built around two ideas: make it trivial to
          understand any English you meet, and make it trivial to keep the words that matter.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Translate handles whole sentences, not just words. Most dictionary extensions stop at
          the headword, which is fine if you just want a definition but useless when an entire
          line is confusing. Highlight a sentence on any page and the chip translates it into
          your native language — Hindi, Spanish, French, German, Portuguese, Japanese, Chinese,
          Arabic, or Russian today, with more on the way. The Explain tab takes the same input
          and rewrites it in plain English. When your browser supports Chrome&apos;s built-in
          Prompt API (Chrome 138+), the explanation is generated entirely on-device — nothing
          leaves your computer, so there are no rate limits and no privacy trade-off. When your
          browser doesn&apos;t support on-device AI and you&apos;re signed into FluentWith,
          Explain falls back to a server-side model so the feature still works; if you&apos;re
          not signed in, the Explain tab is hidden silently rather than quietly sending text to
          our servers.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          The YouTube layer matters because video is where most learners actually hear the
          language used naturally. Click any word inside a caption and the video pauses, the
          popover opens on Look up, and the word is decoded — meaning, IPA, examples. Closing
          the popover resumes the video from the exact frame, unless you had paused it yourself.
          The small AI icon at the top-right of the caption translates or explains the whole
          line in one tap. Saved captions link back to the timestamp, so the SRS card can replay
          the moment you learned the word — because hearing the word in its original context is
          the fastest way to recover it.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          The optional practice loop closes the gap between reading and speaking. When you save
          a word, FluentWith adds it to your spaced-repetition queue (so it comes back at the
          moment you&apos;re about to forget it) and also makes it eligible to surface in AI
          speaking drills (so the next time you have a casual or interview conversation with the
          FluentWith AI, the word naturally comes up). For IELTS and TOEFL candidates, this is
          how academic vocabulary moves from &ldquo;I recognise it&rdquo; to &ldquo;I just used
          it&rdquo;. Read The Economist, The Guardian, Aeon, Wikipedia, or any technical blog;
          save the words you find; by exam day they&apos;re things you&apos;ve already said out
          loud in twenty different contexts.
        </p>
        <p className="text-base leading-relaxed text-[var(--color-ink-2)]">
          Privacy was a hard constraint from day one. The extension only does anything when you
          actively select text or click a caption word. Translation requests go straight from
          your browser to MyMemory; we never see them. Look-ups go straight to the Free
          Dictionary API; we never see those either. Explain runs on-device when your browser
          supports it; when it doesn&apos;t and you&apos;re signed in, the selected text is sent
          to our server-side model — that&apos;s the only path where Explain text leaves your
          device, and it requires you to be signed in. The optional Save action sends only what
          you&apos;d expect: the word, the surrounding sentence, the page URL, the page title,
          and (on YouTube) the timestamped video URL. No background reading. No analytics. No
          tracking.
          No remote code. The bundle on the Chrome Web Store is built reproducibly from{" "}
          <a
            href={SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[var(--color-ink)]"
          >
            our publicly readable source repository on GitHub
          </a>
          {" "}under an MIT licence.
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
          <Link href="/practice/video-english" className="underline hover:text-[var(--color-ink)]">Video</Link>
          {" · "}
          <Link href="/" className="underline hover:text-[var(--color-ink)]">all modes</Link>
        </p>
      </section>

      {/* Built on open data — credits for the public dictionaries and
          sentence corpora we draw from. Tatoeba's CC BY 2.0 FR license
          REQUIRES this credit wherever we display their sentences; the
          other sources are credited alongside by convention and
          goodwill, not legal necessity. Placement: above the final
          CTA, below the fold. Visible to reviewers / curious users who
          scroll, invisible to the hero-conversion flow. */}
      <section
        aria-labelledby="credits-heading"
        className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6"
      >
        <h2
          id="credits-heading"
          className="text-lg font-semibold tracking-tight"
        >
          Built on open data
        </h2>
        <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
          FluentWith&apos;s dictionary pane is powered by a handful of free,
          openly-licensed data sources. We aggregate and re-rank them so
          every look-up is faster and richer than any single one on its own.
          Thank you to:
        </p>
        <ul className="flex flex-col gap-2 text-sm leading-relaxed text-[var(--color-ink-2)]">
          <li>
            <a
              href="https://tatoeba.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-coral)]"
            >
              Tatoeba
            </a>{" "}
            — crowd-sourced example sentences, used to fill in natural
            usage when the primary dictionary has none. Licensed{" "}
            <a
              href="https://creativecommons.org/licenses/by/2.0/fr/deed.en"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              CC BY 2.0 FR
            </a>
            .
          </li>
          <li>
            <a
              href="https://dictionaryapi.dev/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-coral)]"
            >
              Free Dictionary API
            </a>{" "}
            — primary source for definitions, IPA, parts of speech, and
            US/UK pronunciation audio.
          </li>
          <li>
            <a
              href="https://wordnet.princeton.edu/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-coral)]"
            >
              WordNet
            </a>{" "}
            — Princeton&apos;s lexical database, used locally via{" "}
            <code className="rounded bg-[var(--color-paper)] px-1 py-0.5 text-xs">
              wordpos
            </code>{" "}
            for synonyms, antonyms, and the semantically-plausible
            distractors in the Review flashcard drill.
          </li>
          <li>
            <a
              href="https://en.wiktionary.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-coral)]"
            >
              Wiktionary
            </a>{" "}
            — fallback for multi-word phrases and idioms the main
            dictionary doesn&apos;t cover. Content is{" "}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              CC BY-SA 4.0
            </a>
            .
          </li>
          <li>
            <a
              href="https://mymemory.translated.net/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-ink)] underline underline-offset-4 hover:text-[var(--color-coral)]"
            >
              MyMemory
            </a>{" "}
            — the translation engine behind the Translate tab and the
            YouTube caption translation icon.
          </li>
        </ul>
        <p className="text-xs text-[var(--color-mute)]">
          We don&apos;t modify these sources&apos; content beyond
          display-level trimming (length caps, HTML-tag stripping). Where
          a license requires share-alike or attribution, we comply. The
          extension&apos;s source is{" "}
          <a
            href="https://github.com/Saurava69/FluentWithExtension"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            publicly readable on GitHub
          </a>
          .
        </p>
      </section>

      {/* Bottom CTA — repeat of the hero action. */}
      <section className="flex flex-col items-center gap-4 text-center">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
          Read English with translation, explanation, and a vocabulary loop one click away.
        </h2>
        <p className="max-w-xl text-sm text-[var(--color-ink-2)]">
          Install the extension. Translate what you don&apos;t know. Save what&apos;s worth
          practicing.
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
