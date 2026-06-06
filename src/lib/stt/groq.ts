// Groq Whisper transcription client.
//
// Server-side wrapper around Groq's OpenAI-compat audio/transcriptions
// endpoint. We pin to whisper-large-v3-turbo (fast, ~$0.04/hr on the paid
// tier, same Whisper quality on English as v3 within ~2 WER points).
//
// Why not SAP AI Core: SAP's foundation-models scenario doesn't host any
// audio/STT models in this tenant (verified via scripts/list-deployments.mjs).
// Groq is the cheapest hosted Whisper available with a usable free tier.

import { rawEnv } from "@/lib/aicore/provider";

const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3-turbo";
/** Pre-flight cap. Groq's hard limit is 25 MB; we leave ~1 MB headroom for
 *  multipart boundaries and form fields. A typical reading session at WebM
 *  Opus 32 kbps is ~250 KB/min, so 24 MB ≈ 96 minutes - far beyond any
 *  realistic single recording. */
const MAX_BYTES = 24 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export interface TranscribeResult {
  /** Trimmed transcript text. Empty string is valid (silent input). */
  transcript: string;
  /** Audio duration in seconds, from Groq verbose_json. May be undefined
   *  if the response shape ever changes; callers must tolerate. */
  durationSec?: number;
  /** End-to-end latency of the Groq round-trip - useful for the route's
   *  log line and future quota tracking. */
  modelLatencyMs: number;
}

/** Typed error from the Groq round-trip. `status` carries the upstream HTTP
 *  status when one is available, 0 for client-side failures (timeout, no
 *  network, missing key). `upstream` is the parsed JSON body when Groq
 *  returned one - useful for surfacing `error.message` to the client. */
export class GroqTranscribeError extends Error {
  status: number;
  upstream?: unknown;
  constructor(message: string, status: number, upstream?: unknown) {
    super(message);
    this.name = "GroqTranscribeError";
    this.status = status;
    this.upstream = upstream;
  }
}

interface GroqVerboseResponse {
  text: string;
  duration?: number;
}

export async function transcribeAudioBlob(
  audio: Blob | File,
  opts: { language?: string; prompt?: string } = {},
): Promise<TranscribeResult> {
  const apiKey = rawEnv("GROQ_API_KEY");
  if (!apiKey) {
    throw new GroqTranscribeError(
      "GROQ_API_KEY not configured. Add it to .env.local - see https://console.groq.com.",
      0,
    );
  }

  if (audio.size === 0) {
    throw new GroqTranscribeError("Audio blob is empty.", 400);
  }
  if (audio.size > MAX_BYTES) {
    throw new GroqTranscribeError(
      `Audio too large: ${audio.size} bytes (max ${MAX_BYTES}).`,
      413,
    );
  }

  // Filename matters - Groq sniffs the extension on the multipart filename.
  // We DERIVE the filename from the validated MIME type rather than trust
  // anything off the incoming Blob/File. This way a future caller (curl,
  // mobile client) can't sneak a "../etc/passwd" filename through.
  // Currently only the recorder produces these blobs and our useTranscribe
  // hook controls their MIME, but defense-in-depth is cheap here.
  const mime = (audio.type || "").toLowerCase();
  const filename = mime.startsWith("audio/webm")
    ? "audio.webm"
    : mime === "audio/mp4"
      ? "audio.m4a"
      : mime === "audio/mpeg"
        ? "audio.mp3"
        : mime === "audio/ogg"
          ? "audio.ogg"
          : mime === "audio/wav" || mime === "audio/x-wav"
            ? "audio.wav"
            : "audio.webm";

  const form = new FormData();
  form.set("file", audio, filename);
  form.set("model", MODEL);
  form.set("response_format", "verbose_json");
  form.set("temperature", "0");
  if (opts.language) form.set("language", opts.language);
  if (opts.prompt) form.set("prompt", opts.prompt.slice(0, 600)); // Groq's 224-token prompt cap ≈ 600 chars

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const startedAt = Date.now();
  let resp: Response;
  try {
    resp = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timeout);
    const aborted = ctrl.signal.aborted;
    throw new GroqTranscribeError(aborted ? "timeout" : `network: ${(e as Error).message}`, 0);
  } finally {
    clearTimeout(timeout);
  }

  const modelLatencyMs = Date.now() - startedAt;

  if (!resp.ok) {
    let body: unknown = undefined;
    try { body = await resp.json(); } catch { /* non-JSON error */ }
    throw new GroqTranscribeError(
      `Groq returned ${resp.status}`,
      resp.status,
      body,
    );
  }

  const data = (await resp.json()) as GroqVerboseResponse;
  const transcript = (data.text ?? "").trim();
  return { transcript, durationSec: data.duration, modelLatencyMs };
}
