"use client";

// Bottom tab bar — mobile only (<lg). Fixed bottom, safe-area aware so
// it sits above the iOS home indicator. 5 slots: 4 primary destinations
// + a "More" button that opens MoreSheet.
//
// Active state matches the sidebar's logic via isItemActive(). Active
// item shows a coral icon + label; inactive items are muted.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { MOBILE_PRIMARY, isItemActive, type NavItem } from "@/lib/nav/items";
import { cn } from "@/lib/utils/cn";
import { MoreSheet } from "./MoreSheet";

interface Props {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  onSignOut?: () => void;
}

export function BottomTabs({ user, onSignOut }: Props) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  // Active when pathname is in any of the secondary destinations.
  const moreActive = isMoreActive(pathname);

  return (
    <>
      <nav
        className={cn(
          "lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-line)] bg-[var(--color-paper)]/95 backdrop-blur",
          // safe-area-inset-bottom keeps the tab bar above the home indicator
          // on iOS without padding the unsafe area on Android.
          "pb-[env(safe-area-inset-bottom,0px)]",
        )}
        aria-label="Primary"
      >
        <ul className="flex items-stretch justify-around">
          {MOBILE_PRIMARY.map((item) => (
            <TabItem key={item.id} item={item} active={isItemActive(item, pathname)} />
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="More"
              className={cn(
                "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition",
                moreActive ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]",
              )}
            >
              <MoreHorizontal className="h-5 w-5" />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} user={user} onSignOut={onSignOut} />
    </>
  );
}

function TabItem({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <li className="flex-1">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition",
          active ? "text-[var(--color-coral)]" : "text-[var(--color-mute)]",
        )}
      >
        <Icon className="h-5 w-5" />
        <span>{item.label}</span>
      </Link>
    </li>
  );
}

function isMoreActive(pathname: string): boolean {
  // The More tab is "active" when the current route belongs to a
  // secondary destination (anything not in MOBILE_PRIMARY).
  for (const item of MOBILE_PRIMARY) {
    if (isItemActive(item, pathname)) return false;
  }
  // /account is always under "More".
  return pathname.startsWith("/account") || pathname.startsWith("/app/video") || pathname.startsWith("/app/reading") || pathname.startsWith("/app/drills") || pathname.startsWith("/app/history");
}
