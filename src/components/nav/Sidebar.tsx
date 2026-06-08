"use client";

// Persistent left rail. Desktop only (lg:+). Renders three grouped
// sections (Practice / Library / Insights) plus a footer with the
// theme toggle, the user chip, and the Account link. The brand lockup
// at the top doubles as a Home shortcut.
//
// The active state is computed from `usePathname()` against each item's
// matchPrefix (see lib/nav/items.ts#isItemActive). The active item gets
// a coral background; inactive items hover-tint in paper-2.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { BrandLockup } from "@/components/marketing/BrandLockup";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { GROUP_LABELS, SIDEBAR_GROUPS, isItemActive, type NavItem } from "@/lib/nav/items";
import { cn } from "@/lib/utils/cn";

interface SidebarProps {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  /** Server-action wired by AppShell (the parent server component). */
  onSignOut?: () => void;
}

export function Sidebar({ user, onSignOut }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      // Hidden under lg: the bottom-tab bar takes over there. Sticky so
      // the nav follows the user as they scroll long pages (Saved,
      // History).
      className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-[220px] lg:flex-col lg:border-r lg:border-[var(--color-line)] lg:bg-[var(--color-paper)]"
      aria-label="Primary"
    >
      {/* Brand */}
      <Link href="/app" className="flex items-center gap-2 px-5 py-5" aria-label="FluentWith home">
        <BrandLockup size={28} />
      </Link>

      {/* Groups */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.id} className="mb-4">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)]">
              {GROUP_LABELS[group.id]}
            </p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <SidebarItem key={item.id} item={item} active={isItemActive(item, pathname)} />
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer: theme toggle + user chip + sign out. */}
      <div className="flex flex-col gap-2 border-t border-[var(--color-line)] p-3">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/account"
            className={cn(
              "flex flex-1 items-center gap-2 rounded-full px-2 py-1.5 text-xs font-medium transition",
              pathname.startsWith("/account")
                ? "bg-[var(--color-coral)]/10 text-[var(--color-ink)]"
                : "hover:bg-[var(--color-paper-2)]",
            )}
          >
            <UserAvatar user={user} />
            <span className="min-w-0 truncate">
              {user?.name || user?.email || "Account"}
            </span>
          </Link>
          <ThemeToggle />
        </div>
        {onSignOut && (
          <form action={onSignOut as unknown as string}>
            <button
              type="submit"
              className="inline-flex w-full items-center gap-2 rounded-full px-3 py-1.5 text-xs text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink-2)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </form>
        )}
      </div>
    </aside>
  );
}

function SidebarItem({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex items-center gap-2.5 rounded-full px-3 py-2 text-sm font-medium transition",
          active
            ? "bg-[var(--color-coral)]/12 text-[var(--color-ink)]"
            : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]",
        )}
      >
        <Icon
          className={cn(
            "h-4 w-4 shrink-0",
            active ? "text-[var(--color-coral)]" : "text-[var(--color-mute)] group-hover:text-[var(--color-ink-2)]",
          )}
        />
        <span>{item.label}</span>
      </Link>
    </li>
  );
}

function UserAvatar({ user }: { user?: SidebarProps["user"] }) {
  if (user?.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.image} alt="" className="h-6 w-6 shrink-0 rounded-full" />;
  }
  const letter = (user?.name || user?.email || "·")[0]!.toUpperCase();
  return (
    <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-ink)] text-[10px] font-semibold uppercase text-[var(--color-paper)]">
      {letter}
    </div>
  );
}
