// Mode → SEO landing page mapping.
//
// Single source of truth that connects:
//   1. The mode cards on the marketing homepage (/).
//   2. The footer's "Practice areas" link list.
//   3. The internal-link block at the bottom of each landing page
//      (via SISTER_LINKS in ModeLandingPage.tsx).
//
// Adding a new mode:
//   - Add the entry below.
//   - Add the registry entry in src/components/marketing/ModeLandingPage.tsx
//     (it has its own SISTER_LINKS today; we keep them separate so an
//     unfilled-but-valid landing page doesn't show a dead sister link
//     during partial rollouts).
//
// Why a separate mapping rather than attaching `landingSlug` to each
// MODES entry: keeping marketing concerns out of `lib/modes.ts` keeps
// that file focused on chat-mode behavior (system prompts, difficulty
// guides, mode selection). Landing pages are a marketing artifact —
// they live with the marketing components.

import type { ModeMeta } from "@/lib/modes";

export interface ModeLandingLink {
  /** ModeMeta.id this landing page corresponds to. */
  modeId: ModeMeta["id"];
  /** Slug under /practice/ — used to build the href. */
  slug: string;
  /** Short label for the footer / sister-link list. */
  shortLabel: string;
}

/** Ordered for navigation: most-used modes first. The marketing
 *  homepage iterates `MODES` (not this list) so order here doesn't
 *  affect the home grid; only the footer + sister-link block use it. */
export const MODE_LANDING_LINKS: ModeLandingLink[] = [
  { modeId: "casual", slug: "casual-english", shortLabel: "Casual conversation" },
  { modeId: "interview", slug: "interview-english", shortLabel: "Interview English" },
  { modeId: "workplace", slug: "business-english", shortLabel: "Business English" },
  { modeId: "video", slug: "video-english", shortLabel: "Video practice" },
  { modeId: "travel", slug: "travel-english", shortLabel: "Travel English" },
  { modeId: "networking", slug: "networking-english", shortLabel: "Networking English" },
  { modeId: "debate", slug: "english-debate", shortLabel: "English debate" },
  { modeId: "storytelling", slug: "storytelling-english", shortLabel: "Storytelling" },
  { modeId: "reading", slug: "english-pronunciation", shortLabel: "Pronunciation" },
];

/** Look up the landing-page slug for a given mode id. Returns null
 *  when the mode doesn't have a landing page yet (defensive — every
 *  mode should have one, but partial rollouts happen). */
export function landingHrefForMode(modeId: ModeMeta["id"]): string | null {
  const found = MODE_LANDING_LINKS.find((m) => m.modeId === modeId);
  return found ? `/practice/${found.slug}` : null;
}
