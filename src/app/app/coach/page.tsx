// /app/coach (no thread id) — server-side redirect into the user's
// most-recent thread, creating one if they have none. The whole UI
// lives at /app/coach/[threadId] so the URL is shareable across
// browser tabs and refresh-stable.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import {
  createCoachThread,
  getMostRecentCoachThread,
} from "@/lib/db/queries/coach";

export const dynamic = "force-dynamic";

export default async function CoachIndexPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  // Pick the most recent non-deleted thread, OR create a fresh empty
  // one if the user has nothing (new account, or just deleted them
  // all). The new-thread path keeps the UX intact: there is always
  // a thread to land on at /app/coach.
  let thread = await getMostRecentCoachThread(userId);
  if (!thread) {
    thread = await createCoachThread(userId);
  }
  redirect(`/app/coach/${thread.id}`);
}
