"use client";

// PasteUrlCard - input + button to start a session from a user-supplied
// YouTube URL.
//
// Validates the URL via the same parseYoutubeUrl() helper used server-
// side. Shows inline errors for bad URLs without round-tripping. On
// submit, posts to /api/sessions with mode:"video" + the parsed
// youtubeId, then navigates to the session page.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { parseYoutubeUrl } from "@/lib/video/parseYoutubeUrl";

export function PasteUrlCard() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = parseYoutubeUrl(url);
    if (!parsed) {
      setError("That doesn't look like a YouTube URL. Paste a link to a YouTube video.");
      return;
    }
    setWorking(true);
    try {
      // We used to pre-check captions here via /api/video/captions
      // before creating the session. That call could take 30+ seconds
      // because it scrapes YouTube + calls the transcript library
      // synchronously. We now defer ALL caption fetching to the
      // Inngest job that POST /api/sessions dispatches - the session
      // page polls for `ready` and surfaces typed errors when the
      // job finishes.
      const sesRes = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "video",
          difficulty: "intermediate",
          video: {
            source: "user_url",
            youtubeId: parsed.youtubeId,
          },
        }),
      });
      if (!sesRes.ok) throw new Error(`Couldn't start session (${sesRes.status})`);
      const { id } = (await sesRes.json()) as { id: string };
      router.push(`/app/video/${id}?yt=${parsed.youtubeId}&src=user`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start session.");
      setWorking(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:p-5"
    >
      <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
        <Link2 className="h-4 w-4" />
        Paste any YouTube URL
      </div>
      <input
        type="url"
        inputMode="url"
        autoComplete="off"
        // 16px font-size minimum prevents iOS Safari from auto-zooming
        // when this input gains focus. Pixel-set, not Tailwind text-base
        // which is 16px in the default theme but we can't guarantee
        // theme overrides won't shrink it.
        style={{ fontSize: 16 }}
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          if (error) setError(null);
        }}
        placeholder="https://www.youtube.com/watch?v=…"
        className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2.5 text-[var(--color-ink)] placeholder:text-[var(--color-mute)] focus:border-[var(--color-ink-2)] focus:outline-none"
      />
      {error && (
        <p className="text-sm text-[var(--color-bad)]">{error}</p>
      )}
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--color-mute)]">
          Works with most public videos that have captions. Auto-generated captions are fine.
        </p>
        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={working || !url.trim()}
          className="w-full sm:w-auto"
        >
          {working ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {working ? "Starting…" : "Start practice"}
        </Button>
      </div>
    </form>
  );
}
