// /extension/guide — how-to-use reference for installed users.
//
// Linked from: the extension's post-install Options hero, the
// first-save popover nudge, and the "Need help?" link in the
// extension popup. Not a marketing page — assume the reader has
// already installed the extension and wants to know what to do
// next. SEO value is secondary; this exists to reduce support load.

import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Keyboard,
  MousePointerClick,
  RotateCcw,
  Save,
  Volume2,
  Youtube,
} from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export const metadata: Metadata = {
  title: "How to use FluentWith — Extension guide",
  description:
    "A quick tour of the FluentWith browser extension: how to translate, look up definitions with audio, save words, and review them daily.",
  alternates: { canonical: "https://fluentwith.com/extension/guide" },
};

export default function GuidePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-10 px-4 py-6 sm:px-6 sm:py-10">
      <MarketingNav />

      <header className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-coral)]">
          Extension guide
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          How to use FluentWith
        </h1>
        <p className="text-[var(--color-ink-2)]">
          You&apos;ve installed the extension — here&apos;s how to actually get
          value out of it in the next five minutes.
        </p>
      </header>

      {/* Step 1 — select */}
      <Step
        num={1}
        icon={<MousePointerClick className="h-5 w-5" />}
        title="Select a word, phrase, or sentence on any page"
      >
        <p>
          Highlight the text you want to understand — anywhere on the web.
          Articles, blogs, LinkedIn, documentation, YouTube captions, and
          email bodies all work. A small floating icon appears next to your
          selection.
        </p>
        <p>
          <strong>Click the icon</strong> to open the FluentWith popover.
          Everything the extension does happens here.
        </p>
      </Step>

      {/* Step 2 — tabs */}
      <Step
        num={2}
        icon={<BookOpen className="h-5 w-5" />}
        title="Three tabs: Meaning, Translate, Review"
      >
        <ul className="ml-5 list-disc space-y-2">
          <li>
            <strong>Meaning</strong> — definition, part of speech,
            pronunciation (US + UK with audio), synonyms, antonyms, and a
            plainer-worded version when one exists. Works for single words
            and for short phrases or idioms.
          </li>
          <li>
            <strong>Translate</strong> — translates your full selection into
            your native language. Set your language once in the extension
            Options; the Translate tab reuses it everywhere.
          </li>
          <li>
            <strong>Review</strong> — once you&apos;ve saved a few words, this
            tab shows the ones that are due today. Grade each with Again /
            Hard / Good / Easy and the next review gets scheduled
            automatically. Requires a FluentWith account.
          </li>
        </ul>
      </Step>

      {/* Step 3 — audio */}
      <Step
        num={3}
        icon={<Volume2 className="h-5 w-5" />}
        title="Hear the word — US or UK"
      >
        <p>
          The Meaning tab shows a <strong>US</strong> and a <strong>UK</strong>{" "}
          badge when the dictionary has both accents. Click the badge to play
          the pronunciation.
        </p>
        <p>
          Prefer one accent? Set your default in{" "}
          <strong>Extension Options → Lookup → Pronunciation accent</strong>.
          You can hide the other accent entirely if you only care about one.
        </p>
      </Step>

      {/* Step 4 — save */}
      <Step
        num={4}
        icon={<Save className="h-5 w-5" />}
        title="Save a word to your vocabulary"
      >
        <p>
          Click <strong>Save</strong> in the popover footer. The word, the
          sentence you saw it in, and the page URL get stored in your
          FluentWith account. Your saved words become flashcards that come
          back for review on a spaced-repetition schedule tuned to your own
          retention.
        </p>
        <p>
          <strong>Auto-save every word you look up?</strong> Turn it on in
          Options → Lookup. Off by default — many learners prefer to decide
          per-word.
        </p>
        <p className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 text-sm">
          Save needs a FluentWith account. Get a one-time access token at{" "}
          <Link
            href="/account/extension"
            className="underline underline-offset-4"
          >
            /account/extension
          </Link>{" "}
          and paste it into the extension Options. Translate and the public
          Look-up path work without an account.
        </p>
      </Step>

      {/* Step 5 — review */}
      <Step
        num={5}
        icon={<RotateCcw className="h-5 w-5" />}
        title="Come back tomorrow — review from the popover"
      >
        <p>
          After you save a word, FluentWith schedules the first review for
          later the same day. Open the extension anywhere, click the icon on
          any text, switch to the <strong>Review</strong> tab, and grade the
          due cards. Four grade buttons; each one tells the scheduler how
          well you remember.
        </p>
        <p>
          The intervals adapt to you. Words you nail get spaced out further;
          words you struggle with come back sooner. Nothing to configure —
          just grade honestly.
        </p>
      </Step>

      {/* Step 6 — YouTube */}
      <Step
        num={6}
        icon={<Youtube className="h-5 w-5" />}
        title="On YouTube — click any word in a caption"
      >
        <p>
          FluentWith reads alongside you on YouTube. Click any word in a
          caption to look it up — the video pauses, the popover opens, and
          pressing <kbd>Esc</kbd> resumes from the same frame.
        </p>
        <p>
          A small AI icon at the top-right of the caption box translates the
          whole caption line in one click. Saved captions link back to the
          exact timestamp so a flashcard can replay the moment you learned
          the word.
        </p>
      </Step>

      {/* Shortcuts */}
      <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6">
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
          <Keyboard className="h-5 w-5" /> Keyboard shortcuts
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium">
              <kbd>Esc</kbd>
            </dt>
            <dd className="text-[var(--color-ink-2)]">Close the popover</dd>
          </div>
          <div>
            <dt className="font-medium">Click outside</dt>
            <dd className="text-[var(--color-ink-2)]">Close the popover</dd>
          </div>
          <div>
            <dt className="font-medium">
              <kbd>Esc</kbd> on YouTube
            </dt>
            <dd className="text-[var(--color-ink-2)]">
              Close popover + resume video
            </dd>
          </div>
          <div>
            <dt className="font-medium">Click a caption word</dt>
            <dd className="text-[var(--color-ink-2)]">
              Pause video + look up word
            </dd>
          </div>
        </dl>
      </section>

      {/* Troubleshooting */}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Troubleshooting</h2>
        <details className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
          <summary className="cursor-pointer font-medium">
            The floating icon doesn&apos;t appear
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm text-[var(--color-ink-2)]">
            <p>
              Three common reasons:
            </p>
            <ul className="ml-5 list-disc space-y-1">
              <li>
                You&apos;re on <strong>Google Docs</strong>. Docs renders text
                in a <code>&lt;canvas&gt;</code>, so the browser&apos;s
                selection API can&apos;t read it. The extension can&apos;t
                see your selection there.
              </li>
              <li>
                The page is inside an <strong>iframe</strong> (Gmail compose,
                embedded readers). Not supported in v1.
              </li>
              <li>
                You&apos;re on <code>chrome://</code> pages, the Chrome Web
                Store, or other extension-blocked URLs. Chrome doesn&apos;t
                let extensions run there.
              </li>
            </ul>
          </div>
        </details>

        <details className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
          <summary className="cursor-pointer font-medium">
            Pronunciation audio won&apos;t play
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm text-[var(--color-ink-2)]">
            <p>
              Some words in the dictionary only have one accent (US or UK).
              The missing one stays hidden. Other words have no audio at all
              — in that case the badge falls back to your browser&apos;s
              built-in text-to-speech.
            </p>
            <p>
              If audio stays silent on a specific page, check your browser
              isn&apos;t muted and that the site allows audio playback.
            </p>
          </div>
        </details>

        <details className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
          <summary className="cursor-pointer font-medium">
            The Review tab is empty
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm text-[var(--color-ink-2)]">
            <p>
              The Review tab shows words that are due <em>today</em>. If no
              words are due, you&apos;re caught up — come back tomorrow, or
              save a few new words and they&apos;ll be due for their first
              review within a day.
            </p>
            <p>
              If you&apos;re signed out, the Review tab shows an empty state.
              Paste your access token in Extension Options to connect.
            </p>
          </div>
        </details>

        <details className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] p-4">
          <summary className="cursor-pointer font-medium">
            I want to turn off the YouTube icon on every video
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm text-[var(--color-ink-2)]">
            <p>
              Open Extension Options → YouTube and toggle{" "}
              <strong>&quot;AI translate icon in captions&quot;</strong> off.
              The click-a-word-to-look-up behaviour stays — it&apos;s a
              separate toggle right above.
            </p>
          </div>
        </details>
      </section>

      {/* CTA */}
      <section className="flex flex-col items-start gap-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6">
        <h2 className="text-xl font-semibold">Deeper practice lives at fluentwith.com</h2>
        <p className="text-[var(--color-ink-2)]">
          The extension is the capture surface. The webapp is where your
          saved vocabulary turns into speaking practice — AI conversation
          drills that weave the words you&apos;ve collected into prompts you
          actually need to answer out loud.
        </p>
        <Link
          href="/app/saved"
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-coral)] px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
        >
          Open your saved vocabulary
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      {/* Credits — one-line nudge to the fuller acknowledgement on
          /extension. Keeps CC BY attribution discoverable from any
          user-facing extension surface without duplicating the full
          list of providers. */}
      <p className="text-center text-xs text-[var(--color-mute)]">
        The dictionary pane draws on{" "}
        <a
          href="https://tatoeba.org/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4 hover:text-[var(--color-ink-2)]"
        >
          Tatoeba
        </a>{" "}
        (CC BY 2.0 FR), WordNet, Wiktionary, and Free Dictionary.{" "}
        <Link
          href="/extension#credits-heading"
          className="underline underline-offset-4 hover:text-[var(--color-ink-2)]"
        >
          Full credits →
        </Link>
      </p>

      <SiteFooter />
    </main>
  );
}

function Step({
  num,
  icon,
  title,
  children,
}: {
  num: number;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span
          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-coral)] text-sm font-semibold text-white"
          aria-hidden="true"
        >
          {num}
        </span>
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          {icon} {title}
        </h2>
      </div>
      <div className="ml-11 flex flex-col gap-3 text-[var(--color-ink-2)] leading-relaxed">
        {children}
      </div>
    </section>
  );
}
