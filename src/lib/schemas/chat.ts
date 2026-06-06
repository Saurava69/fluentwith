import { z } from "zod";

/**
 * /api/chat request shape.
 *
 * Server-side history (Phase 2): the client sends only the new user message
 * + sessionId; the server pulls the sliding-window history from Postgres.
 *
 * `message` may be empty string for the very first turn — the server then
 * synthesizes "Let's begin." so the AI has something to respond to.
 */
export const ChatRequestSchema = z.object({
  sessionId: z.string().uuid(),
  /** The new user turn. Empty allowed for the opening "say hello" call. */
  message: z.string().max(10_000).optional().default(""),
  /** Epoch ms — when the user started speaking this turn. */
  startedAtMs: z.number().int().positive().optional(),
  /** Epoch ms — when they finished. */
  endedAtMs: z.number().int().positive().optional(),
});

export type ChatRequest = z.infer<typeof ChatRequestSchema>;
