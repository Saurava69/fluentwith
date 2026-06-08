// JSON extraction helpers used to recover structured output from LLM
// replies that may contain prose, fenced code blocks, or stray
// trailing content.
//
// Originally lived in src/lib/analyze/runAnalyze.ts. Lifted here so
// the coach action protocol (src/lib/coach/actions.ts) can use the
// same battle-tested logic.
//
// Strategy (in order):
//   1. Try parsing the whole reply as JSON.
//   2. Try parsing the contents of a single ```...``` fenced block.
//   3. Try a brace-balancer that finds the first {…} object in the
//      string — handles "Here's your data: { … }" prose tails.

export interface ParseAttempt {
  object: unknown | null;
  reason: "ok" | "no-object" | "truncated" | "parse-error";
  /** First 800 chars of the raw reply, useful for logging. */
  preview: string;
}

/** Find the first balanced JSON object in a string. Returns the
 *  substring, or null if no balanced object exists. Quote-aware so
 *  braces inside string literals don't confuse the depth counter. */
export function extractFirstJsonObject(s: string): string | null {
  const start = s.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === "\\") {
      escape = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

function safeParse(s: string): unknown | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Try multiple strategies to find a JSON object in a model reply.
 *  Returns the parsed object on success, or a typed reason on failure
 *  so callers can decide between hard-error and prompt-repair. */
export function tryExtractJson(raw: string): ParseAttempt {
  const preview = raw.slice(0, 800);
  if (!raw.trim()) return { object: null, reason: "no-object", preview };

  const direct = safeParse(raw.trim());
  if (direct !== null) return { object: direct, reason: "ok", preview };

  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/m.exec(raw.trim());
  if (fence) {
    const fenced = safeParse(fence[1]!.trim());
    if (fenced !== null) return { object: fenced, reason: "ok", preview };
  }

  const obj = extractFirstJsonObject(raw);
  if (!obj) {
    if (raw.includes("{")) return { object: null, reason: "truncated", preview };
    return { object: null, reason: "no-object", preview };
  }
  const parsed = safeParse(obj);
  if (parsed !== null) return { object: parsed, reason: "ok", preview };

  return { object: null, reason: "parse-error", preview };
}

/** Coach-specific variant: looks for a fence with a CUSTOM tag (e.g.
 *  ```action) before falling back to the generic strategies. The
 *  coach uses ```action\n{...}\n``` to mark its tool-call envelopes
 *  so a stray JSON-looking block in the middle of a chat reply
 *  doesn't get misinterpreted. */
export function tryExtractTaggedJson(raw: string, tag: string): ParseAttempt {
  const preview = raw.slice(0, 800);
  // Match ```{tag}\n{...}\n``` (tag matched literally, case-insensitive).
  const re = new RegExp("```" + tag + "\\s*([\\s\\S]*?)\\s*```", "i");
  const m = re.exec(raw);
  if (m && m[1]) {
    const fenced = safeParse(m[1].trim());
    if (fenced !== null) return { object: fenced, reason: "ok", preview };
    return { object: null, reason: "parse-error", preview };
  }
  return { object: null, reason: "no-object", preview };
}
