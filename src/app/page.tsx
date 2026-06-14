// Marketing landing at /. Sees both authenticated and unauthenticated
// visitors - signed-in users still see this on first visit but can jump to
// /app via the nav. (We intentionally don't auto-redirect signed-in users so
// they can revisit the marketing page if they want - also helps SEO indexing
// since auto-redirect pages are penalized.)
//
// Design direction (2026-06 readability redesign):
//   "Warm reading room." We stepped down from the Bloomberg-terminal /
//   Le-Monde editorial layout (88-112px italic display headlines, hairline
//   rules, mono labels everywhere) toward a calmer, prose-first style. The
//   new system:
//     - Headlines top out around 56px, semibold, no italic-verb tricks.
//       The keyword in each section heading carries a hand-drawn coral
//       underline drawn in CSS — readable but recognizable.
//     - Section labels are rounded coral-soft pill tags, not mono ribbons.
//     - Cards are soft on var(--color-paper-2) with restrained borders and
//       generous spacing. No more rule-grid magazine layout.
//     - The hero gets one ambient coral glow behind the H1 — the page's
//       single signature flourish — but no glass blobs and no purple
//       gradients.
//     - Body type is 17px with proper leading-relaxed; the visitor reads
//       a marketing page, not a column of Wall Street quotes.
//   The two product-proof sections (DemoReport, StreakSection) keep their
//   own internal styling so crawlers and slow-JS visitors still see real
//   product output.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCachedSession, hasSessionTokenCookie } from "@/lib/requireAuth";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { WordOfTheDay } from "@/components/wordOfTheDay/WordOfTheDay";
import { pickWordsForDate } from "@/lib/wordOfTheDay/words";
import { landingHrefForMode } from "@/components/marketing/modeLandingLinks";
import { DemoReport } from "@/components/marketing/showcase/DemoReport";
import { StreakSection } from "@/components/marketing/showcase/StreakSection";
import { MODES } from "@/lib/modes";
import { storeHref, storeIsExternal } from "@/lib/extension/storeUrl";
import {
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  ArrowRight,
  ArrowUpRight,
  Mic,
  Youtube,
  ScrollText,
  Plus,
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
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-16 px-4 pb-20 pt-3 sm:gap-24 sm:px-6 sm:pt-4">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>

      <MarketingNav />

      {/* ─── HERO ──────────────────────────────────────────────────────────
         Single-column reading flow: tag → headline → paragraph → CTAs
         on one row → micro-print → pillar cards. No more split-column
         layout — the previous version pushed the headline into a
         narrow left column and crammed two CTAs of unequal weight
         into a right column where they didn't fit. Reading top-down
         with the CTAs anchored under the paragraph gives the primary
         button breathing room and lets the secondary text-link sit
         beside it without competing for visual mass.

         The H1 keeps its `KeywordUnderline` flourish on "confidence".
         A subtle radial coral glow sits behind the headline for
         warmth — pointer-events disabled, no animation. */}
      <section className="relative -mt-8 flex flex-col gap-8 sm:-mt-12 sm:gap-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-32 -top-8 h-[380px] w-[640px] -z-10 rounded-full opacity-[0.18] blur-3xl sm:opacity-25"
          style={{
            background:
              "radial-gradient(closest-side, var(--color-coral) 0%, transparent 70%)",
          }}
        />

        <div className="flex flex-col gap-5 sm:gap-6">
          <SectionTag>Voice practice · free</SectionTag>
          <h1 className="max-w-3xl text-[40px] font-semibold leading-[1.05] tracking-[-0.02em] sm:text-[56px] sm:leading-[1.04]">
            Speak English with{" "}
            <KeywordUnderline>confidence</KeywordUnderline>.
          </h1>
          <p className="max-w-2xl text-[17px] leading-relaxed text-[var(--color-ink-2)] sm:text-lg">
            Voice-to-voice practice with an AI that actually listens —
            interviews, meetings, casual chats, debates. After each session, a
            real report: five scored dimensions, an annotated transcript, and
            drills built around the exact mistakes you keep making.
          </p>

          {/* CTAs on one row directly under the paragraph. Primary pill
              and secondary text-link sit at matching baseline; on
              narrow viewports they stack with the secondary link below
              so the tap target stays comfortable. The /extension page
              itself reads NEXT_PUBLIC_CHROME_STORE_URL and toggles its
              own CTA between "Add to Chrome" and the soft fallback. */}
          <div className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center sm:gap-5">
            <Link
              href={ctaHref}
              className="group inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3.5 text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/extension"
              className="text-sm font-medium text-[var(--color-ink-2)] underline decoration-[var(--color-mute)] underline-offset-4 transition hover:text-[var(--color-ink)] hover:decoration-[var(--color-ink)]"
            >
              Download the extension →
            </Link>
          </div>
          <p className="text-xs text-[var(--color-mute)]">
            Free · no credit card · sign in with Google
          </p>
        </div>

        {/* Hero pillars — three short claims as soft cards. Sits inside
            the hero section so it shares the radial glow's color
            warmth, with a smaller top margin than before. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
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

      {/* ─── INTERACTIVE DEMO REPORT ──────────────────────────────────────
         The marquee section. Replaces "Every session ends with a real
         report" claims with the actual report shape, simulated.
      */}
      <section id="demo-report" className="scroll-mt-20">
        <DemoReport />
      </section>

      {/* ─── EXTENSION ────────────────────────────────────────────────────
         Cross-promotion for the FluentWith Chrome extension. Sits above
         Modes so the comprehension pitch (translate / read English)
         lands before the breadth-of-scenarios pitch. Single headline
         (no two-sentence "Read English. Translate what you don't know."
         construction) with the keyword underline on "Translate"; the
         only link out of this section is the "Add to Chrome" CTA at
         the bottom — the redundant header "View the extension →" link
         was removed because it competed with the primary action below.
      */}
      <section className="flex flex-col gap-8">
        <SectionHeader
          tag="Browser extension"
          title=""
          keyword="Translate"
          titleSuffix=" any English you read."
        />
        <p className="max-w-3xl text-[17px] leading-relaxed text-[var(--color-ink-2)]">
          Every learner reads more English than they speak — articles, Reddit,
          work emails, documentation, YouTube. The FluentWith browser extension
          makes the unfamiliar parts legible: translate any sentence, look up
          any word, explain tricky lines on-device with Chrome AI, and click
          any word inside a YouTube caption to look it up. Save the words worth
          keeping; they show up in tomorrow&apos;s speaking drills.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {EXTENSION_FEATURES.map((f, i) => (
            <FeatureCard key={f.title} index={i + 1} title={f.title} body={f.body} />
          ))}
        </div>
        {/* Direct-to-store CTA: skips /extension and sends the visitor
            straight to the Chrome Web Store listing when the env var
            is set. Falls back to /extension when unset. */}
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          {storeIsExternal() ? (
            <a
              href={storeHref()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3.5 text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
            >
              Add to Chrome — free
              <ArrowUpRight className="h-4 w-4" />
            </a>
          ) : (
            <Link
              href={storeHref()}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3.5 text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
            >
              Get the extension
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <span className="text-xs text-[var(--color-mute)]">
            Free · Chrome 120+ · No account needed for translate
          </span>
        </div>
      </section>

      {/* ─── MODES ────────────────────────────────────────────────────────
         Practice scenarios as tactile rows on a soft surface — icon in
         a coral-tinted square, label + one-liner stacked, arrow
         appearing on hover. Replaces the ruled-table magazine layout.
      */}
      <section className="flex flex-col gap-10">
        <SectionHeader
          tag="Practice modes"
          title="Train every"
          keyword="muscle"
          titleSuffix="."
          aside={
            <p className="max-w-sm text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-right">
              Casual fluency and interview prep are different skills. Switch
              modes the way you switch workouts.
            </p>
          }
        />

        <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)]">
          <ul className="flex flex-col">
            {MODES.map((m, idx) => {
              const Icon = ICONS[m.iconKey] || Mic;
              const href = landingHrefForMode(m.id);
              return (
                <li
                  key={m.id}
                  className="border-b border-[var(--color-line)] last:border-b-0"
                >
                  {href ? (
                    <Link
                      href={href}
                      className="group flex items-center gap-4 px-4 py-4 transition hover:bg-[var(--color-paper)] sm:gap-5 sm:px-5 sm:py-5"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-coral-soft)] text-[var(--color-coral)] transition group-hover:scale-105">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="flex flex-1 flex-col gap-0.5">
                        <span className="text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg">
                          {m.label}
                        </span>
                        <span className="text-sm leading-relaxed text-[var(--color-ink-2)]">
                          {m.oneLiner}
                        </span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--color-mute)] transition group-hover:gap-2 group-hover:text-[var(--color-coral)] sm:flex">
                        Read more
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-4 px-4 py-4 sm:gap-5 sm:px-5 sm:py-5">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-coral-soft)] text-[var(--color-coral)]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg">
                        {m.label}
                      </span>
                      <span className="ml-auto text-xs text-[var(--color-mute)]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ─── STREAK SECTION ───────────────────────────────────────────────
         Habit anchor with the 12-week heatmap. Internal styling owned by
         the component itself.
      */}
      <StreakSection />

      {/* ─── PROBLEMS WE SOLVE ────────────────────────────────────────────
         Reformatted as a calm two-column list on a soft paper-2 panel.
         Each row reads like a real Q&A — bigger title, generous answer
         body. No more rule-grid magazine layout.
      */}
      <section className="flex flex-col gap-10">
        <SectionHeader
          tag="Why people stall"
          title="The"
          keyword="real"
          titleSuffix=" problems."
          aside={
            <p className="max-w-sm text-sm leading-relaxed text-[var(--color-ink-2)] sm:text-right">
              Built specifically for the reasons most learners stall.
            </p>
          }
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
          {PROBLEMS.map((p) => (
            <article
              key={p.title}
              className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6"
            >
              <h4 className="text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg">
                {p.title}
              </h4>
              <p className="text-[15px] leading-relaxed text-[var(--color-ink-2)]">
                {p.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* ─── HOW IT WORKS ─────────────────────────────────────────────────
         Three steps as soft cards with a numbered chip — readable beats
         the old ruled-column layout while keeping the sequence obvious.
      */}
      <section className="flex flex-col gap-10">
        <SectionHeader
          tag="How it works"
          title="Three steps."
          keyword="Repeat"
          titleSuffix="."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <article
              key={s.title}
              className="relative flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-coral-soft)] text-sm font-semibold text-[var(--color-coral)]">
                {i + 1}
              </span>
              <h4 className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">
                {s.title}
              </h4>
              <p className="text-[15px] leading-relaxed text-[var(--color-ink-2)]">
                {s.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* ─── FAQ ──────────────────────────────────────────────────────────
         Visible content matches the FAQPage JSON-LD. Cards instead of
         numbered ruled rows; question stays large and legible, answer
         flows under it on click.
      */}
      <section className="flex flex-col gap-8">
        <SectionHeader
          tag="Help"
          title="Questions,"
          keyword="answered"
          titleSuffix="."
        />
        <div className="flex flex-col gap-3">
          {FAQS.map((f, idx) => (
            <details
              key={f.q}
              open={idx === 0}
              className="group rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] [&>summary]:cursor-pointer"
            >
              <summary className="flex items-start gap-4 p-5 sm:p-6">
                <span className="flex-1 text-base font-semibold tracking-tight text-[var(--color-ink)] sm:text-lg">
                  {f.q}
                </span>
                <span
                  aria-hidden
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-paper)] text-[var(--color-mute)] transition-transform group-open:rotate-45 group-open:border-[var(--color-coral-soft)] group-open:bg-[var(--color-coral-soft)] group-open:text-[var(--color-coral)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </span>
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-relaxed text-[var(--color-ink-2)] sm:px-6 sm:pb-6">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* ─── CLOSING CTA ──────────────────────────────────────────────────
         A warm coral-tinted card to close. Calmer than the rule-based
         editorial monolith — the headline reads first, the CTA second,
         the small print third.
      */}
      <section className="overflow-hidden rounded-3xl border border-[var(--color-line)] bg-[var(--color-coral-soft)] px-6 py-12 text-center sm:px-12 sm:py-16">
        <SectionTag tone="onCoral">Start today</SectionTag>
        <h3 className="mx-auto mt-5 max-w-2xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-[var(--color-ink)] sm:text-5xl">
          You don&apos;t need a partner. You need{" "}
          <KeywordUnderline tone="ink">consistent</KeywordUnderline> practice.
        </h3>
        <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-[var(--color-ink-2)] sm:text-base">
          Open <span className="font-semibold text-[var(--color-ink)]">fluentwith</span>.
          Push the mic. Talk for twelve minutes. Read the report. Tomorrow, do it
          again.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3">
          <Link
            href={ctaHref}
            className="group inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-8 py-4 text-base font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-coral)]"
          >
            {ctaLabel}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <p className="text-xs text-[var(--color-mute)]">
            Free · sign in with Google · &lt; 60 seconds to first session
          </p>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

// ─── Small visual primitives, local to this page ──────────────────────────
//
// Kept inline rather than extracted because they're tightly coupled to the
// page's own type/spacing scale and only used here. If a second marketing
// page ever adopts the same look, lift these into /components/marketing/.

/** Rounded coral-soft pill used as the section label, replacing the
 *  mono "fluentwith · ① section" ribbons. Two tones: default sits on
 *  paper, `onCoral` sits on coral-soft (for the closing CTA card). */
function SectionTag({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "onCoral";
}) {
  const cls =
    tone === "onCoral"
      ? "bg-[var(--color-paper)]/70 text-[var(--color-coral)]"
      : "bg-[var(--color-coral-soft)] text-[var(--color-coral)]";
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] ${cls}`}
    >
      {children}
    </span>
  );
}

/** Section heading used by every non-hero section. Renders the rounded
 *  pill tag, the headline (with one keyword carrying a coral underline
 *  flourish), and an optional aside on the right at desktop widths. */
function SectionHeader({
  tag,
  title,
  keyword,
  titleSuffix = "",
  aside,
}: {
  tag: string;
  title: string;
  keyword: string;
  titleSuffix?: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div className="flex flex-col gap-3">
        <SectionTag>{tag}</SectionTag>
        <h3 className="max-w-3xl text-3xl font-semibold leading-[1.1] tracking-[-0.02em] text-[var(--color-ink)] sm:text-[42px] sm:leading-[1.05]">
          {title ? <>{title} </> : null}
          <KeywordUnderline>{keyword}</KeywordUnderline>
          {titleSuffix}
        </h3>
      </div>
      {aside ? <div className="sm:self-end">{aside}</div> : null}
    </div>
  );
}

/** Hand-drawn coral underline beneath a single keyword. Drawn with an
 *  inline SVG (not a CSS pseudo-element) so it scales with the text and
 *  renders consistently across browsers — the squiggle has personality
 *  the old `text-decoration: underline` never could. The `tone="ink"`
 *  variant uses ink instead of coral, used on the closing CTA card
 *  where the surface is already coral-soft. */
function KeywordUnderline({
  children,
  tone = "coral",
}: {
  children: React.ReactNode;
  tone?: "coral" | "ink";
}) {
  const stroke = tone === "coral" ? "var(--color-coral)" : "var(--color-ink)";
  return (
    <span className="relative inline-block whitespace-nowrap">
      <span className="relative z-10">{children}</span>
      <svg
        aria-hidden
        viewBox="0 0 200 14"
        preserveAspectRatio="none"
        className="absolute inset-x-0 -bottom-1 h-[0.45em] w-full sm:-bottom-1.5"
      >
        <path
          d="M2 9 Q 50 2, 100 7 T 198 6"
          fill="none"
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          opacity={0.85}
        />
      </svg>
    </span>
  );
}

/** Hero pillar — soft card on paper-2 with title + body. Replaces the
 *  hairline-rule strip that lived between the H1 and the rest of the
 *  page. Three sit side by side at sm and stack on mobile. */
function HeroPillar({
  title,
  body,
}: {
  title: React.ReactNode;
  body: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5">
      <span className="text-base font-semibold tracking-tight text-[var(--color-ink)]">
        {title}
      </span>
      <span className="text-sm leading-relaxed text-[var(--color-ink-2)]">
        {body}
      </span>
    </div>
  );
}

/** Card used for the three Extension feature beats. Numbered chip
 *  matches the Steps section so the page reads cohesively. */
function FeatureCard({
  index,
  title,
  body,
}: {
  index: number;
  title: string;
  body: string;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-coral-soft)] text-sm font-semibold text-[var(--color-coral)]">
        {String(index).padStart(2, "0")}
      </span>
      <h4 className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">
        {title}
      </h4>
      <p className="text-[15px] leading-relaxed text-[var(--color-ink-2)]">
        {body}
      </p>
    </article>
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
