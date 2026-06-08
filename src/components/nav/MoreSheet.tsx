"use client";

// Bottom-sheet listing the destinations not in the primary mobile tab
// bar. Triggered by the "More" button on BottomTabs. Closes on
// outside-click, Escape, or after the user picks an item (so the next
// page lands clean).

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { MOBILE_SECONDARY, isItemActive, type NavItem } from "@/lib/nav/items";
import { cn } from "@/lib/utils/cn";

interface Props {
  open: boolean;
  onClose: () => void;
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  onSignOut?: () => void;
}

export function MoreSheet({ open, onClose, user, onSignOut }: Props) {
  const pathname = usePathname();

  // Esc to close. Body scroll lock while open so the user doesn't
  // accidentally scroll the page underneath.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="More navigation"
      className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
    >
      {/* Backdrop. */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--color-ink)]/30"
      />

      {/* Sheet. */}
      <div
        className="relative max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-[var(--color-line)] bg-[var(--color-paper)] pb-[env(safe-area-inset-bottom,0px)] shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            More
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-[var(--color-mute)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="flex flex-col gap-0.5 px-2 pb-3">
          {MOBILE_SECONDARY.map((item) => (
            <SheetItem key={item.id} item={item} active={isItemActive(item, pathname)} onPick={onClose} />
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--color-line)] px-4 py-3">
          {user && (
            <div className="flex items-center gap-2 text-xs text-[var(--color-ink-2)]">
              <SheetAvatar user={user} />
              <span className="min-w-0 truncate">{user.name || user.email}</span>
            </div>
          )}
          <ThemeToggle />
        </div>

        {onSignOut && (
          <form action={onSignOut as unknown as string} className="border-t border-[var(--color-line)]">
            <button
              type="submit"
              className="flex w-full items-center gap-2 px-4 py-3 text-sm text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink-2)]"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function SheetItem({ item, active, onPick }: { item: NavItem; active: boolean; onPick: () => void }) {
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        onClick={onPick}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition",
          active
            ? "bg-[var(--color-coral)]/12 text-[var(--color-ink)]"
            : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]",
        )}
      >
        <Icon className={cn("h-4 w-4", active ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]")} />
        <span>{item.label}</span>
      </Link>
    </li>
  );
}

function SheetAvatar({ user }: { user: { name?: string | null; email?: string | null; image?: string | null } }) {
  if (user.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.image} alt="" className="h-7 w-7 rounded-full" />;
  }
  const letter = (user.name || user.email || "·")[0]!.toUpperCase();
  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-ink)] text-xs font-semibold uppercase text-[var(--color-paper)]">
      {letter}
    </div>
  );
}
