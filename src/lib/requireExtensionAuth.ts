// Auth gate for /api/ext/* routes.
//
// Mirrors requireApiAuth's shape (returning either {ok, userId} or
// {ok: false, response}) so route handlers stay symmetric, but reads
// from the Authorization header instead of the session cookie.
//
// Failure modes, in order:
//   - missing/malformed Authorization header → 401
//   - prefix/shape doesn't look like our token → 401
//   - hash not found, or row revoked → 401
//   - user is soft-deleted → 410 with restoreUrl
//   - otherwise → ok, with a fire-and-forget lastUsedAt write.

import type { NextRequest } from "next/server";
import {
  findActiveExtensionTokenByHash,
  hashExtensionToken,
  isPlausibleExtensionToken,
  touchExtensionTokenLastUsed,
} from "@/lib/db/queries/extensionTokens";

export type ExtensionAuthResult =
  | { ok: true; userId: string; tokenId: string }
  | { ok: false; response: Response };

const UNAUTHORIZED = (): Response =>
  Response.json({ error: "unauthorized" }, { status: 401 });

export async function requireExtensionAuth(req: NextRequest): Promise<ExtensionAuthResult> {
  const header = req.headers.get("authorization") || req.headers.get("Authorization");
  if (!header) return { ok: false, response: UNAUTHORIZED() };

  // "Bearer <token>" - case-insensitive scheme, exactly one space.
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return { ok: false, response: UNAUTHORIZED() };
  const raw = match[1];

  if (!isPlausibleExtensionToken(raw)) {
    return { ok: false, response: UNAUTHORIZED() };
  }

  const hash = hashExtensionToken(raw);
  const lookup = await findActiveExtensionTokenByHash(hash);
  if (!lookup) return { ok: false, response: UNAUTHORIZED() };

  if (lookup.userDeletedAt) {
    return {
      ok: false,
      response: Response.json(
        {
          error: "account pending deletion",
          deletedAt: lookup.userDeletedAt.toISOString(),
          restoreUrl: "/account/restore",
        },
        { status: 410 },
      ),
    };
  }

  // Fire-and-forget; never block the request on this write.
  void touchExtensionTokenLastUsed(lookup.tokenId);

  return { ok: true, userId: lookup.userId, tokenId: lookup.tokenId };
}
