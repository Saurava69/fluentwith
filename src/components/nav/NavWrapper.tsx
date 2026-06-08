"use client";

// Client-side branch between full app shell (sidebar + bottom tabs) and
// focus mode (just an exit chip). The decision lives client-side
// because it depends on the URL, which usePathname makes available.
//
// Focus mode triggers when the user is INSIDE an active session:
//   /app/practice/[mode]      -- chat/voice practice
//   /app/video/[sessionId]    -- live video session
// The picker pages (/app/video, /app/reading, etc.) get the full shell.

import { usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { BottomTabs } from "./BottomTabs";
import { FocusExitButton } from "./FocusExitButton";

interface Props {
  user?: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  } | null;
  /** Server action prop. Type is `() => void` to satisfy the client
   *  boundary; the actual function is a server action declared in the
   *  parent server component. */
  onSignOut?: () => void;
  children: React.ReactNode;
}

const FOCUS_PATTERNS = [
  /^\/app\/practice\/[^/]+$/, // /app/practice/casual etc.
  /^\/app\/video\/[^/]+$/,    // /app/video/<sessionId>
  /^\/app\/saved\/review$/,   // SRS drill - also a focus session
];

function isFocusMode(pathname: string): boolean {
  return FOCUS_PATTERNS.some((re) => re.test(pathname));
}

export function NavWrapper({ user, onSignOut, children }: Props) {
  const pathname = usePathname();
  const focus = isFocusMode(pathname);

  if (focus) {
    return (
      <>
        <FocusExitButton />
        {children}
      </>
    );
  }

  return (
    <>
      <Sidebar user={user} onSignOut={onSignOut} />
      <BottomTabs user={user} onSignOut={onSignOut} />
      {/* Desktop: leave room for the 220px sidebar. Mobile: leave room
          for the bottom tab bar (h-14 + safe-area). */}
      <div className="lg:pl-[220px]">
        <div className="pb-20 lg:pb-0">{children}</div>
      </div>
    </>
  );
}
