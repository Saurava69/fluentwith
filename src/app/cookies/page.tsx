import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { CookieSettingsToggle } from "./CookieSettingsToggle";

export const metadata: Metadata = {
  title: "Cookies - fluentwith",
  description:
    "How fluentwith uses cookies and similar storage. Manage your analytics opt-in / opt-out.",
  alternates: { canonical: "https://fluentwith.com/cookies" },
};

export default function CookiesPage() {
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <article className="flex flex-col gap-6 leading-relaxed">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Cookies &amp; storage</h1>
          <p className="text-sm text-[var(--color-mute)]">Last updated: 2026-06-08</p>
          <p className="text-sm text-[var(--color-ink-2)]">
            What we store on your device, why, and how to control it. The full handling of personal data is
            in the <Link href="/privacy">privacy policy</Link>.
          </p>
        </header>

        {/* Live consent toggle - works right here on this page. */}
        <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight">Your analytics choice</h2>
          <p className="mt-1 text-sm text-[var(--color-ink-2)]">
            Pick whether we can load Google Analytics on your device. Takes effect on next page load.
          </p>
          <div className="mt-4">
            <CookieSettingsToggle />
          </div>
        </section>

        <Section title="Strictly necessary (always on)">
          <p>These keep the app working. They can&apos;t be disabled.</p>
          <Table
            rows={[
              {
                name: "authjs.session-token",
                purpose: "Keeps you signed in. Set when you complete Google sign-in.",
                lifetime: "Cleared on sign-out (server-side session, ~30 days max).",
                provider: "fluentwith (first-party)",
              },
              {
                name: "authjs.csrf-token",
                purpose: "CSRF protection for the sign-in flow.",
                lifetime: "Session.",
                provider: "fluentwith (first-party)",
              },
              {
                name: "authjs.callback-url",
                purpose: "Remembers where to send you after sign-in.",
                lifetime: "Session.",
                provider: "fluentwith (first-party)",
              },
            ]}
          />
        </Section>

        <Section title="Analytics (off by default - opt-in)">
          <p>
            We&apos;d like to know which features people use so we know what to improve. Loaded only after you
            click &quot;Accept analytics&quot; on our banner (or above on this page).
          </p>
          <Table
            rows={[
              {
                name: "_ga",
                purpose: "Distinguishes unique visitors. Used by Google Analytics 4.",
                lifetime: "2 years.",
                provider: "Google Analytics",
              },
              {
                name: "_ga_<measurement-id>",
                purpose: "Persists session state for Google Analytics 4.",
                lifetime: "2 years.",
                provider: "Google Analytics",
              },
            ]}
          />
          <p>
            Our GA4 setup uses IP anonymization, has Google Signals disabled, and does not use Google&apos;s
            advertising features. You can opt out at any time using the toggle above.
          </p>
        </Section>

        <Section title="Browser localStorage (not cookies)">
          <p>
            We also store a few small values in your browser&apos;s localStorage. These never leave your
            device.
          </p>
          <Table
            rows={[
              {
                name: "fluentwith:cookie-consent",
                purpose: "Your accept/reject choice for analytics cookies.",
                lifetime: "Until you clear browser storage.",
                provider: "fluentwith",
              },
              {
                name: "english-practice:difficulty",
                purpose: "Your selected difficulty level on the home page.",
                lifetime: "Until you clear browser storage.",
                provider: "fluentwith",
              },
              {
                name: "english-practice:dismissed-suggestion",
                purpose: "Hides the &quot;try this next&quot; suggestion banner once dismissed.",
                lifetime: "Until you clear browser storage.",
                provider: "fluentwith",
              },
              {
                name: "voice-disclosure",
                purpose: "Remembers you&apos;ve seen the voice-data-flow disclosure modal.",
                lifetime: "Until you clear browser storage.",
                provider: "fluentwith",
              },
            ]}
          />
        </Section>

        <Section title="Browser IndexedDB (not cookies)">
          <p>
            For Reading mode (read-aloud practice) we save your audio recording to an IndexedDB database
            called <code className="rounded bg-[var(--color-paper-2)] px-1 py-0.5 font-mono text-xs">fluentwith-audio</code>{" "}
            on your device, so you can replay it on the report page. The recording never leaves your device
            except for the brief transcription round-trip to our STT provider (Groq). We wipe this database
            when you sign out.
          </p>
        </Section>

        <Section title="Third-party cookies from embedded videos (Video practice)">
          <p>
            When you use Video practice (curated clips or pasting your own YouTube URL), we embed
            the YouTube player using the privacy-enhanced{" "}
            <span className="font-mono">youtube-nocookie.com</span> domain. This embed loads
            resources from Google&apos;s servers and may set cookies controlled by Google
            (typically only after you press play). The cookies are set by Google, not by us, and we
            don&apos;t have access to them.
          </p>
          <p className="mt-2">
            Domains involved when you watch a video:
          </p>
          <ul className="mt-2 ml-6 list-disc">
            <li><span className="font-mono">www.youtube.com</span> - used for the IFrame Player API loader (controls play / pause / seek from our page).</li>
            <li><span className="font-mono">www.youtube-nocookie.com</span> - the privacy-enhanced embed itself; lower cookie footprint than the standard youtube.com embed.</li>
            <li><span className="font-mono">s.ytimg.com</span> - Google&apos;s static-asset CDN that serves the player widget code.</li>
          </ul>
          <p className="mt-2">
            If you don&apos;t want any of this to load, simply don&apos;t use Video practice. The
            other modes (Casual, Interview, Workplace, etc.) don&apos;t embed third-party content
            and won&apos;t reach Google&apos;s domains for video.
          </p>
        </Section>

        <Section title="No advertising or cross-site trackers">
          <p>
            We don&apos;t use Meta Pixel, TikTok Pixel, Google Ads, X (Twitter) tags, LinkedIn Insight, or
            any similar tracker. We don&apos;t fingerprint your browser. We don&apos;t share data with ad
            networks.
          </p>
        </Section>

        <Section title="How to clear everything">
          <p>
            <b>Sign-out</b> from your <Link href="/account">account page</Link> - clears the auth cookie and
            wipes the audio IndexedDB.
          </p>
          <p>
            <b>Browser settings</b> - every browser has a &quot;clear site data&quot; option in its developer
            tools (Application tab → Storage in Chrome/Edge; Storage tab in Firefox; Develop → Empty Caches
            in Safari). This clears cookies + localStorage + IndexedDB in one shot.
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
      <div className="flex flex-col gap-3 text-sm text-[var(--color-ink-2)] [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-[var(--color-ink)]">
        {children}
      </div>
    </section>
  );
}

interface Row {
  name: string;
  purpose: string;
  lifetime: string;
  provider: string;
}

function Table({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)]">
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--color-paper-2)] text-[11px] uppercase tracking-wider text-[var(--color-mute)]">
          <tr>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Purpose</th>
            <th className="px-3 py-2 font-medium">Lifetime</th>
            <th className="px-3 py-2 font-medium">Provider</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-[var(--color-line)] align-top">
              <td className="px-3 py-2 font-mono text-xs text-[var(--color-ink)]">{r.name}</td>
              <td className="px-3 py-2 text-[var(--color-ink-2)]">{r.purpose}</td>
              <td className="px-3 py-2 text-[var(--color-ink-2)]">{r.lifetime}</td>
              <td className="px-3 py-2 text-[var(--color-ink-2)]">{r.provider}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
