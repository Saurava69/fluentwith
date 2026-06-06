// Server-component shell - gates the settings page on auth. The actual
// form lives in AccountSettings.tsx as a client island. This split exists
// because the parent /account/layout.tsx no longer enforces auth (see
// the comment there for the soft-delete edge case it was creating).

import { requireAuth } from "@/lib/requireAuth";
import { AccountSettings } from "./AccountSettings";

export default async function AccountPage() {
  await requireAuth("/account");
  return <AccountSettings />;
}
