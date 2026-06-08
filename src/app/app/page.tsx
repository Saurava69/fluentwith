// User dashboard at /app - formerly the home page. Renders for authenticated
// + onboarded users only (gated by the parent layout).
//
// Branches the first-time experience by session count:
//   0 ended sessions  → <WelcomeFirstSession /> - focused, single CTA into
//                       Casual mode at their onboarded difficulty + a small
//                       "what to expect" panel.
//   1+ ended          → <HomeContent /> - new dashboard with Today card,
//                       extension promo, recently-saved strip, mode grid,
//                       and Word of the Day.
//
// The legacy <HomeHeader> is gone — the global AppShell sidebar +
// bottom tabs now own brand, nav, account chip, and theme toggle.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getUserJourneyState } from "@/lib/db/queries/sessions";
import { countDueForReview, listSavedItems } from "@/lib/db/queries/savedItems";
import { listExtensionTokens } from "@/lib/db/queries/extensionTokens";
import { userHasCoachActivity } from "@/lib/db/queries/coach";
import { HomeContent } from "@/components/home/HomeContent";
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
  const userId = session.user.id;

  // Pull all the server data we need for the dashboard in parallel.
  // Saved items + due count + extension tokens are new for the
  // redesign; journey + profile were already loaded. hasCoachActivity
  // drives whether the TodayCard's coach intro nudge fires (only if
  // the user has never opened the coach).
  const [journey, profile, recentSaves, dueCount, extTokens, hasCoachActivity] = await Promise.all([
    getUserJourneyState(userId),
    db
      .select({ defaultDifficulty: users.defaultDifficulty, primaryGoal: users.primaryGoal })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    listSavedItems(userId, { limit: 6 }),
    countDueForReview(userId),
    listExtensionTokens(userId),
    userHasCoachActivity(userId),
  ]);

  // Word of the day - deterministic by UTC date, picked server-side so
  // SSR matches the client and the picks survive a hydration round trip.
  const wotdDateKey = todayUtcDateKey();
  const wotdWords = pickWordsForDate(new Date(), 3);

  const isFirstTime = journey.endedSessionCount === 0;
  const firstName = session.user.name?.split(" ")[0] ?? null;
  // Most-recent activity across all of the user's active extension tokens.
  // last_used_at is bumped on every authenticated /api/ext/* request, so
  // this is a real liveness signal — but we hand it to the UI raw rather
  // than collapsing to a boolean. The card prefers showing "Last used 2h
  // ago" or "Never used yet" over a pretty-but-misleading "Connected"
  // pill. null = no token has ever been used (or no tokens exist).
  const extensionLastUsedAt = extTokens.reduce<Date | null>((latest, t) => {
    if (!t.lastUsedAt) return latest;
    if (!latest || t.lastUsedAt > latest) return t.lastUsedAt;
    return latest;
  }, null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 px-4 pb-12 pt-6 sm:gap-8 sm:px-6 sm:pb-16 sm:pt-8">
      {isFirstTime ? (
        <WelcomeFirstSession
          difficulty={profile?.defaultDifficulty ?? "intermediate"}
          firstName={firstName}
          primaryGoal={profile?.primaryGoal ?? null}
        />
      ) : (
        <HomeContent
          modesCompleted={journey.modesCompleted}
          totalSessions={journey.endedSessionCount}
          wotdWords={wotdWords}
          wotdDateKey={wotdDateKey}
          firstName={firstName}
          recentSaves={recentSaves}
          dueCount={dueCount}
          extensionLastUsedAt={extensionLastUsedAt}
          hasCoachActivity={hasCoachActivity}
        />
      )}
    </main>
  );
}
