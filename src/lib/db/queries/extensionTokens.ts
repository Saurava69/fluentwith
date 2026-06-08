// Typed query helpers for extension_tokens.
//
// The raw token (`flw_<43 base64url chars>`) is shown to the user exactly
// once - at creation time. We persist sha256(rawToken) hex and look up
// by that hash on every authenticated request. A leaked DB read can't
// replay tokens; only a leak of the raw value at creation time can.
//
// Token rotation is "revoke + create new" - we never re-issue an existing
// row's secret. Revocation is soft (revoked_at) so audit trails survive.

import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { extensionTokens, users, type ExtensionTokenRow } from "@/lib/db/schema";

const TOKEN_PREFIX = "flw_";
const TOKEN_BYTES = 32;

export interface GeneratedToken {
  id: string;
  /** The raw `flw_…` string. ONLY available at creation time. */
  raw: string;
  label: string;
  createdAt: Date;
}

export interface ActiveTokenLookup {
  tokenId: string;
  userId: string;
  /** Mirrors users.deletedAt - the auth helper uses this to decide
   *  401 vs 410. NULL means the user is in good standing. */
  userDeletedAt: Date | null;
}

/** sha256(raw) hex - the canonical at-rest form. */
export function hashExtensionToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** True if `raw` starts with our prefix and has the right post-prefix
 *  shape. Used by requireExtensionAuth as a cheap sanity check before
 *  hashing - rejects obviously-wrong values without a DB roundtrip. */
export function isPlausibleExtensionToken(raw: string): boolean {
  if (!raw.startsWith(TOKEN_PREFIX)) return false;
  const body = raw.slice(TOKEN_PREFIX.length);
  // 32 random bytes -> 43 base64url chars (no padding).
  return /^[A-Za-z0-9_-]{43}$/.test(body);
}

/**
 * Generate a new token for the given user, persist its hash, and return
 * the raw value. The caller MUST surface `raw` to the user immediately;
 * we have no way to recover it later.
 */
export async function generateExtensionToken(
  userId: string,
  label: string,
): Promise<GeneratedToken> {
  const raw = TOKEN_PREFIX + randomBytes(TOKEN_BYTES).toString("base64url");
  const tokenHash = hashExtensionToken(raw);
  const [row] = await db
    .insert(extensionTokens)
    .values({ userId, tokenHash, label })
    .returning();
  if (!row) throw new Error("generateExtensionToken: insert returned no row");
  return { id: row.id, raw, label: row.label, createdAt: row.createdAt };
}

/** Active = not revoked. Newest first. Never returns the hash. */
export async function listExtensionTokens(userId: string): Promise<
  Array<Omit<ExtensionTokenRow, "tokenHash">>
> {
  const rows = await db
    .select({
      id: extensionTokens.id,
      userId: extensionTokens.userId,
      label: extensionTokens.label,
      lastUsedAt: extensionTokens.lastUsedAt,
      createdAt: extensionTokens.createdAt,
      revokedAt: extensionTokens.revokedAt,
    })
    .from(extensionTokens)
    .where(
      and(
        eq(extensionTokens.userId, userId),
        isNull(extensionTokens.revokedAt),
      ),
    )
    .orderBy(desc(extensionTokens.createdAt));
  return rows;
}

/** Soft-revoke. Scoped by userId so a user can't revoke another user's
 *  token by guessing an id. */
export async function revokeExtensionToken(userId: string, id: string): Promise<void> {
  await db
    .update(extensionTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(extensionTokens.id, id),
        eq(extensionTokens.userId, userId),
        isNull(extensionTokens.revokedAt),
      ),
    );
}

/**
 * Hash-keyed lookup. Returns null if:
 *   - no row matches, or
 *   - the row is revoked.
 * The user's deletedAt is returned but NOT gated on here - the auth
 * helper inspects it so it can map to 410 Gone vs 401.
 */
export async function findActiveExtensionTokenByHash(
  hash: string,
): Promise<ActiveTokenLookup | null> {
  const [row] = await db
    .select({
      tokenId: extensionTokens.id,
      userId: extensionTokens.userId,
      revokedAt: extensionTokens.revokedAt,
      userDeletedAt: users.deletedAt,
    })
    .from(extensionTokens)
    .innerJoin(users, eq(users.id, extensionTokens.userId))
    .where(eq(extensionTokens.tokenHash, hash))
    .limit(1);
  if (!row) return null;
  if (row.revokedAt) return null;
  return {
    tokenId: row.tokenId,
    userId: row.userId,
    userDeletedAt: row.userDeletedAt,
  };
}

/** Best-effort. Swallows errors - a failed write here must NOT fail the
 *  caller's request. */
export async function touchExtensionTokenLastUsed(id: string): Promise<void> {
  try {
    await db
      .update(extensionTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(extensionTokens.id, id));
  } catch (err) {
    console.warn("[extensionTokens] touchLastUsed failed:", err);
  }
}
