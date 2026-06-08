// Single source of truth for the in-app navigation.
//
// Sidebar (desktop), BottomTabs (mobile), and MoreSheet (mobile overflow)
// all consume this list, so a label / icon / order change happens in one
// place. The `group` field drives the section labels in the desktop
// sidebar; `mobilePrimary: true` marks the items that get a top-level
// slot in the bottom tab bar (the rest fall into More).

import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bookmark,
  Clock,
  GraduationCap,
  Home,
  MessageCircle,
  Music,
  Sparkles,
  User,
  Video,
} from "lucide-react";

export type NavGroup = "coach" | "practice" | "library" | "insights" | "account";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: NavGroup;
  /** True if this destination gets a dedicated mobile bottom-tab slot.
   *  Exactly four items should be primary; the fifth slot is reserved
   *  for the "More" sheet button. */
  mobilePrimary?: boolean;
  /** Optional hrefPrefix used for active-state matching when the item
   *  has nested routes (e.g. "/app/practice/casual" should still
   *  highlight the Practice item). Defaults to `href`. */
  matchPrefix?: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  // Coach group — the daily-return surface. Top of the sidebar so it
  // reads as the front door of the relationship; first slot in the
  // mobile bottom tabs for the same reason.
  { id: "coach", label: "Coach", href: "/app/coach", icon: GraduationCap, group: "coach", mobilePrimary: true, matchPrefix: "/app/coach" },

  // Practice group ────────────────────────────────────────────────────
  // Home stays mobile-primary (slot 2 by ordering). It's the daily
  // dashboard with the Today card.
  { id: "home", label: "Home", href: "/app", icon: Home, group: "practice", mobilePrimary: true, matchPrefix: "/app" },
  // Practice has its own picker page (src/app/app/practice/page.tsx)
  // that hosts the mode grid + difficulty selector. The active-session
  // route /app/practice/[mode] inherits the matchPrefix so this nav
  // item stays highlighted while a session is in progress (focus mode
  // hides the nav anyway, but keeps semantics consistent). Demoted out
  // of mobilePrimary to make room for Coach in slot 1; Practice is now
  // reachable via Home (the mode grid is one tap from Home anyway) or
  // via the More sheet on mobile.
  { id: "practice", label: "Practice", href: "/app/practice", icon: MessageCircle, group: "practice", matchPrefix: "/app/practice" },
  { id: "video", label: "Video", href: "/app/video", icon: Video, group: "practice", matchPrefix: "/app/video" },
  { id: "reading", label: "Reading", href: "/app/reading", icon: Music, group: "practice", matchPrefix: "/app/reading" },
  { id: "drills", label: "Drills", href: "/app/drills", icon: Sparkles, group: "practice", matchPrefix: "/app/drills" },

  // Library group ─────────────────────────────────────────────────────
  { id: "saved", label: "Saved", href: "/app/saved", icon: Bookmark, group: "library", mobilePrimary: true, matchPrefix: "/app/saved" },
  { id: "history", label: "History", href: "/app/history", icon: Clock, group: "library", matchPrefix: "/app/history" },

  // Insights group ────────────────────────────────────────────────────
  { id: "progress", label: "Progress", href: "/app/progress", icon: BarChart3, group: "insights", mobilePrimary: true, matchPrefix: "/app/progress" },

  // Account (rendered separately in the sidebar footer; included here
  // so MoreSheet can pick it up too).
  { id: "account", label: "Account", href: "/account", icon: User, group: "account", matchPrefix: "/account" },
] as const;

export const GROUP_LABELS: Record<Exclude<NavGroup, "account">, string> = {
  coach: "Coach",
  practice: "Practice",
  library: "Library",
  insights: "Insights",
};

/** True if `pathname` falls under this nav item's territory. The match
 *  is prefix-based by default so deep routes (e.g. /app/saved/review)
 *  highlight the parent (Saved). The Home entry handles the exact-match
 *  case to avoid lighting up on every /app/* route. */
export function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.id === "home") return pathname === "/app";
  const prefix = item.matchPrefix ?? item.href;
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

/** The four items that get a dedicated bottom-tab slot. The fifth slot
 *  is the More button (rendered separately by BottomTabs). */
export const MOBILE_PRIMARY: readonly NavItem[] = NAV_ITEMS.filter((i) => i.mobilePrimary);

/** Items shown only in the More sheet (everything not primary, plus
 *  Account which lives in the sidebar footer on desktop). */
export const MOBILE_SECONDARY: readonly NavItem[] = NAV_ITEMS.filter((i) => !i.mobilePrimary);

/** Sidebar grouping order. Account is rendered in the sidebar footer,
 *  not under a group, so it's excluded here. */
export const SIDEBAR_GROUPS: readonly { id: Exclude<NavGroup, "account">; items: readonly NavItem[] }[] = [
  { id: "coach", items: NAV_ITEMS.filter((i) => i.group === "coach") },
  { id: "practice", items: NAV_ITEMS.filter((i) => i.group === "practice") },
  { id: "library", items: NAV_ITEMS.filter((i) => i.group === "library") },
  { id: "insights", items: NAV_ITEMS.filter((i) => i.group === "insights") },
] as const;
