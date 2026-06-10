// Marketing landing at /. Sees both authenticated and unauthenticated
// visitors - signed-in users still see this on first visit but can jump to
// /app via the nav. (We intentionally don't auto-redirect signed-in users so
// they can revisit the marketing page if they want - also helps SEO indexing
// since auto-redirect pages are penalized.)
//
// Design direction (2026 redesign):
//   "Editorial sportsbook" — Bloomberg terminal calm meets Le Monde
//   typography. The product is about measurable improvement, so numbers
//   are the hero: big monospace digits, real units, hairline rules,
//   one coral accent for high-signal moments only. No purple gradients,
//   no glass blobs, no rounded-2xl card salad. The magazine layout
//   uses italic display headlines, drop-letter pull-quotes, and small-
//   caps tracking everywhere a label appears. The two product-proof
//   sections (DemoReport, StreakSection) render fully server-side so
//   crawlers and slow-JS visitors see the actual product output, not
//   marketing copy. Branding (the BrandLockup wordmark, "fluentwith"
//   prefix on every section ribbon) is intentionally repeated across
//   the page so visitors don't have to scroll back to the nav to
//   remember whose product this is.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCachedSession, hasSessionTokenCookie } from "@/lib/requireAuth";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { WordOfTheDay } from "@/components/wordOfTheDay/WordOfTheDay";
import { pickWordsForDate } from "@/lib/wordOfTheDay/words";
import { landingHrefForMode } from "@/components/marketing/modeLandingLinks";
import { BrandLockup } from "@/components/marketing/BrandLockup";
import { DemoReport } from "@/components/marketing/showcase/DemoReport";
import { StreakSection } from "@/components/marketing/showcase/StreakSection";
import { MODES } from "@/lib/modes";
import {
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  ArrowRight,
  Mic,
  Youtube,
  ScrollText,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  Youtube,
  ScrollText,
};

export const metadata: Metadata = {
  title: "Practice English Speaking with AI - Free Voice Practice",
  description:
    "Practice English speaking with AI - free, voice-to-voice. Real conversations, instant feedback on pace, fluency, and pronunciation. No tutor needed. Start in under a minute.",
  alternates: { canonical: "https://fluentwith.com/" },
  openGraph: {
    title: "Practice English Speaking with AI - Free | fluentwith",
    description:
      "Voice-to-voice English conversation practice with AI. Real-time feedback. Personalized drills. Free.",
    type: "website",
    url: "https://fluentwith.com/",
    siteName: "fluentwith",
  },
  twitter: {
    card: "summary_large_image",
    title: "Practice English Speaking with AI - Free | fluentwith",
    description: "Voice-to-voice English coaching with AI. Free. No credit card.",
  },
  keywords: [
    "practice english speaking with ai",
    "english speaking practice with ai",
    "english conversation practice with ai",
    "practice english with ai",
    "english speaking practice app with ai",
    "ai english tutor",
    "free english speaking practice",
    "english conversation ai",
    "english speaking practice",
    "english conversation practice",
    "interview english practice",
    "ielts speaking practice",
    "fluentwith",
  ],
};

export default async function LandingPage() {
  const session = hasSessionTokenCookie() ? await getCachedSession() : null;
  if (session?.user) {
    redirect("/app");
  }

  const ctaHref = "/login";
  const ctaLabel = "Start your first session";

  // Word of the day picks
  const wotdWords = pickWordsForDate(new Date(), 3);
  const wotdDateKey = (() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}-${d.getUTCDate().toString().padStart(2, "0")}`;
  })();

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": "https://fluentwith.com/#webapp",
        name: "fluentwith",
        applicationCategory: "EducationalApplication",
        applicationSubCategory: "Language Learning",
        operatingSystem: "Web (Chrome, Edge, Firefox, Safari)",
        url: "https://fluentwith.com/",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        description:
          "Practice English speaking with AI. Voice-to-voice conversation practice with personalized feedback and drills. Free.",
        featureList: [
          "Voice-to-voice AI conversation",
          "Real-time pronunciation feedback",
          "Pace, fluency, and clarity scoring",
          "Personalized drills for recurring mistakes",
          "8 practice modes (casual, interview, workplace, networking, debate, storytelling, travel, reading)",
          "CEFR level estimation",
        ],
      },
      {
        "@type": "FAQPage",
        "@id": "https://fluentwith.com/#faq",
        mainEntity: FAQS.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-20 px-4 pb-20 pt-3 sm:gap-28 sm:px-6 sm:pt-4 lg:gap-32"
    >
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>

      <MarketingNav />

      {/* ─── HERO ──────────────────────────────────────────────────────────
         Single-column editorial layout. The H1 owns the first viewport
         on its own — the only chrome above it is the MarketingNav (which
         already carries the brand). Earlier iterations of this page had
         a "magazine masthead" ribbon (FLUENTWITH · VOL.1 · NOW LIVE) and
         a separate wordmark row above the H1; both got cut because
         stacking three brand impressions in 500px before the headline
         pushed the actual message off-screen and read as decorative
         self-indulgence rather than design. The brand still appears
         throughout the page in section ribbons (fluentwith · ① habit),
         the hero pillar row, and the closing CTA — all in service of
         structure rather than on top of it.
      */}
      <section className="relative flex flex-col gap-6 sm:gap-8">
        {/* H1 + supporting copy. Generous line-height, italic accent on the
            verb that matters. The copy under it sits at a deliberate
            comfortable measure (max-w-xl) so it doesn't fight the H1. */}
        <h1 className="max-w-5xl text-[40px] font-semibold leading-[0.98] tracking-[-0.02em] sm:text-[88px] sm:leading-[0.96] sm:tracking-[-0.025em] lg:text-[112px]">
          Speak English{" "}
          <em className="font-light italic text-[var(--color-coral)]">until</em>{" "}
          it sounds like you.
        </h1>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr] lg:gap-12">
          <p className="max-w-xl text-base leading-relaxed text-[var(--color-ink-2)] sm:text-lg">
            Voice-to-voice practice with an AI that actually listens — interviews,
            meetings, casual chats, debates. After each session, a real report:
            five scored dimensions, an annotated transcript, and drills built around
            the exact mistakes you keep making.
          </p>
          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={ctaHref}
                className="group inline-flex items-center gap-2 bg-[var(--color-ink)] px-6 py-3.5 text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
              >
                {ctaLabel}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                // Secondary hero CTA: send curious visitors to the
                // extension page. The /extension page itself handles
                // the conditional Chrome Web Store link (it reads
                // NEXT_PUBLIC_CHROME_STORE_URL and falls back to a
                // soft "launching soon" message while the listing is
                // in review), so this link works whether or not the
                // store listing is live.
                href="/extension"
                className="text-sm font-medium text-[var(--color-ink-2)] underline decoration-[var(--color-mute)] underline-offset-4 transition hover:text-[var(--color-ink)] hover:decoration-[var(--color-ink)]"
              >
                Download the extension →
              </Link>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
              free · no credit card · sign in with google
            </p>
          </div>
        </div>

        {/* Hero pillars row — three short claims, hairline-ruled like a
            magazine subtitle. Was a four-cell number strip; we replaced
            it with a qualitative version when the homepage redesign cut
            the public-stats section to keep the page from feeling like a
            wall of digits. The brand name lives in the right slot so it
            anchors the hero without needing a separate logo bar. */}
        <div className="mt-2 grid grid-cols-1 gap-y-4 border-t border-b border-[var(--color-line)] py-6 sm:mt-6 sm:grid-cols-3 sm:gap-x-12">
          <HeroPillar
            title="Voice-to-voice."
            body="Push the mic, talk for ten minutes, the AI talks back. No keyboard."
          />
          <HeroPillar
            title="Real reports."
            body="Five scored dimensions. Annotated transcript. The exact words to upgrade."
          />
          <HeroPillar
            title="Free forever."
            body="Sign in with Google. First session in under a minute. No credit card."
          />
        </div>
      </section>

      {/* ─── WORD OF THE DAY ──────────────────────────────────────────────
         Day-rotating vocabulary card that lives high on the page so
         repeat visitors have a reason to bookmark.
      */}
      <WordOfTheDay words={wotdWords} dateKey={wotdDateKey} variant="marketing" />

      {/* ─── ① INTERACTIVE DEMO REPORT ────────────────────────────────────
         The marquee section. Replaces "Every session ends with a real
         report" claims with the actual report shape, simulated.
      */}
      <section id="demo-report" className="scroll-mt-20">
        <DemoReport />
      </section>

      {/* ─── ① EXTENSION ─────────────────────────────────────────────────
         Cross-promotion for the FluentWith Chrome extension. Lifted
         above Modes so the breadth pitch ("look at how many speaking
         scenarios") follows the comprehension pitch ("translate and
         understand any English you read") rather than the other way
         round. The visitor first learns the extension lets them read
         English without friction, then sees the speaking-practice
         modes that turn that vocabulary into spoken English.
      */}
      <section className="flex flex-col gap-10">
        <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              fluentwith · ① extension
            </span>
            <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
              Read English. <span className="font-light italic text-[var(--color-coral)]">Translate</span> what you don&apos;t know.
            </h3>
          </div>
          <Link
            href="/extension"
            className="self-start text-sm font-medium text-[var(--color-ink)] underline-offset-4 hover:text-[var(--color-coral)] hover:underline sm:self-end"
          >
            View the extension →
          </Link>
        </div>
        <p className="max-w-3xl text-base leading-relaxed text-[var(--color-ink-2)]">
          Every learner reads more English than they speak — articles, Reddit, work emails,
          documentation, YouTube. The FluentWith browser extension makes the unfamiliar parts
          legible: translate any sentence, look up any word, explain tricky lines on-device with
          Chrome AI, and click any word inside a YouTube caption to look it up. Save the words
          worth keeping; they show up in tomorrow&apos;s speaking drills.
        </p>
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 sm:gap-10">
          {EXTENSION_FEATURES.map((f, i) => (
            <article key={f.title} className="flex flex-col gap-4 border-t border-[var(--color-ink)] pt-4">
              <span className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)] sm:text-3xl">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h4 className="text-xl font-medium tracking-tight sm:text-2xl">{f.title}</h4>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{f.body}</p>
            </article>
          ))}
        </div>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Link
            href="/extension"
            className="inline-flex items-center gap-2 bg-[var(--color-ink)] px-6 py-3.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-coral)]"
          >
            Get the extension
            <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--color-mute)]">
            Free · Chrome 120+ · No account needed for translate
          </span>
        </div>
      </section>

      {/* ─── MODES ────────────────────────────────────────────────────────
         The breadth section, reformatted as an editorial table (left
         label / right description / right-aligned page-link). Magazine-
         contents-page energy. Each row links to its SEO landing page.
      */}
      <section className="flex flex-col gap-10">
        <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              fluentwith · ② modes
            </span>
            <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
              Train every muscle.
            </h3>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-right">
            Casual fluency and interview prep are different skills.
            Switch modes the way you switch workouts.
          </p>
        </div>

        <ul className="flex flex-col">
          {MODES.map((m, idx) => {
            const Icon = ICONS[m.iconKey] || Mic;
            const href = landingHrefForMode(m.id);
            return (
              <li key={m.id} className="border-t border-[var(--color-line)] last:border-b">
                {href ? (
                  <Link
                    href={href}
                    className="group grid grid-cols-[auto_1fr_auto] items-center gap-4 py-5 transition hover:bg-[var(--color-line)] sm:gap-8 sm:py-6"
                  >
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="flex items-baseline gap-3 sm:gap-6">
                      <Icon className="h-4 w-4 shrink-0 text-[var(--color-ink-2)] sm:h-5 sm:w-5" />
                      <span className="flex flex-col">
                        <span className="text-xl font-medium tracking-tight sm:text-3xl">
                          {m.label}
                        </span>
                        <span className="text-xs text-[var(--color-mute)] sm:text-sm">
                          {m.oneLiner}
                        </span>
                      </span>
                    </span>
                    <span className="hidden items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)] transition group-hover:gap-3 group-hover:text-[var(--color-coral)] sm:flex">
                      read more <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                ) : (
                  <div className="grid grid-cols-[auto_1fr] items-center gap-4 py-5 sm:gap-8 sm:py-6">
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="flex items-baseline gap-3 sm:gap-6">
                      <Icon className="h-4 w-4 shrink-0 text-[var(--color-ink-2)]" />
                      <span className="text-xl font-medium tracking-tight sm:text-3xl">
                        {m.label}
                      </span>
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ─── ③ STREAK SECTION ─────────────────────────────────────────────
         Habit anchor. The compound-interest argument made visual: a
         12-week heatmap (qualitative, not number-heavy) and one
         editorial pull-quote. Moved below Modes so the page reads
         "what to read with → what to practice → how to keep doing it"
         instead of the older order. StreakSection's internal ribbon
         carries its own number; we keep them sequential top-to-bottom.
      */}
      <StreakSection />

      {/* ─── PROBLEMS WE SOLVE ────────────────────────────────────────────
         Reformatted as an editorial Q&A — each "problem" is a question
         someone might bring to a friend, with our concise answer beside
         it. No card grid; the rule-based layout reads like a magazine.
      */}
      <section className="flex flex-col gap-10">
        <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              fluentwith · ④ problems
            </span>
            <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
              The real ones.
            </h3>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-right">
            Built specifically for the reasons most learners stall.
          </p>
        </div>
        <dl className="flex flex-col">
          {PROBLEMS.map((p) => (
            <div
              key={p.title}
              className="grid grid-cols-1 gap-2 border-t border-[var(--color-line)] py-6 last:border-b sm:grid-cols-[1fr_2fr] sm:gap-12"
            >
              <dt className="text-base font-medium tracking-tight sm:text-xl">
                {p.title}
              </dt>
              <dd className="text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-base">
                {p.body}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ─── HOW IT WORKS ────────────────────────────────────────────────
         Three steps as a numbered horizontal flow with em-dash separators
         instead of cards. More magazine-in-print.
      */}
      <section className="flex flex-col gap-10">
        <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
              fluentwith · ⑤ method
            </span>
            <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
              Three steps. Repeat.
            </h3>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 sm:gap-10">
          {STEPS.map((s, i) => (
            <article key={s.title} className="flex flex-col gap-4 border-t border-[var(--color-ink)] pt-4">
              <span className="font-mono text-2xl font-medium tabular-nums text-[var(--color-ink)] sm:text-3xl">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h4 className="text-xl font-medium tracking-tight sm:text-2xl">{s.title}</h4>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{s.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ─── FAQ ─────────────────────────────────────────────────────────
         Visible content matches the FAQPage JSON-LD. Editorial styling:
         numbered, italic question, plain answer. Default-open first one
         so the visitor sees what answers look like before they have to
         click.
      */}
      <section className="flex flex-col gap-10">
        <div className="flex flex-col gap-3 border-b border-[var(--color-ink)] pb-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--color-mute)]">
            fluentwith · ⑥ frequently asked
          </span>
          <h3 className="text-3xl font-semibold tracking-[-0.02em] sm:text-5xl">
            Questions, answered.
          </h3>
        </div>
        <div className="flex flex-col">
          {FAQS.map((f, idx) => (
            <details
              key={f.q}
              open={idx === 0}
              className="group border-t border-[var(--color-line)] py-5 last:border-b [&>summary]:cursor-pointer"
            >
              <summary className="flex items-baseline gap-4 sm:gap-8">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="flex-1 text-base font-medium tracking-tight sm:text-xl">
                  {f.q}
                </span>
                <span className="font-mono text-[var(--color-mute)] transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 ml-0 max-w-3xl text-sm leading-relaxed text-[var(--color-ink-2)] sm:ml-12 sm:text-base">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* ─── CLOSING CTA ─────────────────────────────────────────────────
         Big, calm, single-action close. The brand wordmark sits above
         the headline so the page ends with a brand impression, not a
         disembodied call-to-action.
      */}
      <section className="flex flex-col items-center gap-8 border-t border-[var(--color-ink)] pt-12 text-center sm:gap-10 sm:pt-16">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--color-mute)]">
          fluentwith · ⑦ start
        </span>
        <BrandLockup size={48} className="opacity-90" />
        <h3 className="max-w-3xl text-3xl font-semibold leading-[1] tracking-[-0.02em] sm:text-6xl lg:text-7xl">
          You don&apos;t need a partner. You need{" "}
          <em className="font-light italic text-[var(--color-coral)]">consistent</em> practice.
        </h3>
        <p className="max-w-xl text-sm text-[var(--color-ink-2)] sm:text-base">
          Open <span className="font-medium text-[var(--color-ink)]">fluentwith</span>.
          Push the mic. Talk for twelve minutes. Read the report. Tomorrow, do it again.
        </p>
        <div className="flex flex-col items-center gap-3">
          <Link
            href={ctaHref}
            className="group inline-flex items-center gap-2 bg-[var(--color-ink)] px-8 py-4 text-base font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
          >
            {ctaLabel}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)]">
            free · sign in with google · &lt; 60 seconds to first session
          </p>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

function HeroPillar({
  title,
  body,
}: {
  title: React.ReactNode;
  body: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg">
        {title}
      </span>
      <span className="text-xs leading-relaxed text-[var(--color-ink-2)] sm:text-sm">
        {body}
      </span>
    </div>
  );
}

// Extension feature beats for the home-page cross-promotion section.
// Three items only — the section is meant to anchor the extension as a
// peer of the speaking-practice product, not enumerate every feature.
// The full pitch lives at /extension; this section's job is to make
// the visitor click through.
const EXTENSION_FEATURES = [
  {
    title: "Translate any sentence.",
    body: "Highlight a word or a full sentence on any English webpage. The chip translates into your native language in one click. Direct from your browser to the translation service — we never see the request.",
  },
  {
    title: "Click any word in a YouTube caption.",
    body: "On YouTube, click any word inside a caption to look it up. The video pauses, the popover opens. A small AI icon translates or explains the whole line. Saved captions link back to the exact frame.",
  },
  {
    title: "Save what's worth practicing.",
    body: "Optional: save a word and it flows straight into your spaced-repetition flashcards and into the AI speaking drills. The vocabulary you actually encountered ends up in your speech.",
  },
];

const PROBLEMS = [
  {
    title: "Fear of speaking up",
    body: "You can read, you can write — but real conversations make you freeze. Practice until it becomes natural, in a place where mistakes don't cost anything.",
  },
  {
    title: "No one to practice with",
    body: "Friends are too busy. Tutors are expensive. The AI partner is here at 6am or midnight, every single day, and it never gets bored of repeating itself.",
  },
  {
    title: "Grammar-correct but unnatural",
    body: '"Can we shift this meeting?" is grammatical. "Can we postpone?" is natural. Every report shows you the upgrades, labeled by register.',
  },
  {
    title: "Interview anxiety",
    body: "Practice behavioral questions with a tough interviewer who pushes for specifics. Get scored on STAR structure — situation, task, action, result — not just grammar.",
  },
  {
    title: "Pronunciation worries",
    body: "Live audio analysis flags th-sound issues, V/W confusion, and other patterns common to your first language. Targeted drills follow.",
  },
  {
    title: "Translating in your head",
    body: "We measure response latency and mid-thought pauses. Specific drills shorten the gap between thinking and speaking, week over week.",
  },
];

const STEPS = [
  {
    title: "Pick a scenario.",
    body: "Casual chat, job interview, workplace standup, networking event, debate, storytelling, travel, reading aloud. Match what you'll actually face this week.",
  },
  {
    title: "Talk for 5–15 minutes.",
    body: "Push the mic, speak naturally. Edit any STT mistakes before sending. Live signals on the side show your pace and filler count as you go.",
  },
  {
    title: "Read the report.",
    body: "Five score rings. Annotated transcript. Vocabulary upgrades. Personalized drills automatically queued for tomorrow's session.",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "How can I practice English speaking with AI?",
    a: "Open fluentwith, pick a scenario (casual chat, job interview, workplace meeting, networking, debate, storytelling, travel, or reading aloud), and tap the mic. The AI replies in real voice, you respond, and after the session you get a structured report — fluency, pace, pronunciation, vocabulary upgrades, and personalized drills. No tutor, no scheduling, available 24/7.",
  },
  {
    q: "Is English speaking practice with AI free?",
    a: "Yes. fluentwith is free to use — sign in with Google and start your first session in under a minute. No credit card required.",
  },
  {
    q: "Can I really improve my English speaking just by talking to AI?",
    a: "Speaking is a motor skill — like playing guitar, you only get better by doing it out loud. The two things that hold most learners back are (a) lack of a patient partner and (b) not knowing what to fix. AI conversation practice solves both: unlimited reps, plus structured feedback after every session pointing at the specific words, sounds, and patterns you keep getting wrong.",
  },
  {
    q: "What's the difference between English conversation practice with AI and using ChatGPT?",
    a: "ChatGPT is a general chatbot — it doesn't listen to your voice, doesn't score your speech, and doesn't track recurring mistakes. fluentwith is purpose-built for English speaking practice: voice in, voice out, real-time pace and filler detection, pronunciation hints based on what speech-to-text actually heard, and drills auto-generated from your weak spots.",
  },
  {
    q: "How long should I practice English speaking each day?",
    a: "15 minutes a day, 5 days a week beats 2 hours once a week. The app shows your streak and a daily plan to keep you consistent. Each session takes 5–15 minutes plus a 1-minute report review.",
  },
  {
    q: "Does fluentwith help with job interview English practice?",
    a: "Yes — Interview mode is one of the eight scenarios. It runs behavioral and technical questions at three difficulty levels, scores your answers on STAR structure, and flags filler words and overlong pauses. Common questions covered: tell me about yourself, why this role, biggest weakness, conflict resolution, salary expectations.",
  },
  {
    q: "Which browsers work? Does it work on mobile?",
    a: "Chrome, Edge, Firefox, and Safari on desktop and mobile. The app uses your microphone for input and the device speaker for the AI's voice. Mobile Safari and Chrome on Android both work; we recommend headphones to avoid the AI's voice bleeding into your recording.",
  },
];
