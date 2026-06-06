// User dashboard at /app — formerly the home page. Renders for authenticated
// + onboarded users only (gated by the parent layout).
//
// Branches the first-time experience by session count:
//   0 ended sessions  → <WelcomeFirstSession /> — focused, single CTA into
//                       Casual mode at their onboarded difficulty + a small
//                       "what to expect" panel. The user can dismiss to
//                       see the regular dashboard.
//   1–4 ended         → regular dashboard + a SuggestNextBanner above the
//                       mode grid recommending a mode they haven't tried.
//   5+ ended          → regular dashboard, untouched.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getUserJourneyState } from "@/lib/db/queries/sessions";
import { HomeHeader } from "@/components/home/HomeHeader";
import { HomeContent } from "@/components/home/HomeContent";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { WelcomeFirstSession } from "@/components/home/WelcomeFirstSession";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export default async function AppHomePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  // Pull both pieces of state we need for the welcome decision in parallel.
  // - journey: did the user ever finish a session? which modes?
  // - profile: their onboarded difficulty (so the welcome CTA deep-links
  //   to /app/practice/casual?difficulty=<their level>)
  const [journey, profile] = await Promise.all([
    getUserJourneyState(session.user.id),
    db
      .select({ defaultDifficulty: users.defaultDifficulty, primaryGoal: users.primaryGoal })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1)
      .then((rows) => rows[0] ?? null),
  ]);

  const isFirstTime = journey.endedSessionCount === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-8 px-4 pb-12 pt-6 sm:gap-12 sm:px-6 sm:pb-16 sm:pt-10">
      <HomeHeader />
      {isFirstTime ? (
        <WelcomeFirstSession
          difficulty={profile?.defaultDifficulty ?? "intermediate"}
          firstName={session.user.name?.split(" ")[0] ?? null}
          primaryGoal={profile?.primaryGoal ?? null}
        />
      ) : (
        <HomeContent
          modesCompleted={journey.modesCompleted}
          totalSessions={journey.endedSessionCount}
        />
      )}
      <SiteFooter />
    </main>
  );
}
