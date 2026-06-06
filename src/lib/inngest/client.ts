// Inngest client + event-name registry.
//
// All jobs live under /lib/inngest/functions/*.ts and are registered with the
// Next.js route handler at /api/inngest/route.ts. Local dev: run
// `npx inngest-cli@latest dev` in a second terminal — it auto-discovers the
// app, replays events, and surfaces step-level inspection.
//
// Production deploy (Vercel): set INNGEST_EVENT_KEY + INNGEST_SIGNING_KEY in
// the dashboard, then add your app under https://app.inngest.com.

import { EventSchemas, Inngest } from "inngest";
import type { ModeId } from "@/lib/modes";

// ─── Typed event names ──────────────────────────────────────────────────────
// Adding a new event = add it here AND in the EventSchemas record below.

export type Events = {
  /** Fired by /api/sessions/[id]/end and /analyze after a successful analyze.
   *  Triggers mistake extraction → recurring detection → exercise generation. */
  "session/analyzed": {
    data: { sessionId: string; userId: string; mode: ModeId };
  };

  /** Fired by /api/sessions/[id]/end-reading after a successful reading
   *  analyze. Triggers reading-specific mistake extraction (pronunciation
   *  patterns), which then fans into the same recurring-pattern detector
   *  and exercise generator that conversational mode uses. */
  "reading/analyzed": {
    data: { sessionId: string; userId: string };
  };

  /** Fired by extractMistakes.ts when a recurring rulekey crosses threshold.
   *  Triggers exercise generation for that ruleKey. */
  "personalization/recurring_mistake_detected": {
    data: { userId: string; ruleKey: string; category: string; count: number };
  };

  /** Fired manually or after every Nth session (and by daily cron) to
   *  refresh the user's profile snapshot. */
  "profile/refresh": {
    data: { userId: string };
  };
};

export const inngest = new Inngest({
  id: "english-practice",
  schemas: new EventSchemas().fromRecord<Events>(),
});
