// User dashboard at /app - formerly the home page. Renders for authenticated
// + onboarded users only (gated by the parent layout).
//
// Branches the first-time experience by session count:
//   0 ended sessions  → <WelcomeFirstSession /> - focused, single CTA into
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
import { pickWordsForDate } from "@/lib/wordOfTheDay/words";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

/** UTC YYYY-MM-DD for the current date - used as the WOTD selection
 *  key. UTC (not server-local) so all users worldwide see the same
 *  word on the same day, regardless of where the lambda happened to
 *  run. */
function todayUtcDateKey(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${(d.getUTCMonth() + 1).toString().padStart(2, "0")}-${d.getUTCDate().toString().padStart(2, "0")}`;
}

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

  // Word of the day - deterministic by UTC date, picked server-side so
  // SSR matches the client and the picks survive a hydration round trip.
  const wotdDateKey = todayUtcDateKey();
  const wotdWords = pickWordsForDate(new Date(), 3);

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
          wotdWords={wotdWords}
          wotdDateKey={wotdDateKey}
        />
      )}
      <SiteFooter />
    </main>
  );
}
