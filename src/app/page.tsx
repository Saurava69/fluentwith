// Marketing landing at /. Sees both authenticated and unauthenticated
// visitors — signed-in users still see this on first visit but can jump to
// /app via the nav. (We intentionally don't auto-redirect signed-in users so
// they can revisit the marketing page if they want — also helps SEO indexing
// since auto-redirect pages are penalized.)

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCachedSession } from "@/lib/requireAuth";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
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
  Activity,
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
};

export const metadata: Metadata = {
  // Title targets the high-intent / low-competition keyword cluster
  // ("practice english speaking with ai", KD 0). The brand suffix is
  // appended automatically by the root layout's title template
  // ("%s · fluentwith"), so we don't include it here — including it
  // would double the brand: "... | fluentwith · fluentwith".
  title: "Practice English Speaking with AI — Free Voice Practice",
  description:
    "Practice English speaking with AI — free, voice-to-voice. Real conversations, instant feedback on pace, fluency, and pronunciation. No tutor needed. Start in under a minute.",
  alternates: { canonical: "https://fluentwith.com/" },
  openGraph: {
    title: "Practice English Speaking with AI — Free | fluentwith",
    description:
      "Voice-to-voice English conversation practice with AI. Real-time feedback. Personalized drills. Free.",
    type: "website",
    url: "https://fluentwith.com/",
    siteName: "fluentwith",
  },
  twitter: {
    card: "summary_large_image",
    title: "Practice English Speaking with AI — Free | fluentwith",
    description: "Voice-to-voice English coaching with AI. Free. No credit card.",
  },
  // Keywords are not used by Google for ranking but Bing/Yandex still read
  // them. Front-load the highest-intent terms from the SEMrush research.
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
  const session = await getCachedSession();

  // Signed-in users go straight to the app. Crawlers (Googlebot, Bingbot,
  // social-media link previewers) don't have a session cookie, so they always
  // see the marketing page below — SEO + share previews still work.
  if (session?.user) {
    redirect("/app");
  }

  const ctaHref = "/login";
  const ctaLabel = "Get started — it's free";

  // Two structured-data graphs:
  //   1. WebApplication — gets us into Google's "free tools / apps" surfaces.
  //   2. FAQPage — populates the "People also ask" panel for our target
  //      keywords. Each Q is a real long-tail SEMrush had at KD 0.
  // Combined into one @graph so Google sees them as a single page contract.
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
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-12 px-4 pb-16 pt-6 sm:gap-16 sm:px-6 sm:pt-10">
      {/* JSON-LD as a text-content script tag. React escapes the children
          as text, so this is XSS-safe even though jsonLd is a static
          object today. Beats dangerouslySetInnerHTML on principle. */}
      <script type="application/ld+json">
        {JSON.stringify(jsonLd)}
      </script>
      <MarketingNav />

      {/* Hero — H1 includes the primary target keyword
         ("practice english speaking with ai") verbatim. SEMrush had this at
         KD 0 / vol 20 and rising; sister long-tails ("english speaking
         practice with ai", "english conversation practice with ai") are
         worked into the body copy below. */}
      <section className="flex flex-col items-center gap-6 pt-4 text-center sm:gap-8 sm:pt-8">
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          Practice English Speaking with AI — one real conversation at a time.
        </h1>
        <p className="max-w-2xl text-base text-[var(--color-ink-2)] sm:text-lg">
          Voice-to-voice English conversation practice with an AI that actually listens.
          Live signals on pace and fillers. A structured report after every session.
          Personalized drills built around your recurring mistakes. Free, no credit card.
        </p>
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <Link
            href={ctaHref}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
          >
            {ctaLabel} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/help"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            How it works
          </Link>
        </div>
        <p className="text-xs text-[var(--color-mute)]">No credit card. Sign in with Google.</p>
      </section>

      {/* Problems we solve */}
      <section className="flex flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Built for the real problems learners hit.
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {PROBLEMS.map((p) => (
            <article key={p.title} className="flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-white p-5">
              <h3 className="text-base font-semibold tracking-tight">{p.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{p.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Modes */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-col gap-2 text-center sm:gap-3">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Practice for the conversations you&apos;ll actually have.</h2>
          <p className="mx-auto max-w-2xl text-sm text-[var(--color-ink-2)] sm:text-base">
            Seven scenarios, three difficulty levels each. Switch often — every mode trains a different muscle.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {MODES.map((m) => {
            const Icon = ICONS[m.iconKey] || Mic;
            return (
              <div
                key={m.id}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-4"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-paper-2)]">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold">{m.label}</h3>
                  <p className="text-xs text-[var(--color-mute)]">{m.oneLiner}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section className="flex flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Three steps. Repeatable forever.
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <article key={s.title} className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-white p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-ink)] text-sm font-semibold text-[var(--color-paper)]">
                {i + 1}
              </div>
              <h3 className="text-base font-semibold tracking-tight">{s.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{s.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* What you get back */}
      <section className="flex flex-col gap-6 rounded-2xl bg-[var(--color-paper-2)] p-6 sm:p-10">
        <div className="flex flex-col gap-2 text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Every session ends with a real report.</h2>
          <p className="mx-auto max-w-2xl text-sm text-[var(--color-ink-2)] sm:text-base">
            Not a generic encouragement screen. Specific scores, specific phrasing improvements, the exact recurring mistakes that need work.
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {DELIVERABLES.map((d) => (
            <li key={d} className="flex items-start gap-2 rounded-xl bg-white px-3 py-2 text-sm">
              <Activity className="h-4 w-4 mt-0.5 flex-shrink-0 text-[var(--color-coral)]" />
              <span>{d}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* FAQ — visible content matches the FAQPage JSON-LD above. Each
         question targets a real SEMrush long-tail (all KD 0). The schema
         lets Google show these directly in the "People also ask" panel,
         which is huge for click-through on a new domain. */}
      <section className="flex flex-col gap-6">
        <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Frequently asked questions
        </h2>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {FAQS.map((f) => (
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

      {/* CTA */}
      <section className="flex flex-col items-center gap-4 text-center">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
          You don&apos;t need a partner. You need consistent practice.
        </h2>
        <p className="max-w-xl text-sm text-[var(--color-ink-2)] sm:text-base">
          Start your first session in under a minute.
        </p>
        <Link
          href={ctaHref}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          {ctaLabel} <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <SiteFooter />
    </main>
  );
}

const PROBLEMS = [
  {
    title: "Fear of speaking up",
    body: "You can read, you can write — but real conversations make you freeze. Practice in a safe space until it becomes natural.",
  },
  {
    title: "No one to practice with",
    body: "Friends are too busy. Tutors are expensive. The AI partner is here at 6am or midnight, every single day.",
  },
  {
    title: "Grammar-correct but unnatural",
    body: '"Can we shift this meeting?" is grammatical. "Can we postpone?" is natural. Every report shows you the upgrades.',
  },
  {
    title: "Interview anxiety",
    body: "Practice behavioral questions with a tough interviewer who pushes for specifics. Get scored on STAR structure, not just grammar.",
  },
  {
    title: "Pronunciation worries",
    body: "Live audio analysis flags th-sound issues, V/W confusion, and other patterns. Targeted drills follow.",
  },
  {
    title: "Translating in your head",
    body: "We measure response latency and mid-thought pauses. Specific drills shorten the gap between thinking and speaking.",
  },
];

const STEPS = [
  {
    title: "Pick a scenario.",
    body: "Casual chat, job interview, workplace standup, networking event, debate, storytelling. Match what you'll face this week.",
  },
  {
    title: "Talk for 5–15 minutes.",
    body: "Push the mic, speak naturally. Edit any STT mistakes before sending. Live signals show your pace and filler count.",
  },
  {
    title: "Read your report. Do the drill.",
    body: "Five score rings. Vocab upgrades. Annotated transcript. Personalized drills automatically queued for tomorrow.",
  },
];

const DELIVERABLES = [
  "Fluency, confidence, clarity, grammar, naturalness — five separate scores",
  "Annotated transcript: every issue, the fix, the why",
  "5–8 vocabulary upgrades with register notes (casual / neutral / formal)",
  "Filler word count + intra-utterance pause detection",
  "Pacing chart with too-fast / too-slow segments",
  "CEFR level estimate + trends across categories over 14 days",
  "Drills generated for your top 3 recurring mistakes",
  "Weekly summary email of progress + next focus",
];

// Each Q&A is sourced from a real SEMrush long-tail with KD 0. Answers
// include the target keyword phrasing naturally — both the visible content
// and the FAQPage JSON-LD above use these strings verbatim, which is what
// Google looks for to populate "People also ask".
const FAQS: { q: string; a: string }[] = [
  {
    q: "How can I practice English speaking with AI?",
    a:
      "Open fluentwith, pick a scenario (casual chat, job interview, workplace meeting, networking, debate, storytelling, travel, or reading aloud), and tap the mic. The AI replies in real voice, you respond, and after the session you get a structured report — fluency, pace, pronunciation, vocabulary upgrades, and personalized drills. No tutor, no scheduling, available 24/7.",
  },
  {
    q: "Is English speaking practice with AI free?",
    a:
      "Yes. fluentwith is free to use — sign in with Google and start your first session in under a minute. No credit card required.",
  },
  {
    q: "Can I really improve my English speaking just by talking to AI?",
    a:
      "Speaking is a motor skill — like playing guitar, you only get better by doing it out loud. The two things that hold most learners back are (a) lack of a patient partner and (b) not knowing what to fix. AI conversation practice solves both: unlimited reps, plus structured feedback after every session pointing at the specific words, sounds, and patterns you keep getting wrong.",
  },
  {
    q: "What's the difference between English conversation practice with AI and using ChatGPT?",
    a:
      "ChatGPT is a general chatbot — it doesn't listen to your voice, doesn't score your speech, and doesn't track recurring mistakes. fluentwith is purpose-built for English speaking practice: voice in, voice out, real-time pace and filler detection, pronunciation hints based on what speech-to-text actually heard, and drills auto-generated from your weak spots.",
  },
  {
    q: "How long should I practice English speaking each day?",
    a:
      "15 minutes a day, 5 days a week beats 2 hours once a week. The app shows your streak and a daily plan to keep you consistent. Each session takes 5–15 minutes plus a 1-minute report review.",
  },
  {
    q: "Does fluentwith help with job interview English practice?",
    a:
      "Yes — Interview mode is one of the eight scenarios. It runs behavioral and technical questions at three difficulty levels, scores your answers on STAR structure, and flags filler words and overlong pauses. Common questions covered: tell me about yourself, why this role, biggest weakness, conflict resolution, salary expectations.",
  },
  {
    q: "Which browsers work? Does it work on mobile?",
    a:
      "Chrome, Edge, Firefox, and Safari on desktop and mobile. The app uses your microphone for input and the device speaker for the AI's voice. Mobile Safari and Chrome on Android both work; we recommend headphones to avoid the AI's voice bleeding into your recording.",
  },
];
