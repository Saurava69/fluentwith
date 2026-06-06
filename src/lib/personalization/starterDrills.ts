// Starter drill library - hand-curated, generic, never-personalized drills
// used as a fallback when a user's queue is empty.
//
// The personalization pipeline (extractMistakes → detectRecurring →
// generateExercises) only fires when the user has produced enough
// signal: ≥3 active mistakes for one ruleKey across recent sessions. New
// users + light users + users between sessions hit empty-queue states
// constantly. Empty queue = dead end UX. Starter drills fill the gap.
//
// Each starter has:
//   - type: one of the fixed drill types (the existing scoring code
//           handles every type already)
//   - difficulty: which level it targets
//   - prompt: shown to the user
//   - payload: type-specific shape per src/lib/db/schema/exercises.ts
//
// We DON'T set targetRuleKeys on starters - they're not closing any
// recurring pattern. The drill page renders a "Warm-up" chip when this
// array is empty so users know it's not personalized to them.
//
// To add new starters: append to STARTER_DRILLS. Pick a stable id so
// recently-shown filtering works (we hash that id into the inserted row).

import type {
  ExercisePayload,
  FillBlankPayload,
  RewritePayload,
  ScenarioPromptPayload,
  VocabSwapPayload,
} from "@/lib/db/schema/exercises";

type Difficulty = "beginner" | "intermediate" | "advanced";
type DrillType = "fill_blank" | "rewrite" | "vocab_swap" | "scenario_prompt";

export interface StarterDrill {
  /** Stable identifier - used to avoid repeating starters back-to-back.
   *  Stored in `prompt` prefix as a HIDDEN sentinel comment so we can
   *  filter on it later without a separate column. */
  id: string;
  type: DrillType;
  difficulty: Difficulty;
  prompt: string;
  payload: ExercisePayload;
}

// ─── Beginner ───────────────────────────────────────────────────────────
const BEGINNER: StarterDrill[] = [
  {
    id: "starter-b-fill-articles-01",
    type: "fill_blank",
    difficulty: "beginner",
    prompt: "Fill the blanks with the right article (a / an / the).",
    payload: {
      items: [
        { sentence: "I work in ___ office near the station.", correct: "an", options: ["a", "an", "the"] },
        { sentence: "Can you pass me ___ pen on the table?", correct: "the", options: ["a", "an", "the"] },
        { sentence: "She wants to be ___ doctor when she grows up.", correct: "a", options: ["a", "an", "the"] },
        { sentence: "We had dinner at ___ Italian restaurant downtown.", correct: "an", options: ["a", "an", "the"] },
      ],
    } satisfies FillBlankPayload,
  },
  {
    id: "starter-b-vocab-everyday-01",
    type: "vocab_swap",
    difficulty: "beginner",
    prompt: "Swap the awkward phrase for a more natural one.",
    payload: {
      items: [
        {
          source: "I want to do an appointment with the doctor next week.",
          awkwardSpan: "do an appointment",
          betterOptions: ["make an appointment", "have an appointment", "book an appointment"],
          correct: "make an appointment",
        },
        {
          source: "We can shift the meeting to Thursday if you are busy.",
          awkwardSpan: "shift the meeting",
          betterOptions: ["move the meeting", "change the meeting", "reschedule the meeting"],
          correct: "reschedule the meeting",
        },
        {
          source: "Please tell me the time when you reach office.",
          awkwardSpan: "reach office",
          betterOptions: ["get to the office", "arrive at the office", "come to the office"],
          correct: "get to the office",
        },
      ],
    } satisfies VocabSwapPayload,
  },
  {
    id: "starter-b-scenario-introduce-01",
    type: "scenario_prompt",
    difficulty: "beginner",
    prompt:
      "Introduce yourself in 60–90 seconds: your name, where you're from, what you do, and one thing you enjoy. Speak naturally - you'll get feedback on pace and word choice.",
    payload: {
      prompt: "Self-introduction (60-90 seconds)",
      framework: "free",
      minSeconds: 60,
      maxSeconds: 90,
    } satisfies ScenarioPromptPayload,
  },
  {
    id: "starter-b-rewrite-too-formal-01",
    type: "rewrite",
    difficulty: "beginner",
    prompt: "Rewrite this sentence in casual English. Keep the meaning.",
    payload: {
      source: "I would like to inquire about the possibility of obtaining a refund for my recent purchase.",
      hint: "Sound friendly, not formal - like you're texting a friend who works at the store.",
      exemplars: [
        "Hey, can I get a refund for what I just bought?",
        "Hi, I'd like to ask about getting a refund for my recent order.",
        "Could I return what I bought and get my money back?",
      ],
    } satisfies RewritePayload,
  },
];

// ─── Intermediate ───────────────────────────────────────────────────────
const INTERMEDIATE: StarterDrill[] = [
  {
    id: "starter-i-fill-prep-01",
    type: "fill_blank",
    difficulty: "intermediate",
    prompt: "Fill the blanks with the right preposition.",
    payload: {
      items: [
        { sentence: "She's been working ___ that project for three weeks.", correct: "on", options: ["on", "in", "at", "for"] },
        { sentence: "I'm not really good ___ remembering names.", correct: "at", options: ["on", "in", "at", "with"] },
        { sentence: "The decision depends ___ the outcome of the review.", correct: "on", options: ["on", "from", "of", "with"] },
        { sentence: "They specialize ___ enterprise software.", correct: "in", options: ["on", "in", "at", "with"] },
        { sentence: "We're aiming ___ a Q3 launch.", correct: "for", options: ["for", "to", "at", "on"] },
      ],
    } satisfies FillBlankPayload,
  },
  {
    id: "starter-i-rewrite-status-01",
    type: "rewrite",
    difficulty: "intermediate",
    prompt:
      "Rewrite as a tight standup status update - yesterday / today / blockers. Keep it under 30 seconds spoken.",
    payload: {
      source:
        "So um, yesterday I was kind of working on the login bug and I think I figured out what's wrong but I didn't fully fix it yet. Today I'm probably going to keep working on that and also start looking at the other ticket. I don't really have a blocker right now I think.",
      hint: "Three short sentences. No 'kind of', 'probably', 'I think'. Lead with a verb.",
      exemplars: [
        "Yesterday: traced the login bug to the session-cookie path. Today: ship the fix and start on FW-431. No blockers.",
        "Yesterday: identified the cause of the login bug. Today: deploy the fix; pick up the next ticket. Blocker: none.",
      ],
    } satisfies RewritePayload,
  },
  {
    id: "starter-i-vocab-hedges-01",
    type: "vocab_swap",
    difficulty: "intermediate",
    prompt: "Replace the hedge with a more confident phrasing.",
    payload: {
      items: [
        {
          source: "I think maybe we could probably try to ship it next week.",
          awkwardSpan: "I think maybe we could probably try to",
          betterOptions: ["I'd recommend we", "Let's", "We should"],
          correct: "I'd recommend we",
        },
        {
          source: "Sort of, the data kind of suggests that the conversion might be down a bit.",
          awkwardSpan: "Sort of, the data kind of suggests that the conversion might be down a bit",
          betterOptions: ["Conversion is down", "The data shows conversion is down", "Conversion dropped this week"],
          correct: "The data shows conversion is down",
        },
        {
          source: "I just wanted to maybe quickly run something by you if that's okay.",
          awkwardSpan: "I just wanted to maybe quickly run something by you if that's okay",
          betterOptions: ["Got a minute? Quick question.", "Do you have a moment? I have a question.", "Quick question - got a sec?"],
          correct: "Got a minute? Quick question.",
        },
      ],
    } satisfies VocabSwapPayload,
  },
  {
    id: "starter-i-scenario-tell-me-01",
    type: "scenario_prompt",
    difficulty: "intermediate",
    prompt:
      "Answer 'Tell me about yourself' as if it's a job interview. 60–90 seconds. Use the STAR-ish flow: who you are now, one specific accomplishment, what you're looking for next.",
    payload: {
      prompt: "Tell me about yourself - interview answer",
      framework: "STAR",
      minSeconds: 60,
      maxSeconds: 90,
    } satisfies ScenarioPromptPayload,
  },
];

// ─── Advanced ───────────────────────────────────────────────────────────
const ADVANCED: StarterDrill[] = [
  {
    id: "starter-a-rewrite-passive-01",
    type: "rewrite",
    difficulty: "advanced",
    prompt:
      "Rewrite to active voice and tighten. Cut anything that doesn't change the meaning. Aim for half the length.",
    payload: {
      source:
        "It was decided by the team that the implementation of the new framework should be postponed until such time as the relevant stakeholders had been adequately consulted, and a final decision regarding the scope of the project could be reached.",
      hint: "Subject before verb. Cut 'It was decided that'. Cut 'such time as'. Cut 'adequately'. Cut 'the relevant'.",
      exemplars: [
        "We decided to postpone the new framework until stakeholders had been consulted and the scope was finalised.",
        "The team postponed the framework rollout pending stakeholder consultation and a final scope decision.",
      ],
    } satisfies RewritePayload,
  },
  {
    id: "starter-a-vocab-register-01",
    type: "vocab_swap",
    difficulty: "advanced",
    prompt: "Choose the option that fits the register the sentence is reaching for.",
    payload: {
      items: [
        {
          source: "Per our prior conversation, I am writing to confirm the details discussed.",
          awkwardSpan: "Per our prior conversation",
          betterOptions: [
            "Following up on our conversation",
            "As we discussed",
            "Pursuant to our previous discussion",
          ],
          correct: "Following up on our conversation",
        },
        {
          source: "The findings strongly evince a positive correlation between the two variables.",
          awkwardSpan: "strongly evince",
          betterOptions: ["clearly show", "demonstrate", "indicate"],
          correct: "demonstrate",
        },
        {
          source: "I wanted to circle back regarding the deck that you had previously sent over.",
          awkwardSpan: "circle back regarding the deck that you had previously sent over",
          betterOptions: [
            "follow up on your deck",
            "share thoughts on your deck",
            "respond to your deck",
          ],
          correct: "share thoughts on your deck",
        },
      ],
    } satisfies VocabSwapPayload,
  },
  {
    id: "starter-a-scenario-disagree-01",
    type: "scenario_prompt",
    difficulty: "advanced",
    prompt:
      "Disagree with this position and argue the other side. Position: 'Companies should require all employees to work from the office five days a week.' 90–120 seconds. Use one concrete example.",
    payload: {
      prompt: "Argue against mandatory return-to-office",
      framework: "PREP",
      minSeconds: 90,
      maxSeconds: 120,
    } satisfies ScenarioPromptPayload,
  },
  {
    id: "starter-a-rewrite-jargon-01",
    type: "rewrite",
    difficulty: "advanced",
    prompt:
      "Rewrite for a smart non-technical audience. No jargon. Same precision.",
    payload: {
      source:
        "We're observing increased latency on the p99 attributable to a head-of-line blocking issue in the upstream API gateway, and we're hot-swapping to an HTTP/2-multiplexed transport to mitigate.",
      hint: "What's actually happening + what you're doing about it. No 'p99', no 'HOL'.",
      exemplars: [
        "A small share of requests is taking much longer than usual because one slow request blocks the others. We're moving to a transport that handles them in parallel, which should fix it.",
        "Some requests are slow because they're queueing behind a stuck one upstream. We're switching to a method that lets requests flow in parallel.",
      ],
    } satisfies RewritePayload,
  },
];

const ALL_STARTERS: StarterDrill[] = [...BEGINNER, ...INTERMEDIATE, ...ADVANCED];

/**
 * Pick a starter drill for this difficulty, avoiding any prompts that are
 * already in `recentPrompts` (the prompts of starters this user has been
 * shown recently - used for de-dupe). Falls back to an arbitrary starter
 * at this level if every option has been seen, then to ANY starter if the
 * difficulty has zero matches (defensive).
 */
export function pickStarterForDifficulty(
  difficulty: Difficulty,
  recentPrompts: string[],
): StarterDrill {
  const seen = new Set(recentPrompts);
  const atLevel = ALL_STARTERS.filter((d) => d.difficulty === difficulty);
  const unseen = atLevel.find((d) => !seen.has(d.prompt));
  if (unseen) return unseen;
  // Everything at this level has been seen recently - rotate back to the
  // first one (better than empty UX).
  if (atLevel.length > 0) return atLevel[0];
  // No starters configured for this difficulty (shouldn't happen). Fall
  // through to anything.
  return ALL_STARTERS[0];
}
