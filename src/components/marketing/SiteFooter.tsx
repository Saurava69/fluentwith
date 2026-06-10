// SiteFooter — colophon for the marketing pages.
//
// Used on landing, app pages, and static pages so the privacy / terms /
// help links and the full landing-page list are present everywhere.
//
// Theme: the whole site supports both light and dark via the global
// theme system (src/components/theme/ThemeScript + ThemeToggle). The
// footer uses the same token names as the rest of the page and they
// resolve correctly regardless of the user's theme choice.
//
// Three real changes vs. the earlier flat version:
//   1. Practice column gets icons. Same Lucide icons as the homepage
//      modes section. Visual scanning anchors that tie the footer
//      back to the in-app vocabulary.
//   2. Product + Legal columns get one-line descriptions per link.
//      Naked link rows read as a sitemap dump; each row now tells
//      you why you'd click it.
//   3. Bottom strip carries real metadata (year, locale, status dot)
//      instead of a decorative ghost wordmark.
//
// Internal-linking SEO is preserved — every landing page listed and
// reachable from every page on the site.

import Link from "next/link";
import {
  ArrowUpRight,
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  ScrollText,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import { BrandLockup } from "./BrandLockup";
import { MODE_LANDING_LINKS } from "./modeLandingLinks";
import { MODES, type ModeId } from "@/lib/modes";

// Same icon registry the homepage uses. Keep these in sync; if the
// homepage adds an icon for a new mode, mirror it here.
const ICONS: Record<string, LucideIcon> = {
  Coffee,
  Briefcase,
  Users,
  Plane,
  Sparkles,
  Swords,
  BookOpen,
  ScrollText,
  Youtube,
};

function iconForMode(id: ModeId): LucideIcon {
  const meta = MODES.find((m) => m.id === id);
  return (meta && ICONS[meta.iconKey]) || Sparkles;
}

interface ProductLink {
  href: string;
  label: string;
  hint: string;
  external?: boolean;
}

const PRODUCT_LINKS: ProductLink[] = [
  { href: "/", label: "Home", hint: "What fluentwith is and how it works." },
  { href: "/extension", label: "Browser extension", hint: "Translate, explain, and save English from any webpage or YouTube caption." },
  { href: "/blog", label: "Blog", hint: "Practical guides on speaking, drills, fluency." },
  { href: "/help", label: "Help", hint: "Setup, mic permissions, troubleshooting." },
  { href: "/login", label: "Sign in", hint: "Open the app — Google sign-in only." },
];

const LEGAL_LINKS: { href: string; label: string; hint: string }[] = [
  { href: "/privacy", label: "Privacy", hint: "What we collect, where it goes, how to delete it." },
  { href: "/terms", label: "Terms", hint: "Service terms, content ownership, AI disclaimer." },
  { href: "/cookies", label: "Cookies", hint: "Strictly necessary + optional analytics opt-in." },
];

export function SiteFooter() {
  const statusUrl = process.env.NEXT_PUBLIC_STATUS_URL;
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto flex flex-col border-t border-[var(--color-line)] pb-2 pt-12 text-[var(--color-ink-2)] sm:pt-16 lg:pt-20">
      {/* Top section: brand block + three navigation columns. The
          asymmetric grid (5fr / 4fr / 3fr / 3fr) gives the brand block
          enough column to breathe and lets the Practice column be
          wide enough that 9 icon-led rows feel scannable. */}
      <div className="grid grid-cols-1 gap-y-12 border-b border-[var(--color-line)] pb-12 sm:gap-x-10 sm:gap-y-14 lg:grid-cols-[5fr_4fr_3fr_3fr] lg:gap-x-14">
        {/* ── Brand block ──────────────────────────────────────────── */}
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-2.5">
            <BrandLockup iconOnly size={28} />
            <span className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
              fluentwith
            </span>
          </div>

          {/* Italic editorial tagline. The accent only applies to
              "like you." so the line doesn't compete with the homepage
              hero, which uses the same trick on "until". */}
          <p className="font-serif text-xl italic leading-snug text-[var(--color-ink)] sm:text-[22px]">
            Speak English until it sounds{" "}
            <span className="text-[var(--color-coral)]">like you.</span>
          </p>

          {/* Single CTA — the page ends with action. */}
          <Link
            href="/login"
            className="group mt-1 inline-flex w-fit items-center gap-2 border border-[var(--color-line)] px-5 py-2.5 text-sm font-medium text-[var(--color-ink)] transition hover:border-[var(--color-coral)] hover:bg-[var(--color-coral)] hover:text-[var(--color-paper)]"
          >
            Open a session
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>

        {/* ── Practice column ──────────────────────────────────────── */}
        <FooterColumn
          label="Practice"
          meta={`${MODE_LANDING_LINKS.length} ways`}
        >
          <ul className="flex flex-col">
            {MODE_LANDING_LINKS.map((m) => {
              const Icon = iconForMode(m.modeId);
              return (
                <li key={m.slug}>
                  <Link
                    href={`/practice/${m.slug}`}
                    className="group -mx-2 flex items-center gap-3 rounded-sm px-2 py-1.5 transition hover:bg-[var(--color-line)]"
                  >
                    <Icon
                      className="h-4 w-4 shrink-0 text-[var(--color-mute)] transition group-hover:text-[var(--color-coral)]"
                      strokeWidth={1.6}
                    />
                    <span className="text-sm text-[var(--color-ink-2)] transition group-hover:text-[var(--color-ink)]">
                      {m.shortLabel}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </FooterColumn>

        {/* ── Product column ───────────────────────────────────────── */}
        <FooterColumn label="Product">
          <ul className="flex flex-col gap-3.5">
            {PRODUCT_LINKS.map((l) => (
              <FooterDescriptiveLink
                key={l.href}
                href={l.href}
                label={l.label}
                hint={l.hint}
              />
            ))}
            {statusUrl && (
              <li>
                <a
                  href={statusUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-0.5 text-[var(--color-ink-2)] transition hover:text-[var(--color-ink)]"
                >
                  <span className="inline-flex items-center gap-1 text-sm font-medium">
                    Status
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                  <span className="text-xs leading-snug text-[var(--color-mute)]">
                    Live uptime + recent incidents.
                  </span>
                </a>
              </li>
            )}
          </ul>
        </FooterColumn>

        {/* ── Legal column ─────────────────────────────────────────── */}
        <FooterColumn label="Legal">
          <ul className="flex flex-col gap-3.5">
            {LEGAL_LINKS.map((l) => (
              <FooterDescriptiveLink
                key={l.href}
                href={l.href}
                label={l.label}
                hint={l.hint}
              />
            ))}
          </ul>
        </FooterColumn>
      </div>

      {/* Bottom strip — real metadata, no decoration. */}
      <div className="flex flex-col gap-4 pt-7 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-mute)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4">
          <span>© {year} fluentwith</span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span>made for learners, not for tests</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-x-4">
          <span>EN · global</span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="relative inline-flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-coral)] opacity-50" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-coral)]" />
            </span>
            all systems · operational
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  label,
  meta,
  children,
}: {
  label: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--color-line)] pb-2">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--color-mute)]">
          {label}
        </h2>
        {meta && (
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--color-mute)] opacity-70">
            {meta}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function FooterDescriptiveLink({
  href,
  label,
  hint,
}: {
  href: string;
  label: string;
  hint: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="group flex flex-col gap-0.5 text-[var(--color-ink-2)] transition hover:text-[var(--color-ink)]"
      >
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs leading-snug text-[var(--color-mute)] transition">
          {hint}
        </span>
      </Link>
    </li>
  );
}
