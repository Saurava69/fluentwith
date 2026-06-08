// The /account tree contains both the regular settings page and the
// /account/restore page. The latter is the ONLY authenticated route a
// soft-deleted user is allowed to reach, so a layout-level requireAuth
// here would either:
//   (a) bounce the user to /account/restore from /account/restore (loop)
//   (b) need to be path-aware via headers() (brittle across Next versions)
//
// We sidestep both by NOT gating at the layout. Each child page asserts
// its own auth posture:
//   /account/page.tsx        - client component; its APIs are 401-gated
//   /account/restore/page.tsx - server; uses requireAuthAllowDeleted
//
// AppShell (the global nav wrapper) is wrapped around children so users
// see consistent navigation when they bounce between /app and /account.

import { AppShell } from "@/components/nav/AppShell";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
