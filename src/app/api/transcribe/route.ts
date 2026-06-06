// POST /api/transcribe
//
// Multipart form-data: audio (File, required), sessionId (string, optional).
// Returns: { transcript: string, durationSec?: number }
//
// Forwards the recorded audio blob to Groq's whisper-large-v3-turbo. Auth +
// rate-limit are enforced here so the Groq quota can't be drained by a
// runaway client. We don't verify ownership of `sessionId` — it's a
// free-form correlation token used for log lines.

import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { getRequestIp, rateLimit } from "@/lib/rateLimit";
import { GroqTranscribeError, transcribeAudioBlob } from "@/lib/stt/groq";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Hard cap on incoming multipart size — matches the Groq pre-flight in
 *  groq.ts so we reject early before reading the whole body into memory. */
const MAX_BYTES = 24 * 1024 * 1024;

export async function POST(req: NextRequest): Promise<Response> {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const rl = await rateLimit("transcribe", { userId, ip: getRequestIp(req) });
  if (!rl.allowed) {
    return Response.json(
      { error: "rate-limited", retryAfterMs: rl.retryAfterMs },
      { status: 429, headers: { "Retry-After": String(Math.ceil((rl.retryAfterMs ?? 60_000) / 1000)) } },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const audio = form.get("audio");
  // FormDataEntryValue is `string | File`. We coerce: anything that isn't a
  // File-shaped object (has a .size field) is rejected. The TS2358 edge case
  // here is that `Blob` may or may not be in the resolved DOM lib depending
  // on env; we narrow on `string` first then duck-type.
  if (audio === null || typeof audio === "string" || typeof audio === "undefined") {
    return Response.json({ error: "Missing 'audio' file field" }, { status: 400 });
  }
  const audioFile = audio as File;
  if (typeof audioFile.size !== "number") {
    return Response.json({ error: "Invalid 'audio' field" }, { status: 400 });
  }
  if (audioFile.size === 0) {
    return Response.json({ error: "Audio blob is empty" }, { status: 400 });
  }
  if (audioFile.size > MAX_BYTES) {
    return Response.json({ error: "Audio too large", maxBytes: MAX_BYTES }, { status: 413 });
  }

  const sessionId = (form.get("sessionId") as string | null) ?? "";

  try {
    const result = await transcribeAudioBlob(audioFile, { language: "en" });
    console.info(
      `[transcribe] user=${userId} session=${sessionId || "-"} bytes=${audioFile.size} ` +
        `latencyMs=${result.modelLatencyMs} durSec=${result.durationSec ?? "-"} textLen=${result.transcript.length}`,
    );
    return Response.json({ transcript: result.transcript, durationSec: result.durationSec });
  } catch (e) {
    if (e instanceof GroqTranscribeError) {
      console.warn(
        `[transcribe] user=${userId} session=${sessionId || "-"} status=${e.status} ` +
          `msg=${e.message} upstream=${JSON.stringify(e.upstream)}`,
      );
      // Map upstream statuses to client-meaningful codes.
      if (e.status === 401) {
        return Response.json(
          { error: "transcription provider auth failed", detail: "GROQ_API_KEY may be invalid" },
          { status: 502 },
        );
      }
      if (e.status === 413) {
        return Response.json({ error: "audio too large" }, { status: 413 });
      }
      if (e.status === 429) {
        return Response.json(
          { error: "transcription provider over quota", detail: e.upstream },
          { status: 503 },
        );
      }
      return Response.json(
        { error: "transcription failed", detail: e.upstream ?? e.message },
        { status: 502 },
      );
    }
    console.error("[transcribe] unexpected error:", e);
    return Response.json({ error: "transcription failed" }, { status: 500 });
  }
}
