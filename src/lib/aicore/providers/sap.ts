// SAP AI Core provider.
//
// Historically this logic lived in src/lib/aicore/provider.ts as the
// only backend. Dec 2026 refactor moved it here, behind the shared
// AIProvider interface, so a sibling Google provider can slot in
// without any caller code changing. See providers/types.ts for the
// contract this file implements.
//
// What's SAP-specific:
//   - OAuth client-credentials flow (SAP_CLIENT_ID/SECRET → token URL).
//   - Deployment-ID routing (every model must be "deployed" on an
//     SAP AI Core tenant; we walk /v2/lm/deployments to find the URL).
//   - Two request shapes: Anthropic native (invoke-with-response-stream)
//     and OpenAI-compat (chat/completions?api-version=...).

import type { AIMessage, AIProvider, AICallOptions, OnEvent } from "./types";
import { rawEnv } from "../envLoader";

const REQUIRED = ["SAP_CLIENT_ID", "SAP_CLIENT_SECRET", "SAP_TOKEN_URL", "SAP_BASE_URL"] as const;

function assertEnv(): void {
  const missing = REQUIRED.filter((k) => !rawEnv(k));
  if (missing.length > 0) {
    throw new Error(
      `SAP AI Core is not configured. Missing env vars: ${missing.join(", ")}. ` +
      `Copy .env.local.example to .env.local and fill values from your service-key JSON, ` +
      `or set AI_PROVIDER=google to use Google AI Studio instead.`,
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

interface Deployment {
  id: string;
  model: string;
  deploymentUrl: string;
}

interface DeploymentSnapshot {
  byModel: Map<string, string>;
  available: string[];
  fetchedAt: number;
}

let deploymentSnapshot: DeploymentSnapshot | null = null;
const SNAPSHOT_TTL_MS = 5 * 60_000;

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

async function findDeployUrlFor(token: string, modelName: string): Promise<string | null> {
  const snap = await loadDeployments(token);
  const direct = snap.byModel.get(modelName);
  if (direct) return direct;
  const lower = modelName.toLowerCase();
  for (const [key, url] of snap.byModel.entries()) {
    const k = key.toLowerCase();
    if (k.includes(lower) || lower.includes(k)) return url;
  }
  return null;
}

async function resolveDeployUrl(token: string, modelOverride?: string): Promise<{ url: string; model: string }> {
  const requested = modelOverride || rawEnv("SAP_MODEL") || "anthropic--claude-4.6-sonnet";
  const direct = await findDeployUrlFor(token, requested);
  if (direct) return { url: direct, model: requested };

  const fallback = rawEnv("SAP_MODEL") || "anthropic--claude-4.6-sonnet";
  if (fallback !== requested) {
    const fbUrl = await findDeployUrlFor(token, fallback);
    if (fbUrl) {
      console.warn(`[aiCore/sap] requested model "${requested}" not deployed; falling back to "${fallback}"`);
      return { url: fbUrl, model: fallback };
    }
  }

  const snap = await loadDeployments(token);
  throw new Error(
    `No running SAP deployment for model "${requested}". Available: ${snap.available.slice(0, 8).join(", ")}`,
  );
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

// ─── AIProvider implementation ──────────────────────────────────────────────

export const sapProvider: AIProvider = {
  name: "sap",

  async streamAI(messages, systemPrompt, onEvent, opts: AICallOptions = {}) {
    const token = await resolveToken();
    const { url: deployUrl, model } = await resolveDeployUrl(token, opts.model);
    const isAnthropic = model.startsWith("anthropic--");
    const maxTokens = opts.maxTokens ?? 1024;
    if (isAnthropic) {
      await streamAnthropic(deployUrl, token, messages, systemPrompt, onEvent, maxTokens);
    } else {
      await streamOpenAI(deployUrl, token, model, messages, systemPrompt, onEvent, maxTokens);
    }
  },

  async callAI(messages, systemPrompt, opts: AICallOptions = {}) {
    return new Promise((resolve, reject) => {
      let fullText = "";
      this.streamAI(
        messages,
        systemPrompt,
        (event) => {
          if (event.type === "token") {
            fullText += event.data.text;
          } else if (event.type === "complete") {
            resolve(fullText || event.data.content);
          } else if (event.type === "error") {
            reject(new Error(event.data.message));
          }
        },
        opts,
      ).catch(reject);
    });
  },

  async pickCheapModel() {
    // SAP: find a Haiku-tier Anthropic deployment if it's running,
    // otherwise null (caller falls back to SAP_MODEL).
    // modelSelect.ts handles the specifics; this provider just plays
    // along with the existing behaviour. For legacy reasons that
    // helper lives in a separate file; we don't duplicate its logic.
    // Future providers that want to override the logic can inline
    // their own here. For SAP the right implementation is "none":
    // the real selector is pickFirstAvailableModel below, called by
    // modelSelect.ts with a static candidate list.
    return null;
  },

  async pickFirstAvailableModel(candidates: string[]) {
    const token = await resolveToken();
    for (const c of candidates) {
      const url = await findDeployUrlFor(token, c);
      if (url) return c;
    }
    return null;
  },
};
