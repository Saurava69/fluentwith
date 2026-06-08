// SAP AI Core streaming provider.
// Adapted from the user's sister project (system-design-simulator).
// Discovers a RUNNING deployment by model name, caches OAuth tokens, and
// streams Anthropic Messages API chunks (or OpenAI-compat) over SSE.

export interface AIMessage {
  role: "user" | "assistant";
  content: string;
}

export type AIEvent =
  | { type: "token"; data: { text: string } }
  | { type: "complete"; data: { content: string } }
  | { type: "error"; data: { message: string } };

type OnEvent = (event: AIEvent) => void;

const REQUIRED = ["SAP_CLIENT_ID", "SAP_CLIENT_SECRET", "SAP_TOKEN_URL", "SAP_BASE_URL"] as const;

// ─── Raw env loader ─────────────────────────────────────────────────────────
// Next.js bundles dotenv-expand, which mangles values containing '$' even
// when wrapped in single quotes (XSUAA secrets often contain literal '$').
// To get reliable raw values we re-parse .env.local / .env ourselves and
// PREFER those over process.env when both exist.
import * as fs from "node:fs";
import * as path from "node:path";

let rawCache: Record<string, string> | null = null;

function loadRawEnvFile(): Record<string, string> {
  if (rawCache) return rawCache;
  const out: Record<string, string> = {};
  // Try .env.local first (Next's primary file in dev), then .env.
  for (const name of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), name);
    if (!fs.existsSync(p)) continue;
    const text = fs.readFileSync(p, "utf8");
    for (const line of text.split(/\r?\n/)) {
      // Skip comments and blanks. Match KEY=VALUE allowing optional quotes.
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2];
      if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        val = val.slice(1, -1);
      }
      // First file wins (matches Next's "later file does not override earlier" model
      // for our prioritization: .env.local > .env).
      if (out[m[1]] === undefined) out[m[1]] = val;
    }
  }
  rawCache = out;
  return out;
}

function rawEnv(key: string): string | undefined {
  // Prefer the raw file value to avoid dotenv-expand corruption; fall back to
  // process.env for environments that inject vars directly (CI, prod).
  const fileVal = loadRawEnvFile()[key];
  if (fileVal !== undefined) return fileVal;
  return process.env[key];
}

/** Same as the internal `rawEnv()` - exported so other modules (e.g. the
 *  Groq STT client) can read env vars without dotenv-expand mangling.
 *  XSUAA secrets and some API keys contain literal `$` which Next's bundled
 *  dotenv-expand silently corrupts. */
export { rawEnv as rawEnv };

function assertEnv(): void {
  const missing = REQUIRED.filter((k) => !rawEnv(k));
  if (missing.length > 0) {
    throw new Error(
      `SAP AI Core is not configured. Missing env vars: ${missing.join(", ")}. ` +
      `Copy .env.local.example to .env.local and fill values from your service-key JSON.`,
    );
  }
}

// ─── Token cache ────────────────────────────────────────────────────────────
let tokenCache: { accessToken: string; expiresAt: number } | null = null;

async function resolveToken(): Promise<string> {
  assertEnv();
  const clientId = rawEnv("SAP_CLIENT_ID")!;
  const clientSecret = rawEnv("SAP_CLIENT_SECRET")!;
  let tokenUrl = rawEnv("SAP_TOKEN_URL")!;

  if (!tokenUrl.endsWith("/oauth/token")) {
    tokenUrl = `${tokenUrl.replace(/\/$/, "")}/oauth/token`;
  }

  if (tokenCache && Date.now() < tokenCache.expiresAt) {
    return tokenCache.accessToken;
  }

  const resp = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: "grant_type=client_credentials",
  });

  if (!resp.ok) {
    throw new Error(`SAP OAuth token fetch failed: ${resp.status} ${await resp.text()}`);
  }

  const data = (await resp.json()) as { access_token: string; expires_in?: number };
  const expiresIn = data.expires_in || 3600;

  tokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (expiresIn - 60) * 1000,
  };

  return tokenCache.accessToken;
}

// ─── Deployment resolution ──────────────────────────────────────────────────
// Cache: model name → deployment URL, plus a snapshot of which models are
// running in this tenant (so we can quickly decide whether to use Haiku for
// cheap modes, or fall back to Sonnet).

interface Deployment {
  id: string;
  model: string;
  deploymentUrl: string;
}

interface DeploymentSnapshot {
  byModel: Map<string, string>; // exact model name → URL
  available: string[]; // all running model names, lowercase, deduped
  fetchedAt: number;
}

let deploymentSnapshot: DeploymentSnapshot | null = null;
const SNAPSHOT_TTL_MS = 5 * 60_000; // 5 min

async function loadDeployments(token: string): Promise<DeploymentSnapshot> {
  if (deploymentSnapshot && Date.now() - deploymentSnapshot.fetchedAt < SNAPSHOT_TTL_MS) {
    return deploymentSnapshot;
  }

  const baseUrl = (rawEnv("SAP_BASE_URL") || "").replace(/\/$/, "");
  const resourceGroup = rawEnv("SAP_RESOURCE_GROUP") || "default";

  const resp = await fetch(`${baseUrl}/v2/lm/deployments?$top=50&status=RUNNING`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "AI-Resource-Group": resourceGroup,
    },
  });
  if (!resp.ok) throw new Error(`Failed to fetch SAP deployments: ${resp.status}`);

  const data = (await resp.json()) as { resources?: Array<Record<string, unknown>> };
  const all: Deployment[] = (data.resources || [])
    .filter((d) => d.status === "RUNNING")
    .map((d) => {
      const details = d.details as Record<string, unknown> | undefined;
      const backendDetails = (details?.resources as Record<string, unknown> | undefined)?.backend_details as
        | Record<string, unknown>
        | undefined;
      const modelInfo = backendDetails?.model as Record<string, unknown> | undefined;
      const id = d.id as string;
      const url = (d.deploymentUrl as string) || `${baseUrl}/v2/inference/deployments/${id}`;
      return {
        id,
        model: (modelInfo?.name as string) || "",
        deploymentUrl: url,
      };
    });

  const byModel = new Map<string, string>();
  for (const dep of all) if (dep.model) byModel.set(dep.model, dep.deploymentUrl);

  deploymentSnapshot = {
    byModel,
    available: [...new Set(all.map((d) => d.model.toLowerCase()).filter(Boolean))],
    fetchedAt: Date.now(),
  };
  return deploymentSnapshot;
}

/**
 * Resolve a model name → deployment URL. If the exact name isn't deployed,
 * try a substring match (so `claude-haiku-4-5` matches `anthropic--claude-haiku-4-5`).
 * Returns null if no deployment matches - callers can fall back.
 */
async function findDeployUrlFor(token: string, modelName: string): Promise<string | null> {
  const snap = await loadDeployments(token);
  const direct = snap.byModel.get(modelName);
  if (direct) return direct;
  // Substring match (either direction).
  const lower = modelName.toLowerCase();
  for (const [key, url] of snap.byModel.entries()) {
    const k = key.toLowerCase();
    if (k.includes(lower) || lower.includes(k)) return url;
  }
  return null;
}

/**
 * Resolve a default deployment based on SAP_MODEL - kept for backward
 * compatibility and used as the implicit fallback.
 */
async function resolveDeployUrl(token: string, modelOverride?: string): Promise<{ url: string; model: string }> {
  const requested = modelOverride || rawEnv("SAP_MODEL") || "anthropic--claude-4.6-sonnet";

  const direct = await findDeployUrlFor(token, requested);
  if (direct) return { url: direct, model: requested };

  // Fallback to SAP_MODEL if the override isn't deployed.
  const fallback = rawEnv("SAP_MODEL") || "anthropic--claude-4.6-sonnet";
  if (fallback !== requested) {
    const fbUrl = await findDeployUrlFor(token, fallback);
    if (fbUrl) {
      console.warn(`[aiCore] requested model "${requested}" not deployed; falling back to "${fallback}"`);
      return { url: fbUrl, model: fallback };
    }
  }

  const snap = await loadDeployments(token);
  throw new Error(
    `No running SAP deployment for model "${requested}". Available: ${snap.available.slice(0, 8).join(", ")}`,
  );
}

/**
 * Public probe - does this tenant have a deployment for any of the given
 * candidate model names? Returns the first match. Used by API routes to pick
 * Haiku when available without throwing if it isn't.
 */
export async function pickFirstAvailableModel(candidates: string[]): Promise<string | null> {
  const token = await resolveToken();
  for (const c of candidates) {
    const url = await findDeployUrlFor(token, c);
    if (url) return c;
  }
  return null;
}

// ─── Anthropic streaming ────────────────────────────────────────────────────
async function streamAnthropic(
  deployUrl: string,
  token: string,
  messages: AIMessage[],
  systemPrompt: string,
  onEvent: OnEvent,
  maxTokens: number,
): Promise<void> {
  const body = {
    anthropic_version: "bedrock-2023-05-31",
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  };

  const resourceGroup = rawEnv("SAP_RESOURCE_GROUP") || "default";

  const response = await fetch(`${deployUrl}/invoke-with-response-stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "AI-Resource-Group": resourceGroup,
      "anthropic-beta": "prompt-caching-2024-07-31",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const err = await response.text();
    onEvent({ type: "error", data: { message: `SAP AI Core error: ${response.status} - ${err}` } });
    return;
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullContent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (!data) continue;
      try {
        const parsed = JSON.parse(data);
        if (parsed.type === "content_block_delta" && parsed.delta?.type === "text_delta") {
          fullContent += parsed.delta.text;
          onEvent({ type: "token", data: { text: parsed.delta.text } });
        }
      } catch {
        /* ignore malformed lines */
      }
    }
  }

  onEvent({ type: "complete", data: { content: fullContent } });
}

// ─── OpenAI-compat streaming ────────────────────────────────────────────────
//
// SAP AI Core's OpenAI-shaped deployments (gpt-*, gemini-*, etc.) all
// require an `api-version` query param on /chat/completions - without it
// the gateway returns a bare 404 ("Resource not found"). Empirically
// "2024-02-01" works against the current Azure-OpenAI-style routing in
// the eu-central-1 control plane; SAP's docs treat this as the stable
// pin. Keep it as a single constant so a future bump is one line.
//
// The Anthropic path (`/invoke-with-response-stream`) does NOT take
// this param - it's the SAP-bedrock wrapper, not OpenAI passthrough.
const OPENAI_API_VERSION = "2024-02-01";

async function streamOpenAI(
  deployUrl: string,
  token: string,
  model: string,
  messages: AIMessage[],
  systemPrompt: string,
  onEvent: OnEvent,
  maxTokens: number,
): Promise<void> {
  const resourceGroup = rawEnv("SAP_RESOURCE_GROUP") || "default";

  const body = {
    model,
    stream: true,
    // Cap output. Without this, gpt-4o-mini etc. happily generate
    // multi-paragraph responses, undoing tight cost ceilings on
    // tasks like /api/ext/lookup that request a one-line paraphrase.
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };

  const response = await fetch(`${deployUrl}/chat/completions?api-version=${OPENAI_API_VERSION}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "AI-Resource-Group": resourceGroup,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const err = await response.text();
    onEvent({ type: "error", data: { message: `SAP AI Core error: ${response.status} - ${err}` } });
    return;
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullContent = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6);
      if (data === "[DONE]") break;
      try {
        const parsed = JSON.parse(data);
        const text = parsed.choices?.[0]?.delta?.content;
        if (text) {
          fullContent += text;
          onEvent({ type: "token", data: { text } });
        }
      } catch {
        /* ignore */
      }
    }
  }

  onEvent({ type: "complete", data: { content: fullContent } });
}

// ─── Public entry points ────────────────────────────────────────────────────

export interface StreamOptions {
  /** Default 1024. */
  maxTokens?: number;
  /**
   * Override the model for this call. If the model isn't deployed in this
   * tenant, the provider falls back to SAP_MODEL with a warning.
   */
  model?: string;
}

export async function streamAI(
  messages: AIMessage[],
  systemPrompt: string,
  onEvent: OnEvent,
  opts: StreamOptions = {},
): Promise<void> {
  const token = await resolveToken();
  const { url: deployUrl, model } = await resolveDeployUrl(token, opts.model);
  const isAnthropic = model.startsWith("anthropic--");
  const maxTokens = opts.maxTokens ?? 1024;

  if (isAnthropic) {
    await streamAnthropic(deployUrl, token, messages, systemPrompt, onEvent, maxTokens);
  } else {
    await streamOpenAI(deployUrl, token, model, messages, systemPrompt, onEvent, maxTokens);
  }
}

/**
 * Buffer the stream and resolve with the full text. Handy for non-streaming
 * callers like the analyze pipeline where we want to JSON-parse a complete reply.
 */
export async function callAI(
  messages: AIMessage[],
  systemPrompt: string,
  opts: StreamOptions = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    let fullText = "";
    streamAI(
      messages,
      systemPrompt,
      (event) => {
        if (event.type === "token") {
          fullText += event.data.text;
        } else if (event.type === "complete") {
          // Prefer the streamed text; fall back to event.data.content.
          resolve(fullText || event.data.content);
        } else if (event.type === "error") {
          reject(new Error(event.data.message));
        }
      },
      opts,
    ).catch(reject);
  });
}
