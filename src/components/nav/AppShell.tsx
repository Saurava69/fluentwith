// Top-level shell wrapper for /app/*. Server component — fetches the
// session (for the user chip + sign-out action) and hands them to the
// client NavWrapper, which decides between full shell and focus mode
// based on the current pathname.
//
// Mounted from src/app/app/layout.tsx and src/app/account/layout.tsx so
// nav appears across both /app/* and /account/* surfaces.

import { auth, signOut } from "@/lib/auth";
import { NavWrapper } from "./NavWrapper";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await auth();
  // Wrap signOut in a server action so the client form can submit
  // without bringing auth.js's cookie machinery into the client bundle.
  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/" });
  }
  return (
    <NavWrapper
      user={session?.user ?? null}
      onSignOut={signOutAction}
    >
      {children}
    </NavWrapper>
  );
}
