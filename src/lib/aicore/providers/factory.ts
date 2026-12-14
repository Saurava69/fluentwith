// Picks which provider instance serves this Node process based on the
// `AI_PROVIDER` env var. Defaults to Google — the generous AI Studio
// free tier makes it the right default for self-hosters; operators
// running against SAP AI Core flip AI_PROVIDER=sap, operators who want
// Groq's LPU-accelerated inference flip AI_PROVIDER=groq.
//
// Resolution is lazy: we don't instantiate any provider until the
// first callAI/streamAI. That means a dev who hasn't configured ANY
// AI env vars still gets a usable app shell — the error only fires
// when someone actually calls an AI route.
//
// Why not import all providers at module scope and pick: each
// provider's module import is side-effect-free (singletons are built
// lazily inside the exported objects), so this is primarily future-
// proofing for additional providers that might have heavier init.

import type { AIProvider } from "./types";
import { sapProvider } from "./sap";
import { googleProvider } from "./google";
import { groqProvider } from "./groq";
import { rawEnv } from "../envLoader";

type ProviderName = "sap" | "google" | "groq";

function resolveName(): ProviderName {
  const raw = (rawEnv("AI_PROVIDER") || "").toLowerCase().trim();
  if (raw === "sap") return "sap";
  if (raw === "google") return "google";
  if (raw === "groq") return "groq";
  // Default: google. The migration note says this explicitly — we're
  // treating Google as the baseline, SAP as the enterprise opt-in,
  // and Groq as the "I want LPU speed" opt-in. Operators who kept
  // their SAP env vars will see this default and notice; they set
  // AI_PROVIDER=sap to pin.
  if (raw) {
    console.warn(`[aiCore] unknown AI_PROVIDER="${raw}"; defaulting to "google"`);
  }
  return "google";
}

// Memoize the resolved provider per process. The decision doesn't
// change at runtime, and resolving every call would pointlessly
// re-parse the env file.
let active: AIProvider | null = null;

export function getProvider(): AIProvider {
  if (active) return active;
  const name = resolveName();
  switch (name) {
    case "sap":
      active = sapProvider;
      break;
    case "google":
      active = googleProvider;
      break;
    case "groq":
      active = groqProvider;
      break;
  }
  return active!;
}

/** For tests + hot-reload: reset the memoized provider so the next
 *  call re-reads AI_PROVIDER. Not used in production code. */
export function _resetProviderForTests(): void {
  active = null;
}
