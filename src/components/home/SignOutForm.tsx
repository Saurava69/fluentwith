"use client";

// Sign-out form that wipes browser-local audio storage before submitting.
// Without this, a shared device could leave a previous user's recorded
// reading clips in IndexedDB; the next user with this origin open in the
// same browser profile could see them. clearAllAudio() drops the whole
// `fluentwith-audio` database — best-effort, errors are swallowed so a
// failure can't block sign-out.

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { clearAllAudio } from "@/lib/audio/storage";

interface Props {
  /** Server action provided by the parent (server) component. */
  signOutAction: () => Promise<void>;
}

export function SignOutForm({ signOutAction }: Props) {
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          await clearAllAudio().catch(() => undefined);
          await signOutAction();
        });
      }}
    >
      <button
        type="submit"
        disabled={pending}
        aria-label="Sign out"
        title="Sign out"
        className="rounded-full p-2 text-[var(--color-mute)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-bad)] disabled:opacity-50"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </form>
  );
}
