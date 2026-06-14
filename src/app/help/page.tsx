import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export const metadata: Metadata = {
  title: "Help & FAQs - fluentwith",
  description:
    "Common questions about fluentwith - voice input, sessions, drills, pronunciation, account management, privacy.",
  alternates: { canonical: "https://fluentwith.com/help" },
};

export default function HelpPage() {
  const support = process.env.SUPPORT_EMAIL || "support@fluentwith.com";
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <article className="flex flex-col gap-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Help &amp; FAQs</h1>
          <p className="text-sm text-[var(--color-mute)]">
            Can&apos;t find what you need? Email{" "}
            <a className="underline" href={`mailto:${support}`}>{support}</a> - we read every message.
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Getting started</h2>
          <Faq q="How do I start a session?">
            Sign in with Google, finish onboarding (one minute), then on the home page pick a scenario -
            Casual, Interview, Workplace, Networking, Debate, Storytelling, Travel, or Reading aloud. The AI
            partner opens the conversation. Tap the mic and start talking.
          </Faq>
          <Faq q="What's recommended for the first session?">
            <strong>Casual mode.</strong> It&apos;s the lowest-pressure way to warm up. The welcome screen
            you saw on your first visit takes you straight there. After 1–2 sessions, try{" "}
            <Link href="/practice/english-pronunciation" className="underline">Reading mode</Link> for
            pronunciation feedback - it&apos;s the most differentiated feature and the fastest signal of
            improvement.
          </Faq>
          <Faq q="Which browsers work?">
            Chrome, Edge, Firefox, and Safari - desktop and mobile. We use server-side speech recognition
            (Whisper via Groq), so you don&apos;t need a specific browser&apos;s STT support. iOS Safari and
            Chrome on Android both work.
          </Faq>
          <Faq q="Do I need to install anything?">
            No. It runs in the browser. You can &quot;install&quot; it on your phone home screen for one-tap
            access (Add to Home Screen on Safari/Chrome).
          </Faq>
          <Faq q="Is there a browser extension?">
            Yes — optional. The{" "}
            <Link href="/extension" className="underline">FluentWith Chrome extension</Link>{" "}
            translates any word or sentence on the web into your native language, looks up
            definitions, and explains tricky lines (Explain prefers Chrome&apos;s built-in
            on-device AI in Chrome 138+, and falls back to a server-side model when on-device
            isn&apos;t available and you&apos;re signed in). On YouTube, you can click any word
            inside a caption to look it up — the video pauses around the popover. Saving is
            optional; saved words flow into your spaced-repetition queue and AI speaking drills.
            It&apos;s free, works on Chrome / Edge / Brave / Arc, and you don&apos;t need it to
            use FluentWith — the main app works on its own.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Voice input &amp; transcription</h2>
          <Faq q="Where does my voice go?">
            When you tap the mic, your microphone records audio in your browser. When you tap the mic again
            (or auto-stop in Reading mode), the recording is sent to our transcription provider (Groq, using
            OpenAI Whisper) which returns text. The text is what we save and feed to the AI partner. Audio is
            transient on our side - we forward it to Groq and don&apos;t keep a copy.
          </Faq>
          <Faq q="Are my Reading recordings saved anywhere?">
            Yes - but only on your device. When you read a passage aloud, the recording is saved to your
            browser&apos;s local storage (IndexedDB) so you can replay it on the report page (&quot;Hear
            yourself&quot; button). It never leaves your device except for the brief transcription round-trip.
            Sign-out wipes the local storage.
          </Faq>
          <Faq q="The transcription got a word wrong.">
            Whisper is accurate but not perfect - names, technical terms, and strong accents sometimes get
            misheard. Edit the text in the textarea before clicking Send. The AI sees your edited version,
            not the raw transcript.
          </Faq>
          <Faq q="Why does the textarea show my speech?">
            So you can fix mistakes before sending. Edit freely, then hit Send (or Ctrl/⌘+Enter).
          </Faq>
          <Faq q="The mic indicator stays on after I stop.">
            Browser mic indicators have a small grace period (1–2 seconds) after the stream is closed.
            If it stays on longer than 5 seconds, refresh the page - that&apos;s a bug, please email us.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Sessions &amp; reports</h2>
          <Faq q="How long should a session be?">
            5–15 minutes is the sweet spot. Sessions under 30 seconds skip the full report - there&apos;s
            not enough data for useful feedback.
          </Faq>
          <Faq q="The report is taking forever.">
            Long sessions take 15–40 seconds to analyze. If it&apos;s stuck longer than a minute, hit Retry
            on the report page. The session is saved either way.
          </Faq>
          <Faq q="How do I see my past reports?">
            History page (top-right of the home page). Lists every ended session with scores, transcript,
            and links to the full report.
          </Faq>
          <Faq q="What's the personalization brief?">
            A short summary of your level + recurring patterns + goals that the AI partner reads silently
            before each turn. It steers the conversation toward your weak spots without breaking character.
            View it on the Progress page.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Reading practice &amp; pronunciation</h2>
          <Faq q="How does pronunciation feedback work?">
            Read a passage aloud at the target speed. Whisper transcribes what you actually said; we compare
            it against the target text word-by-word. For mismatches (e.g., you said &quot;tree&quot; instead
            of &quot;three&quot;), we show the IPA (/θriː/) plus a plain-English mouth-shape instruction
            and an explanation of why STT misheard.
          </Faq>
          <Faq q="Can I hear myself back?">
            Yes - every reading session saves the audio locally on your device. The report page has a
            &quot;Hear yourself&quot; player and a &quot;Correct version&quot; reference voice so you can
            compare side by side.
          </Faq>
          <Faq q="What if Whisper failed and I need to retry?">
            On the reading session page, if transcription fails, a &quot;Retry transcription&quot; button
            appears. The recording is still on your device - we&apos;ll just re-send it. You don&apos;t need
            to read the passage again.
          </Faq>
          <Faq q="Why is the teleprompter pace different from my actual WPM?">
            The teleprompter scrolls at the target words-per-minute for your level. Your actual WPM is
            measured from the transcript and recording duration - they should be close. If they&apos;re
            wildly off (e.g., teleprompter target 110 but you measured 145), the pacing maths might be off
            for that passage; report it via support.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Drills</h2>
          <Faq q="When do drills appear?">
            After you make the same mistake category 3+ times across recent sessions. The system spots the
            pattern, generates a targeted drill, and queues it on the Drills page.
          </Faq>
          <Faq q="What if a drill is wrong?">
            Dismiss it. We&apos;ll generate something different next time the pattern recurs.
          </Faq>
          <Faq q="Can I see drills I've already completed?">
            Yes - Drills page → History (top-right). Shows every completed drill with your answer,
            correctness, and feedback.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Account &amp; data</h2>
          <Faq q="How do I delete my account?">
            Go to your <Link className="underline" href="/account">account page</Link> and click Delete.
            Your data is marked for deletion immediately and hard-deleted within 30 days. You can restore
            within those 30 days by signing back in - we&apos;ll show you a restore screen.
          </Faq>
          <Faq q="Can I export my data?">
            Yes — email{" "}
            <a className="underline" href="mailto:support@fluentwith.com?subject=Data%20export%20request">
              support@fluentwith.com
            </a>{" "}
            from your account address and we&apos;ll send you a JSON file with every session, message,
            mistake, drill, attempt, goal, and snapshot we have for you. It does NOT include the audio
            recordings (those live on your device, not on our servers).
          </Faq>
          <Faq q="What's the difference between sign-out and delete?">
            <strong>Sign out</strong> ends your session and clears your browser&apos;s local audio storage,
            but your account and history are kept on the server. <strong>Delete</strong> marks the account
            for permanent removal; after 30 days the data is wiped from our database.
          </Faq>
          <Faq q="Will you sell my data?">
            No. See <Link href="/privacy" className="underline">privacy policy</Link>.
          </Faq>
          <Faq q="Will my conversations train AI models?">
            No. We don&apos;t train models, and our AI providers (Anthropic via API, Groq via API) don&apos;t
            train on API content per their published policies.
          </Faq>
          <Faq q="Where are you based / what law applies?">
            India-based, governed by Indian law per our{" "}
            <Link href="/terms" className="underline">terms of service</Link>. EU/UK users still have GDPR
            rights; Indian users have rights under the DPDP Act 2023. Both detailed in the{" "}
            <Link href="/privacy" className="underline">privacy policy</Link>.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Privacy &amp; cookies</h2>
          <Faq q="What cookies does fluentwith use?">
            Two: a strictly-necessary auth-session cookie (always on; cleared on sign-out), and Google
            Analytics cookies (off by default - only if you accept the cookie banner). Full list and
            opt-out: <Link href="/cookies" className="underline">cookies page</Link>.
          </Faq>
          <Faq q="How do I opt out of analytics?">
            Click the &quot;Cookie settings&quot; link in the footer (or visit{" "}
            <Link href="/cookies" className="underline">/cookies</Link>) and choose &quot;Reject
            non-essential&quot;. Your choice persists across sessions on this device.
          </Faq>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Still stuck?</h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            Email <a className="underline" href={`mailto:${support}`}>{support}</a>. Include a screenshot
            if it&apos;s a visual bug; tell us your browser + device for anything voice-related.
          </p>
        </section>
      </article>

      <SiteFooter />
    </main>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-[var(--color-ink)] hover:text-[var(--color-ink-2)]">
        {q}
      </summary>
      <div className="mt-2 text-[var(--color-ink-2)]">{children}</div>
    </details>
  );
}
