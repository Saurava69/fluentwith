import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";

export const metadata: Metadata = {
  title: "Terms - fluentwith",
  description: "Terms of service for fluentwith users.",
  alternates: { canonical: "https://fluentwith.com/terms" },
};

const LAST_UPDATED = "2026-06-08";

export default function TermsPage() {
  const support = process.env.SUPPORT_EMAIL || "support@fluentwith.com";
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10"
    >
      <MarketingNav />

      <article className="flex flex-col gap-6 leading-relaxed">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Terms of service</h1>
          <p className="text-sm text-[var(--color-mute)]">Last updated: {LAST_UPDATED}</p>
          <p className="text-sm text-[var(--color-ink-2)]">
            These terms govern your use of fluentwith. By signing in, you accept them. If you don&apos;t,
            don&apos;t use the service. Privacy is covered separately in our{" "}
            <Link href="/privacy">privacy policy</Link>.
          </p>
        </header>

        <Section title="The service">
          <p>
            fluentwith is an AI-powered English conversation and pronunciation practice tool. It uses
            third-party AI providers (Anthropic for chat, Groq for speech-to-text) to generate replies,
            transcripts, and feedback. The service is provided on a best-effort basis with no guarantee of
            availability, accuracy, or specific learning outcomes.
          </p>
        </Section>

        <Section title="Your account">
          <p>
            You sign in with Google - we don&apos;t accept email/password accounts. You&apos;re responsible
            for keeping your Google account secure. One person per account; sharing is not allowed. We may
            suspend or terminate accounts that show signs of abuse, automation, or account-sharing.
          </p>
          <p>
            You must be at least 13 years old (or the digital-consent age in your country, e.g., 16 in some
            EU member states). If you&apos;re under that age, don&apos;t sign up.
          </p>
        </Section>

        <Section title="Acceptable use">
          <ul>
            <li>Don&apos;t use the service to abuse, harass, threaten, or harm anyone.</li>
            <li>Don&apos;t attempt to extract our prompts, scrape content programmatically, reverse-engineer the AI behavior, or circumvent rate-limits.</li>
            <li>Don&apos;t feed content you don&apos;t have the right to share - other people&apos;s private conversations, copyrighted material verbatim, confidential or classified information, personal data of third parties.</li>
            <li>Don&apos;t use the service for high-stakes decisions: legal advice, medical diagnoses, financial planning, hiring decisions. It&apos;s a practice tool, not a professional service.</li>
            <li>Don&apos;t resell access, repackage outputs, or build a competing product using our outputs.</li>
            <li>Don&apos;t generate content that violates Anthropic&apos;s or Groq&apos;s usage policies (illegal acts, CSAM, weapons, malware, election manipulation, etc.). Their policies apply through us.</li>
          </ul>
          <p>
            We may remove content, suspend access, or terminate accounts that violate these rules without
            prior notice if the violation is serious.
          </p>
        </Section>

        <Section title="Content ownership">
          <p>
            <b>Your content</b> - the words you say or type during practice belong to you. You grant us a
            limited license to process them as needed to provide the service: store them in your account,
            forward them to AI providers for replies and analysis, generate drills, render reports.
          </p>
          <p>
            <b>AI outputs</b> - AI-generated replies, reports, and drills are produced for your personal use.
            Outputs may be similar or identical for different users (the AI doesn&apos;t produce uniquely
            copyrightable work for each prompt). You may use them however you like for personal practice; you
            may not rebrand them or redistribute them as a product.
          </p>
          <p>
            <b>Our content</b> - the app itself, our system prompts, the rule taxonomy, the curated reading
            passages, the drill templates, the brand, and the design are ours. You can&apos;t copy or
            redistribute them without permission.
          </p>
        </Section>

        <Section title="Embedded YouTube content (Video practice)">
          <p>
            Video practice embeds third-party YouTube videos via the YouTube IFrame Player API. When you
            watch an embedded video, your interaction with that player - and any data Google collects from
            it - is governed by the{" "}
            <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
              YouTube Terms of Service
            </a>
            {" "}and the{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
              Google Privacy Policy
            </a>
            . By using Video practice, you agree to those documents in addition to ours.
          </p>
          <p>
            <b>Non-affiliation.</b> fluentwith is not affiliated with, endorsed by, sponsored by, or
            officially connected to YouTube, Google LLC, or any video creator whose content appears via
            embed. The YouTube name, logo, and player are trademarks of Google LLC. We embed videos under
            the standard public-embed permissions YouTube grants for embeddable content; we make no claim
            of ownership over the embedded videos themselves, and we do not host them.
          </p>
          <p>
            <b>Curated library.</b> The curated clips that appear in our library are publicly-uploaded
            videos selected for educational fit. Curators (channel owners) can disable embedding at any
            time on YouTube&apos;s side; if that happens, the clip will silently stop working in our
            library and we will replace it on our next content update.
          </p>
          <p>
            <b>User-pasted URLs.</b> When you paste a YouTube URL, you represent that it points to a video
            that is publicly available and embeddable. We do not verify ownership of the content; we rely
            on YouTube&apos;s own embed-permission flags. We are not responsible for the content of any
            video you choose to practice with.
          </p>
        </Section>

        <Section title="Saved vocabulary retention">
          <p>
            When you tap a word or sentence in Video practice (or save a Word of the Day), we store the
            following in your account: the surface form, the dictionary headword, the part of speech and
            pronunciation, our cached definition, the surrounding cue text, and a reference to the source
            video or curated content. This data persists indefinitely while your account is active so that
            saved vocabulary is available for review whenever you come back.
          </p>
          <p>
            You can delete individual saved items at any time from{" "}
            <Link href="/app/saved">/app/saved</Link>. Deleting your account (via the{" "}
            <Link href="/account">account page</Link>) removes all saved items along with the rest of
            your data within the timelines specified in the privacy policy.
          </p>
        </Section>

        <Section title="AI accuracy disclaimer">
          <p>
            The AI partner is good but not perfect. It will sometimes:
          </p>
          <ul>
            <li>Get facts wrong (including about English grammar) or hallucinate plausible-but-incorrect information.</li>
            <li>Miss subtleties of accent, register, or culture.</li>
            <li>Produce unhelpful or generic feedback occasionally.</li>
            <li>Mishear words during transcription, especially for rare names, technical terms, or strong accents.</li>
          </ul>
          <p>
            <b>Don&apos;t rely on the AI&apos;s corrections as authoritative for high-stakes situations.</b>
            For exams, formal qualifications, or important communication, verify with a human expert. We
            don&apos;t guarantee the AI&apos;s output is correct, complete, or up-to-date.
          </p>
        </Section>

        <Section title="Service availability">
          <p>
            We aim for high uptime but make no guarantees. The service depends on third-party APIs (Google
            for sign-in, Groq for transcription, Anthropic for AI) - when they&apos;re down, we&apos;re
            partially or fully down. We may also intentionally take the service offline for maintenance,
            usually with notice when possible.
          </p>
          <p>
            We may change, restrict, or discontinue features at any time. Material changes will be
            communicated via email or in-app notice. Continued use after a change constitutes acceptance.
          </p>
        </Section>

        <Section title="Pricing and billing">
          <p>
            Today fluentwith is free to use. We may introduce paid tiers in the future; if we do, existing
            users will be notified via email at least 14 days before any change takes effect, and any data
            you generated under the free tier remains accessible (or exportable). We won&apos;t turn an
            existing free feature into a paid one without that notice period.
          </p>
        </Section>

        <Section title="Termination">
          <p>
            <b>By you</b> - delete your account anytime from the <Link href="/account">account page</Link>.
            Your data is hard-deleted within 30 days; you can restore by signing back in within those 30
            days.
          </p>
          <p>
            <b>By us</b> - we may suspend or terminate accounts that violate these terms. We&apos;ll notify
            you when we can; in serious cases (abuse, security risk) we may act immediately. After
            termination, your data is hard-deleted within 30 days unless legal hold requires longer
            retention.
          </p>
        </Section>

        <Section title="Limits of liability">
          <p>
            fluentwith is provided &quot;as-is&quot; without warranties of any kind. To the maximum extent
            permitted by applicable law, we disclaim all implied warranties (merchantability, fitness for a
            particular purpose, non-infringement).
          </p>
          <p>
            We are not liable for indirect, incidental, consequential, special, or punitive damages -
            including but not limited to loss of profits, business opportunity, data, goodwill, or
            substitute services - even if we&apos;ve been advised of the possibility.
          </p>
          <p>
            Our total aggregate liability for any claim relating to the service is capped at the greater of
            (a) USD 50 or (b) the total amount you paid us in the 12 months before the claim arose. Some
            jurisdictions don&apos;t allow these limits; in those, our liability is limited to the maximum
            extent permitted.
          </p>
        </Section>

        <Section title="Indemnification">
          <p>
            You agree to indemnify and hold us harmless from claims arising out of (a) your violation of
            these terms, (b) your violation of someone else&apos;s rights (privacy, IP, etc.), or (c) content
            you submitted to the service.
          </p>
        </Section>

        <Section title="Governing law and disputes">
          <p>
            These terms are governed by the laws of <b>India</b>, without regard to conflict-of-law
            principles. Any dispute will be resolved by arbitration seated in Bengaluru, India, conducted
            under the Arbitration and Conciliation Act, 1996, by a sole arbitrator we and you mutually
            appoint. Language: English.
          </p>
          <p>
            EU/UK consumers retain any non-waivable rights granted by their local law (e.g., the right to
            bring claims in their country of residence under consumer-protection rules).
          </p>
        </Section>

        <Section title="Changes to these terms">
          <p>
            We may update these terms. Material changes (governing law, liability caps, content rules) will
            be communicated via email or in-app notice at least 14 days before they take effect. Continued
            use after the effective date means acceptance. The &quot;Last updated&quot; date at the top
            shows the most recent version.
          </p>
        </Section>

        <Section title="Contact">
          <p>
            Questions about these terms: <a href={`mailto:${support}`}>{support}</a>.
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
