// Server-component shell — gates the settings page on auth and loads
// the profile fields the client island needs to render. The form
// itself lives in AccountSettings.tsx as a client island. This split
// exists because the parent /account/layout.tsx no longer enforces
// auth (see the comment there for the soft-delete edge case it was
// creating).
//
// The profile fields (name, email, defaultDifficulty, nativeLanguage,
// primaryGoal) come from the `users` table — same fields onboarding
// writes — so the user sees and edits the exact same answers they
// gave during sign-up. This mirrors the coach's settings sheet which
// also reads/writes these three fields via /api/me/onboarding.

import { eq } from "drizzle-orm";
import { requireAuth } from "@/lib/requireAuth";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { AccountSettings } from "./AccountSettings";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const { userId } = await requireAuth("/account");

  const [profile] = await db
    .select({
      name: users.name,
      email: users.email,
      defaultDifficulty: users.defaultDifficulty,
      nativeLanguage: users.nativeLanguage,
      primaryGoal: users.primaryGoal,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return (
    <AccountSettings
      profile={{
        name: profile?.name ?? null,
        email: profile?.email ?? "",
        defaultDifficulty: profile?.defaultDifficulty ?? "intermediate",
        nativeLanguage: profile?.nativeLanguage ?? null,
        primaryGoal: profile?.primaryGoal ?? null,
      }}
    />
  );
}
