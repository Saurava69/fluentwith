"use server";

// Server actions for /account/extension.
//
// Each action gates on `auth()` directly (mirroring the pattern other
// account-scoped actions use - we don't have a generic `requireAuth` for
// actions yet; the signed-in vs not-signed-in branch is cheap to inline).
// Both actions revalidate /account/extension so the token list re-renders
// immediately.

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import {
  generateExtensionToken,
  revokeExtensionToken,
  type GeneratedToken,
} from "@/lib/db/queries/extensionTokens";

const PATH = "/account/extension";

export type CreateTokenState =
  | { ok: true; token: GeneratedToken }
  | { ok: false; error: string };

export async function createTokenAction(
  rawLabel: FormData | string,
): Promise<CreateTokenState> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "unauthorized" };
  if (session.user.deletedAt) return { ok: false, error: "account pending deletion" };

  const label = (rawLabel instanceof FormData
    ? String(rawLabel.get("label") ?? "")
    : rawLabel
  )
    .trim()
    .slice(0, 60);
  if (!label) return { ok: false, error: "label required" };

  const token = await generateExtensionToken(session.user.id, label);
  revalidatePath(PATH);
  return { ok: true, token };
}

export async function revokeTokenAction(id: string): Promise<{ ok: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false };
  if (session.user.deletedAt) return { ok: false };
  if (typeof id !== "string" || !id) return { ok: false };
  await revokeExtensionToken(session.user.id, id);
  revalidatePath(PATH);
  return { ok: true };
}
