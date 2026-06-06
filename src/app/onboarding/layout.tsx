// /onboarding - gated so only signed-in users hit it.

import { requireAuth, getCachedOnboardingStatus } from "@/lib/requireAuth";
import { redirect } from "next/navigation";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await requireAuth("/onboarding");
  // If already onboarded, send them to the app.
  if (await getCachedOnboardingStatus(userId)) redirect("/app");
  return children;
}
