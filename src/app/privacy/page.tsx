import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export const metadata: Metadata = {
  title: "Privacy - fluentwith",
  description:
    "How fluentwith handles your data, voice recordings, transcripts, and which third-party processors we use.",
  alternates: { canonical: "https://fluentwith.com/privacy" },
};

const LAST_UPDATED = "2026-06-08";

export default function PrivacyPage() {
  const support = process.env.SUPPORT_EMAIL || "support@fluentwith.com";
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <article className="prose-tight flex flex-col gap-6 leading-relaxed">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Privacy policy</h1>
          <p className="text-sm text-[var(--color-mute)]">Last updated: {LAST_UPDATED}</p>
          <p className="text-sm text-[var(--color-ink-2)]">
            This policy explains what fluentwith collects, where it goes, who processes it on our behalf, and
            how to control or delete it. It applies to everyone who signs in, regardless of where they live.
            EU/UK users have additional rights under GDPR; Indian users have rights under the DPDP Act 2023.
            Both are detailed below.
          </p>
        </header>

        <Section title="Who we are">
          <p>
            fluentwith is operated by an India-based individual sole-proprietorship. For the purposes of GDPR
            we are the <em>data controller</em> for the personal data described below. Contact:{" "}
            <a href={`mailto:${support}`}>{support}</a>.
          </p>
        </Section>

        <Section title="What we collect">
          <ul>
            <li>
              <b>Account identity</b> - name, email, profile image. Provided by Google when you sign in. We
              don&apos;t accept email/password accounts.
            </li>
            <li>
              <b>Onboarding answers</b> - your stated goal, native language (optional), and chosen difficulty
              level.
            </li>
            <li>
              <b>Practice content</b> - text of your conversations with the AI partner, the AI&apos;s replies,
              session reports, mistake records, generated drills, drill answers.
            </li>
            <li>
              <b>Audio recordings</b> - when you use Reading mode (read-aloud practice), your voice is
              recorded as a WebM/Opus blob and stored in your browser&apos;s IndexedDB <em>on your device only</em>.
              We do not upload these clips to our servers. See &quot;Where the audio goes&quot; below for details.
            </li>
            <li>
              <b>Speaking telemetry</b> - derived numbers: speaking time, words-per-minute, pitch variance,
              filler counts, intra-turn pause durations. Computed in your browser; we receive only the
              aggregates, not the raw audio.
            </li>
            <li>
              <b>Server logs</b> - IP address, user-agent string, route accessed, response time. Used for
              rate-limiting and abuse detection. Retained for 30 days.
            </li>
            <li>
              <b>Analytics events</b> (only if you accept the analytics cookies banner) - page views,
              which mode you started, button clicks. See &quot;Cookies and analytics&quot; below.
            </li>
          </ul>
        </Section>

        <Section title="Browser extension (FluentWith — Translate & Learn English)">
          <p>
            The FluentWith browser extension is a separate Chrome extension you can install to translate,
            look up, and explain English text on any webpage — and optionally save selections to your
            practice library. It is optional. The data it touches is small and specific:
          </p>
          <ul>
            <li>
              <b>Selected text</b> - when you highlight a word or sentence on any page, or click a word
              inside a YouTube caption, the extension reads that selection (and the caption&apos;s text and
              the video&apos;s current playback time, on YouTube) client-side. Nothing is sent anywhere
              until you click <b>Translate</b>, <b>Look up</b>, <b>Explain</b>, or <b>Save</b>.
            </li>
            <li>
              <b>Translate</b> - sends the selected text (a single word or a full sentence) to{" "}
              <a href="https://mymemory.translated.net/" target="_blank" rel="noopener noreferrer">
                MyMemory
              </a>
              {" "}(a free translation service) along with your chosen target language code, and shows the
              result inline. Direct from your browser to MyMemory; we never see this request. No surrounding
              page content, URL, or title is transmitted.
            </li>
            <li>
              <b>Look up</b> - sends the selected word to{" "}
              <a href="https://dictionaryapi.dev/" target="_blank" rel="noopener noreferrer">
                Free Dictionary API
              </a>
              {" "}(a public, no-account dictionary service) and shows the result inline. Direct from your
              browser; we never see this request.
            </li>
            <li>
              <b>Explain</b> - generates a plain-language explanation of your selection. Two paths,
              picked automatically:
              <ul className="ml-4 mt-1 flex flex-col gap-1">
                <li>
                  <b>Primary (on-device).</b> If your browser supports on-device AI (Chrome 138+
                  with the built-in Prompt API), the explanation is generated entirely on your
                  computer. No network call leaves your device for this path.
                </li>
                <li>
                  <b>Fallback (server-side).</b> If your browser does not support on-device AI{" "}
                  <em>and</em> you are signed into FluentWith, we fall back to a server-side model
                  via <code>/api/ext/lookup</code>. In that path, the selected text is sent to
                  FluentWith&apos;s servers (with your access token) so we can return a paraphrase.
                  The fallback is only attempted when the on-device path is unavailable; it is
                  never used when on-device is working. If you are not signed in, the Explain tab
                  is hidden silently — we never silently exfiltrate text to the server.
                </li>
              </ul>
              Works on YouTube captions and on regular page text.
            </li>
            <li>
              <b>YouTube captions</b> - on youtube.com and m.youtube.com, the extension lets you click a
              word inside a caption to look it up (the video pauses; closing the popover resumes from the
              same frame), and surfaces an AI icon at the top-right of the caption box that opens
              Translate or Explain on the whole caption line. The caption text and current playback time
              are read locally only when you interact with a caption — they are not transmitted unless you
              also click Translate or Save (which then follow the rules above). The extension does not
              read your video metadata, watch history, subscriptions, or any YouTube account data.
            </li>
            <li>
              <b>Save</b> (optional) - sends the selection plus the surrounding sentence, the page URL,
              the page title, and (on YouTube) the video&apos;s current timestamp to <b>fluentwith.com</b>,
              scoped to your account, so the saved item appears in your practice library and the saved
              caption can replay the moment you learned it. This is the only call that involves our
              servers, and it only fires when you click Save.
            </li>
          </ul>
          <p>
            <b>Authentication</b>: Save is the only action that requires a FluentWith account. The
            extension authenticates to fluentwith.com via a personal access token (a string starting with
            {" "}<code>flw_</code>) that you generate on{" "}
            <Link href="/account/extension">/account/extension</Link>. The token is stored in{" "}
            <code>chrome.storage.local</code> on your machine; it is not synced via Chrome Sync. The
            extension never sees or reads your sign-in cookies. Tokens are revocable from the same page;
            revoking immediately invalidates the extension&apos;s ability to save. Translate, Look up, and
            Explain work without an account and without a token.
          </p>
          <p>
            <b>Permissions the extension requests</b>: <code>storage</code> (for the token, your preferred
            translation language, and the popup&apos;s recent-saves cache) and <em>host permissions</em>
            for the three domains it talks to: <code>api.dictionaryapi.dev</code>,{" "}
            <code>api.mymemory.translated.net</code>, and <code>fluentwith.com</code>. The content script
            runs on all URLs so the selection icon can appear on any page when you select text;
            additional content scripts run only on <code>youtube.com</code> / <code>m.youtube.com</code>
            for the caption interactions described above. None of these scripts read page content other
            than your active selection or the caption you click.
          </p>
          <p>
            <b>What the extension does NOT do</b>: it does not read page content unless you select text or
            click a caption word; it does not send anything to our servers automatically; it does not track
            which pages you visit; it does not contain any analytics or telemetry; it does not load remote
            code. The bundle that ships on the Chrome Web Store is the same bundle you can build locally
            from{" "}
            <a
              href="https://github.com/Saurava69/FluentWithExtension"
              target="_blank"
              rel="noopener noreferrer"
            >
              the public repository at github.com/Saurava69/FluentWithExtension
            </a>
            {" "}(MIT licence).
          </p>
        </Section>

        <Section title="Where the audio goes">
          <p>This is the part that matters most for a voice app. Two paths, depending on the mode:</p>
          <ul>
            <li>
              <b>Reading practice (read-aloud)</b> - your microphone is recorded as a WebM/Opus audio blob in
              your browser. The blob is saved to your browser&apos;s IndexedDB <em>on your device</em> so you
              can replay it on the report page. The blob is sent ONCE to our transcription provider (see
              below) to produce text, then used only by you. We never store, copy, or upload these blobs to
              our servers. Sign-out wipes the IndexedDB store.
            </li>
            <li>
              <b>Conversation practice and drills</b> - when you tap the mic, audio is recorded for the
              duration of your turn, sent ONCE to our transcription provider, the resulting text is saved to
              our database, and the audio blob is dropped from memory. We never store conversation/drill
              audio anywhere - not in your browser, not on our servers.
            </li>
          </ul>
          <p>
            In neither case do we share your audio with anyone except the transcription provider, and only for
            the seconds it takes to produce a transcript.
          </p>
        </Section>

        <Section title="Third parties that process your data">
          <p>
            We use the following processors. Each has its own privacy policy; we link them. We have a data
            processing agreement (DPA) where required.
          </p>
          <ul>
            <li>
              <b>Google (OAuth + Authentication)</b> - handles sign-in. Google receives a sign-in event but
              no other data from us. Google&apos;s use of data from your sign-in is governed by the{" "}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                Google Privacy Policy
              </a>
              . Stored on our side: your Google email, name, profile image URL.
            </li>
            <li>
              <b>Groq (speech-to-text via Whisper)</b> - your audio recordings are sent to Groq for
              transcription. Groq retains audio only as needed to produce the transcript and per their{" "}
              <a href="https://groq.com/privacy-policy/" target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>
              . API requests are not used to train models. We send: the audio file, model name, and language hint.
            </li>
            <li>
              <b>Anthropic (Claude)</b> - your conversation transcripts and session history are sent to
              Anthropic&apos;s Claude API to generate AI replies and end-of-session reports. Anthropic does
              not train on API content per their{" "}
              <a href="https://www.anthropic.com/legal/privacy" target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>
              . Data may be processed in regions outside your country.
            </li>
            <li>
              <b>Cloudflare</b> - content delivery, DDoS protection, and TLS termination for our domain.
              Cloudflare logs IP addresses, request paths, and timing for security purposes. Their{" "}
              <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>{" "}
              and{" "}
              <a href="https://www.cloudflare.com/trust-hub/gdpr/" target="_blank" rel="noopener noreferrer">
                GDPR posture
              </a>{" "}
              cover their handling.
            </li>
            <li>
              <b>Google Analytics 4 (optional)</b> - page views, button clicks, mode selection. Only loaded
              after you accept analytics cookies via our consent banner. Configured with IP anonymization and
              no advertising features. Their{" "}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>{" "}
              applies. You can opt out at any time on our <Link href="/cookies">cookies page</Link>.
            </li>
            <li>
              <b>Email provider (transactional only)</b> - we use SMTP via{" "}
              <span className="italic">whichever provider we&apos;re configured with</span> (e.g., Gmail SMTP,
              SendGrid, AWS SES) to send the welcome email and any future weekly summary emails. We send: your
              email address and the message body.
            </li>
            <li>
              <b>Inngest (background jobs)</b> - schedules and runs our personalization jobs (mistake
              extraction, profile refresh, account purge cron). Receives: your user ID and the event payload
              (e.g., a session ID to process). Their{" "}
              <a href="https://www.inngest.com/privacy" target="_blank" rel="noopener noreferrer">
                privacy policy
              </a>
              .
            </li>
            <li>
              <b>YouTube (embedded videos and captions)</b> - when you use Video practice, we embed
              YouTube video players via the privacy-enhanced{" "}
              <span className="italic">youtube-nocookie.com</span> domain. Loading these embeds
              transmits your IP address and approximate location to Google and may set cookies
              controlled by Google (their behavior, not ours). When you paste a YouTube URL, we
              additionally make server-side requests to YouTube on your behalf to fetch the
              video&apos;s captions; these requests originate from our servers, not from your device.
              We do not send your account, email, or any conversation data to YouTube. Their use
              of any data they receive is governed by the{" "}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                Google Privacy Policy
              </a>
              {" "}and{" "}
              <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
                YouTube Terms of Service
              </a>
              .
            </li>
            <li>
              <b>Postgres database</b> - operated by us (or our managed-database provider, e.g., Aiven, Neon,
              Supabase, RDS). Stores account, sessions, transcripts, mistakes, drills, attempts.
            </li>
          </ul>
        </Section>

        <Section title="What we don't do">
          <ul>
            <li>We don&apos;t sell your data - to anyone, ever.</li>
            <li>We don&apos;t use your conversations to train AI models. Neither do our processors, per their API terms.</li>
            <li>We don&apos;t serve advertising. We don&apos;t use ad-tech tracking pixels (Meta Pixel, TikTok Pixel, Google Ads, etc.).</li>
            <li>We don&apos;t share your data with brokers, scrapers, or affiliates.</li>
            <li>We don&apos;t fingerprint or cross-site track visitors.</li>
            <li>We don&apos;t require you to install anything outside your browser.</li>
          </ul>
        </Section>

        <Section title="Cookies and analytics">
          <p>We use two categories of cookies:</p>
          <ul>
            <li>
              <b>Strictly necessary</b> (always on, no consent required): the auth session cookie set by
              Auth.js when you sign in. Without it, you can&apos;t stay signed in. Cleared on sign-out.
            </li>
            <li>
              <b>Analytics</b> (off by default, opt-in): Google Analytics 4 cookies (
              <code>_ga</code>, <code>_ga_*</code>) for page-view counting and basic funnel measurement.
              Loaded only after you click &quot;Accept&quot; on the cookie banner. You can change your choice
              any time on the <Link href="/cookies">cookies page</Link>.
            </li>
          </ul>
          <p>
            We also use browser <b>localStorage</b> for non-cookie functional state: your difficulty
            preference, the dismissed-banner flag, and the voice-disclosure acknowledgment. These never leave
            your device.
          </p>
          <p>
            We use browser <b>IndexedDB</b> to store Reading-mode audio clips on your device, as described
            above. Cleared on sign-out.
          </p>
        </Section>

        <Section title="How long we keep it">
          <p>
            <b>Account and practice data</b>: kept on your account until you delete it. If you delete your
            account, we mark it for removal and hard-delete all related rows within 30 days (you can restore
            within those 30 days by signing back in). Backups are rotated within the same window.
          </p>
          <p>
            <b>Server logs</b>: 30 days, then deleted.
          </p>
          <p>
            <b>Audio clips in your browser</b>: until you sign out or clear browser storage. We don&apos;t
            control retention here - your browser does.
          </p>
        </Section>

        <Section title="Where data is stored">
          <p>
            Our database is hosted with a managed Postgres provider in a region we choose for latency and
            availability. Third-party processors (Groq, Anthropic, Google, Cloudflare, Inngest) operate
            globally and may process data in regions outside your country, including the US and EU. Where
            required for GDPR transfers, we rely on the processor&apos;s Standard Contractual Clauses (SCCs)
            or equivalent transfer mechanism.
          </p>
        </Section>

        <Section title="Your rights - GDPR (EU/UK users)">
          <p>If you live in the EEA, UK, or Switzerland, you have the right to:</p>
          <ul>
            <li>
              <b>Access</b> - get a copy of your personal data. Email us at{" "}
              <a href={`mailto:${support}`}>{support}</a> from your account address and we&apos;ll send
              you a JSON dump.
            </li>
            <li>
              <b>Rectify</b> - correct inaccurate data. Edit goal/language on your account page, or email us.
            </li>
            <li>
              <b>Erase</b> - delete your account and all related data. Account page → Delete. We hard-delete
              within 30 days.
            </li>
            <li>
              <b>Restrict / object</b> - ask us to stop processing for a specific purpose. Email us.
            </li>
            <li>
              <b>Data portability</b> - receive your data in a machine-readable format. Email us at{" "}
              <a href={`mailto:${support}`}>{support}</a> and we&apos;ll send you the JSON dump.
            </li>
            <li>
              <b>Withdraw consent</b> - for analytics, do this any time on the{" "}
              <Link href="/cookies">cookies page</Link>.
            </li>
            <li>
              <b>Lodge a complaint</b> - with your local supervisory authority. UK users:{" "}
              <a href="https://ico.org.uk/" target="_blank" rel="noopener noreferrer">ICO</a>.
            </li>
          </ul>
          <p>
            Our legal bases for processing under GDPR Article 6:
          </p>
          <ul>
            <li><b>Performance of a contract</b> (Art 6(1)(b)) - to provide the practice service you signed up for.</li>
            <li><b>Legitimate interests</b> (Art 6(1)(f)) - abuse prevention, security logs, service improvement.</li>
            <li><b>Consent</b> (Art 6(1)(a)) - analytics cookies and any future marketing emails.</li>
          </ul>
        </Section>

        <Section title="Your rights - DPDP Act 2023 (Indian users)">
          <p>If you&apos;re in India, you have the right to:</p>
          <ul>
            <li>Access a summary of personal data being processed.</li>
            <li>Correct inaccurate or incomplete data.</li>
            <li>Erase data when it&apos;s no longer needed for the purpose collected.</li>
            <li>Withdraw consent at any time.</li>
            <li>Nominate someone to exercise these rights on your behalf in case of incapacity or death.</li>
            <li>Lodge a grievance with us first; if unresolved, with the Data Protection Board of India.</li>
          </ul>
          <p>
            For grievance redressal under the DPDP Act, our designated contact is{" "}
            <a href={`mailto:${support}`}>{support}</a>. We will respond within the timeframes specified by
            the Act.
          </p>
        </Section>

        <Section title="Children">
          <p>
            fluentwith is not intended for children under 13 (or under the digital-consent age in your
            jurisdiction; 16 in some EU countries). We don&apos;t knowingly collect data from children. If
            you believe a child has signed up, email us and we&apos;ll delete the account.
          </p>
        </Section>

        <Section title="Security">
          <p>
            We use TLS for all connections, hash all session tokens, scope every database query to the
            authenticated user, and rate-limit our APIs. Passwords aren&apos;t a thing for us - Google handles
            authentication. We have a Content Security Policy that blocks third-party script injection. We
            keep dependencies current and run security audits before each release.
          </p>
          <p>
            No system is perfectly secure. If you notice a vulnerability, email{" "}
            <a href={`mailto:${support}`}>{support}</a> with &quot;security&quot; in the subject line.
          </p>
        </Section>

        <Section title="Changes to this policy">
          <p>
            If we make a material change (new processor, new data category, change of legal basis), we will
            update the &quot;Last updated&quot; date at the top and email signed-up users at least 14 days
            before the change takes effect for ongoing data. Minor edits (typos, link fixes) are updated in
            place without notification.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            Privacy questions, GDPR/DPDP requests, or anything else:{" "}
            <a href={`mailto:${support}`}>{support}</a>.
          </p>
        </Section>
      </article>

      <SiteFooter />
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="flex flex-col gap-2 text-sm text-[var(--color-ink-2)] [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-[var(--color-ink)]">
        {children}
      </div>
    </section>
  );
}
