// /app/coach/[threadId] — server component shell.
//
// Loads the active thread, the last 50 turns for initial render, the
// thread list (drawer seed), user signals, and onboarding fields.
// Hands the bundle to CoachClient which manages SSE + UI state.
//
// 404 path: if the threadId doesn't belong to the user (or has been
// soft-deleted), redirect to /app/coach which will pick another
// thread or create a fresh one.

import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import {
  getCoachThread,
  listCoachThreads,
  listRecentCoachTurns,
} from "@/lib/db/queries/coach";
import { gatherUserSignals } from "@/lib/coach/signals";
import { CoachClient } from "../CoachClient";
import "../coach.css";

export const dynamic = "force-dynamic";

export default async function CoachThreadPage({
  params,
}: {
  params: Promise<{ threadId: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const { threadId } = await params;

  const thread = await getCoachThread(userId, threadId);
  if (!thread) redirect("/app/coach");

  const [turns, signals, userRow, threadList] = await Promise.all([
    listRecentCoachTurns(thread.id, 50),
    gatherUserSignals(userId),
    db
      .select({
        primaryGoal: users.primaryGoal,
        nativeLanguage: users.nativeLanguage,
        defaultDifficulty: users.defaultDifficulty,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((rs) => rs[0] ?? null),
    listCoachThreads(userId),
  ]);

  // Last activity timestamp drives the header's "Last spoke" pill.
  const lastActivityIso = turns.length > 0
    ? turns[turns.length - 1]!.endedAt.toISOString()
    : null;

  // Strip Date objects so this survives the server→client boundary.
  const initialTurns = turns.map((t) => ({
    id: t.id,
    role: t.role as "user" | "assistant" | "system",
    content: t.content,
    toolCalls: t.toolCalls ?? null,
    position: t.position,
  }));

  const initialThreads = threadList.map((t) => ({
    id: t.id,
    title: t.title,
    startedAt: t.startedAt.toISOString(),
    lastMessageAt: t.lastMessageAt?.toISOString() ?? null,
    preview: t.preview,
  }));

  return (
    <main className="coach-surface mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
      <CoachClient
        threadId={thread.id}
        threadTitle={thread.title}
        firstName={session.user.name?.split(" ")[0] ?? null}
        initialTurns={initialTurns}
        initialThreads={initialThreads}
        lastActivityIso={lastActivityIso}
        streakDays={signals.streakDays}
        dueReviewCount={signals.dueReviewCount}
        primaryGoal={userRow?.primaryGoal ?? null}
        nativeLanguage={userRow?.nativeLanguage ?? null}
        defaultDifficulty={userRow?.defaultDifficulty ?? "intermediate"}
      />
    </main>
  );
}
