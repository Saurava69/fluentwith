import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { auth, signIn } from "@/lib/auth";

interface LoginPageProps {
  searchParams: Promise<{ from?: string }>;
}

/**
 * Constrain the post-login redirect target to same-origin paths only.
 * Without this, `?from=https://evil.com` would let an attacker craft a
 * link that starts on fluentwith.com/login and ends on a phishing page
 * after Google OAuth completes (or instantly, if the user is already
 * signed in and the early `redirect(from)` fires). Same-origin paths
 * must start with "/" and not "//" (which would be a protocol-relative
 * URL like "//evil.com/x" that browsers treat as cross-origin).
 */
function safeRedirect(raw: string | undefined): string {
  if (!raw) return "/app";
  if (!raw.startsWith("/")) return "/app";
  if (raw.startsWith("//")) return "/app";
  return raw;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { from } = await searchParams;
  const target = safeRedirect(from);
  const session = await auth();
  if (session?.user) redirect(target);

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-8 px-4 py-8 sm:px-6"
    >
      <div className="flex flex-col items-center gap-3">
        <Image
          // Same circular glyph the favicon and BrandLockup now use
          // (built from public/fluentwithlogo.jpg by
          // scripts/build-site-icons.mjs). The PNG already has
          // transparent corners outside the circle, so we don't
          // wrap it in a rounded clip — that would crop the round
          // edge into a rounded square.
          src="/icon-512.png"
          alt="fluentwith"
          width={56}
          height={56}
          priority
        />
        <h1 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">
          Sign in to fluentwith
        </h1>
        <p className="text-center text-sm text-[var(--color-ink-2)]">
          Your sessions, mistakes, and personalized drills are saved to your account.
        </p>
      </div>

      <form
        className="w-full"
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: target });
        }}
      >
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-5 py-3 text-sm font-medium hover:bg-[var(--color-line)]"
        >
          <GoogleIcon /> Continue with Google
        </button>
      </form>

      <p className="text-center text-[11px] text-[var(--color-mute)]">
        We store your email + display name. No password. Sign out any time.
      </p>

      {/* Escape hatch back to the marketing site. Without this, a
          visitor who landed here from a Google search and changed
          their mind has nowhere to go but the browser back button —
          which is fine when there's history but breaks for direct
          links. Quiet styling so it doesn't compete with the Google
          sign-in button above. */}
      <Link
        href="/"
        className="text-center text-xs text-[var(--color-mute)] underline-offset-4 hover:text-[var(--color-ink)] hover:underline"
      >
        ← Back to fluentwith.com
      </Link>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.908c1.702-1.566 2.684-3.875 2.684-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.333z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.961L3.964 7.294C4.672 5.166 6.656 3.58 9 3.58z"
      />
    </svg>
  );
}
