// /account/extension - manage personal access tokens for the browser
// extension.
//
// Server-component shell: gates on auth, fetches the user's active tokens,
// hands them to a client island for the interactive Generate / Revoke
// flow. The newly-generated token appears in the client component's
// state ONCE - reloading the page won't re-show it (we don't persist the
// raw value).

import { requireAuth } from "@/lib/requireAuth";
import { listExtensionTokens } from "@/lib/db/queries/extensionTokens";
import { ExtensionTokensClient } from "./ExtensionTokensClient";

export const dynamic = "force-dynamic";

export default async function ExtensionTokensPage() {
  const { userId } = await requireAuth("/account/extension");
  const tokens = await listExtensionTokens(userId);
  // Strip Date objects to ISO strings so they survive the server→client
  // boundary as plain JSON.
  const initialTokens = tokens.map((t) => ({
    id: t.id,
    label: t.label,
    createdAt: t.createdAt.toISOString(),
    lastUsedAt: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
  }));
  return <ExtensionTokensClient initialTokens={initialTokens} />;
}
