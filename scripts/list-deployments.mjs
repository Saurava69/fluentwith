// One-off probe: list every RUNNING deployment in the tenant + flag any
// that look like Whisper / speech-to-text. Reuses the .env.local values.
//
// Usage: node scripts/list-deployments.mjs

import * as fs from "node:fs";
import * as path from "node:path";

function loadEnv() {
  const out = {};
  for (const name of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), name);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2];
      if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        val = val.slice(1, -1);
      }
      if (out[m[1]] === undefined) out[m[1]] = val;
    }
  }
  return out;
}

const env = loadEnv();
const required = ["SAP_CLIENT_ID", "SAP_CLIENT_SECRET", "SAP_TOKEN_URL", "SAP_BASE_URL"];
const missing = required.filter((k) => !env[k]);
if (missing.length) {
  console.error("Missing env:", missing.join(", "));
  process.exit(1);
}

const tokenUrl = env.SAP_TOKEN_URL.endsWith("/oauth/token")
  ? env.SAP_TOKEN_URL
  : `${env.SAP_TOKEN_URL.replace(/\/$/, "")}/oauth/token`;

const tokResp = await fetch(tokenUrl, {
  method: "POST",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    Authorization:
      "Basic " + Buffer.from(`${env.SAP_CLIENT_ID}:${env.SAP_CLIENT_SECRET}`).toString("base64"),
  },
  body: "grant_type=client_credentials",
});
if (!tokResp.ok) {
  console.error("Token fetch failed:", tokResp.status, await tokResp.text());
  process.exit(1);
}
const { access_token } = await tokResp.json();

const baseUrl = env.SAP_BASE_URL.replace(/\/$/, "");
const resourceGroup = env.SAP_RESOURCE_GROUP || "default";

// Pull ALL deployments (any status), not just RUNNING — we want to see
// what's defined too, in case Whisper is configured but not started.
const depResp = await fetch(`${baseUrl}/v2/lm/deployments?$top=200`, {
  headers: {
    Authorization: `Bearer ${access_token}`,
    "AI-Resource-Group": resourceGroup,
  },
});
if (!depResp.ok) {
  console.error("Deployments fetch failed:", depResp.status, await depResp.text());
  process.exit(1);
}
const { resources = [] } = await depResp.json();

const rows = resources.map((d) => {
  const details = d.details || {};
  const backend = details?.resources?.backend_details || {};
  const model = backend.model || {};
  return {
    id: d.id,
    status: d.status,
    model: model.name || "(unknown)",
    version: model.version || "",
    scenario: d.scenarioId || "",
  };
});

console.log(`Total deployments: ${rows.length}`);
console.log(`Resource group: ${resourceGroup}`);
console.log();

// Highlight anything STT / Whisper-shaped.
const speechKeywords = ["whisper", "speech", "stt", "transcrib", "audio"];
const speechMatches = rows.filter((r) =>
  speechKeywords.some((k) => r.model.toLowerCase().includes(k) || r.scenario.toLowerCase().includes(k)),
);

if (speechMatches.length) {
  console.log("=== Speech / Whisper candidates ===");
  for (const r of speechMatches) {
    console.log(`  [${r.status}] ${r.model}  (id=${r.id}, scenario=${r.scenario})`);
  }
} else {
  console.log("=== No Whisper/speech models found ===");
}
console.log();

console.log("=== All models (status sorted) ===");
rows
  .sort((a, b) => (a.status === "RUNNING" ? -1 : 1) - (b.status === "RUNNING" ? -1 : 1) || a.model.localeCompare(b.model))
  .forEach((r) => {
    console.log(`  [${r.status.padEnd(10)}] ${r.model}`);
  });

// Also list scenarios — in case Whisper is exposed under a non-foundation-models scenario.
const scenResp = await fetch(`${baseUrl}/v2/lm/scenarios?$top=100`, {
  headers: {
    Authorization: `Bearer ${access_token}`,
    "AI-Resource-Group": resourceGroup,
  },
});
if (scenResp.ok) {
  const { resources: scens = [] } = await scenResp.json();
  console.log();
  console.log("=== Scenarios available ===");
  for (const s of scens) {
    console.log(`  ${s.id}  —  ${s.name || ""}`);
  }
}

// Dump the raw shape of any deployments where we couldn't read the model name —
// they might be Whisper hidden behind a different `details` schema.
const unknownDeps = resources.filter((d) => {
  const m = d?.details?.resources?.backend_details?.model;
  return !m || !m.name;
});
if (unknownDeps.length) {
  console.log();
  console.log("=== Raw payload for unknown-model deployments ===");
  for (const d of unknownDeps) {
    console.log(JSON.stringify({
      id: d.id,
      status: d.status,
      scenarioId: d.scenarioId,
      configurationId: d.configurationId,
      configurationName: d.configurationName,
      details: d.details,
    }, null, 2));
    console.log("---");
  }
}
