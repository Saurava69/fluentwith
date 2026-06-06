import { z } from "zod";

// Inline mode/difficulty enums - kept in sync with src/lib/modes.ts and the
// Postgres enums in src/lib/db/schema/enums.ts. Three sources of truth, all
// matching strings.
export const ModeSchema = z.enum([
  "casual",
  "interview",
  "workplace",
  "travel",
  "networking",
  "debate",
  "storytelling",
  "reading",
  "video",
]);
export const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);

// ─── Telemetry: live signals collected in the browser during the session ────
// Most fields are optional so old session records (pre-VAD) still validate.
export const TelemetrySchema = z.object({
  /** Average words-per-minute over the full session, computed from real speakingMs. */
  wpm: z.number().min(0).max(400),
  /** { "um": 4, "like": 7 } - user-side counts (regex tally; STT often strips "um/uh").
   *  Keys are filler/hedge tokens (capped at 50 chars to bound payload size). */
  fillers: z.record(z.string().max(50), z.number().int().nonnegative()),
  /** Detected pauses inside user turns. */
  pauses: z.array(z.object({ atMs: z.number(), durationMs: z.number() })),
  /** Total wall-clock seconds the session lasted. */
  durationSec: z.number().int().nonnegative(),
  /** Of that, how many ms the user actually voiced audio (from VAD). */
  userSpeakingMs: z.number().int().nonnegative(),

  // ── Audio-derived (added when WebAudio metering is active) ────────────
  /** Voiced-time / mic-open-time. ~0.4 = lots of dead air; ~0.7 = engaged. */
  voiceActivityRatio: z.number().min(0).max(1).optional(),
  /** Number of mid-utterance hesitations detected (pauses ≥ 800 ms inside a turn). */
  intraTurnPauseCount: z.number().int().nonnegative().optional(),
  /** Mean fundamental frequency in Hz across voiced frames. */
  pitchHz: z.number().nonnegative().optional(),
  /** Pitch variance - 0 = monotone, 30+ = expressive. */
  pitchStdDev: z.number().nonnegative().optional(),
  /** Volume variance - 0 = flat. */
  rmsStdDev: z.number().nonnegative().optional(),

  // ── Text-derived extras ───────────────────────────────────────────────
  /** Hedge-word counts ("i think", "maybe", "kind of", ...). Different from fillers.
   *  Keys are capped to bound payload size (same reasoning as `fillers`). */
  hedges: z.record(z.string().max(50), z.number().int().nonnegative()).optional(),
  /** Doubled-word incidents like "I I", "the the". */
  repeatedWords: z.number().int().nonnegative().optional(),
  /** "I mean", "sorry", "let me start over" markers. */
  selfCorrections: z.number().int().nonnegative().optional(),
  /** Type-token ratio across all user turns. Higher = richer vocab. */
  vocabUniqueRatio: z.number().min(0).max(1).optional(),
  /** Total words across all user turns. */
  totalWords: z.number().int().nonnegative().optional(),
});

export type Telemetry = z.infer<typeof TelemetrySchema>;

// ─── Analyze API request ────────────────────────────────────────────────────
export const AnalyzeRequestSchema = z.object({
  mode: ModeSchema,
  difficulty: DifficultySchema,
  transcript: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
        startedAt: z.number(),
        endedAt: z.number(),
      }),
    )
    .min(1),
  telemetry: TelemetrySchema,
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

// ─── Analysis report (Claude's response shape) ──────────────────────────────
export const ScoresSchema = z.object({
  fluency: z.number().int().min(0).max(100),
  confidence: z.number().int().min(0).max(100),
  clarity: z.number().int().min(0).max(100),
  grammar: z.number().int().min(0).max(100),
  naturalness: z.number().int().min(0).max(100),
});

export const TranscriptAnnotationSchema = z.object({
  turnIndex: z.number().int().nonnegative(),
  span: z.string(),
  issue: z.enum([
    "grammar",
    "word-choice",
    "filler",
    "awkward-phrasing",
    "pronunciation-likely",
    "tense",
    "preposition",
    "article",
  ]),
  better: z.string(),
  why: z.string().max(240),
});

export const VocabUpgradeSchema = z.object({
  said: z.string(),
  upgrade: z.string(),
  whenToUse: z.string().max(200),
  register: z.enum(["casual", "neutral", "formal"]),
});

export const PacingSegmentSchema = z.object({
  fromSec: z.number().nonnegative(),
  toSec: z.number().nonnegative(),
  verdict: z.enum(["too-fast", "too-slow", "good"]),
  note: z.string().max(160),
});

export const AnalysisReportSchema = z.object({
  schemaVersion: z.literal(1),
  scores: ScoresSchema,
  overall: z.string().max(500),
  strengths: z.array(z.string().max(180)).length(3),
  improvements: z.array(z.string().max(180)).length(3),
  vocabUpgrades: z.array(VocabUpgradeSchema).min(5).max(8),
  fillerBreakdown: z.object({
    total: z.number().int().nonnegative(),
    perWord: z.record(z.string(), z.number().int().nonnegative()),
    examples: z.array(z.object({ turnIndex: z.number().int(), context: z.string().max(200) })).max(4),
  }),
  pacing: z.object({
    averageWpm: z.number().nonnegative(),
    targetWpm: z.tuple([z.number(), z.number()]),
    segments: z.array(PacingSegmentSchema).max(6),
  }),
  annotatedTurns: z.array(TranscriptAnnotationSchema).max(15),
});

export type AnalysisReport = z.infer<typeof AnalysisReportSchema>;
export type Scores = z.infer<typeof ScoresSchema>;
export type TranscriptAnnotation = z.infer<typeof TranscriptAnnotationSchema>;
export type VocabUpgrade = z.infer<typeof VocabUpgradeSchema>;
export type PacingSegment = z.infer<typeof PacingSegmentSchema>;
