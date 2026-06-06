// Shared client-side type for transcript turns. The DB-backed shape lives in
// src/lib/db/schema/sessions.ts; this is the trimmed view used by UI
// components (TranscriptPane, AnnotatedTranscript, etc.) which only need the
// role/content/timestamps tuple.

export interface SessionTurn {
  role: "user" | "assistant";
  content: string;
  startedAt: number;
  endedAt: number;
}
