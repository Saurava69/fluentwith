// All app routes under /app are gated. One layout for the whole tree -
// replaces per-feature layouts. The AppShell wraps every page with the
// global navigation (sidebar on desktop, bottom tabs on mobile),
// branching to focus mode for active practice/video sessions.

import { requireAuth, getCachedOnboardingStatus } from "@/lib/requireAuth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/nav/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await requireAuth("/app");
  // Onboarding gate: if the user hasn't picked a goal/level/native lang yet,
  // bounce to /onboarding. The onboarding helper returns true if any of the
  // three intake fields are set, since we treat any of them as "started".
  const done = await getCachedOnboardingStatus(userId);
  if (!done) redirect("/onboarding");
  return <AppShell>{children}</AppShell>;
}
