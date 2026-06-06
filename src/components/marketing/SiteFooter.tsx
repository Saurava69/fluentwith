// Shared site footer — used on landing, app pages, and static pages so the
// privacy / terms / help / status links are present everywhere.

import Link from "next/link";

export function SiteFooter() {
  const statusUrl = process.env.NEXT_PUBLIC_STATUS_URL;
  return (
    <footer className="mt-auto flex flex-col gap-3 border-t border-[var(--color-line)] pt-6 text-[11px] text-[var(--color-mute)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:text-xs">
      <span>© {new Date().getFullYear()} fluentwith. Voice-to-voice coaching, powered by AI.</span>
      <nav className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href="/privacy" className="hover:text-[var(--color-ink)]">Privacy</Link>
        <Link href="/terms" className="hover:text-[var(--color-ink)]">Terms</Link>
        <Link href="/cookies" className="hover:text-[var(--color-ink)]">Cookies</Link>
        <Link href="/help" className="hover:text-[var(--color-ink)]">Help</Link>
        {statusUrl && (
          <a href={statusUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--color-ink)]">
            Status ↗
          </a>
        )}
      </nav>
    </footer>
  );
}
