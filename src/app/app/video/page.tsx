// /app/video - picker for the curated video library + paste-URL flow.
//
// Mobile-first single-column. Filters at top. PasteUrlCard is the FIRST
// card in the feed - language learners often have a specific video in
// mind ("explain that English vlog"), and putting curated below the
// picker reflects that ordering.
//
// Curated cards link to /api/sessions creation via a small client-side
// handler so we can pass the curated `clipId` through to the session.

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Bookmark } from "lucide-react";
import { PageTitle } from "@/components/nav/PageTitle";
import { PasteUrlCard } from "@/components/video/PasteUrlCard";
import { VideoClipCard } from "@/components/video/VideoClipCard";
import { parseYoutubeUrl } from "@/lib/video/parseYoutubeUrl";
import {
  VIDEO_LEVELS,
  VIDEO_TOPICS,
  type VideoClipMeta,
  type VideoLevel,
  type VideoTopic,
} from "@/lib/video/clips";

export default function VideoPickerPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [level, setLevel] = useState<VideoLevel | null>(null);
  const [topic, setTopic] = useState<VideoTopic | null>(null);
  const [clips, setClips] = useState<VideoClipMeta[] | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  // Auto-start state: if `?yt=<id>` arrives in the URL (e.g. from the
  // browser extension's "Practice on FluentWith" button on a YouTube
  // watch page), spin up a user_url session immediately and redirect.
  // We use a separate state so a failed auto-start can still let the
  // user manually use the picker below.
  const [autoStart, setAutoStart] = useState<
    | { kind: "idle" }
    | { kind: "starting"; ytId: string }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  useEffect(() => {
    const params = new URLSearchParams();
    if (level) params.set("level", level);
    if (topic) params.set("topic", topic);
    void fetch(`/api/video/clips?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setClips((d.clips ?? []) as VideoClipMeta[]))
      .catch(() => setClips([]));
  }, [level, topic]);

  // Auto-start on ?yt=<id>. We pass the raw param through parseYoutubeUrl
  // so the same validation that PasteUrlCard uses applies (rejects
  // invalid IDs without round-tripping). Runs once per yt-param; we
  // strip nothing from the URL afterwards because the navigation away
  // makes that moot.
  useEffect(() => {
    if (autoStart.kind !== "idle") return;
    const ytParam = searchParams.get("yt");
    if (!ytParam) return;
    const parsed = parseYoutubeUrl(ytParam);
    if (!parsed) {
      setAutoStart({ kind: "error", message: "That YouTube link doesn't look valid." });
      return;
    }
    setAutoStart({ kind: "starting", ytId: parsed.youtubeId });
    void (async () => {
      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "video",
            difficulty: "intermediate",
            video: { source: "user_url", youtubeId: parsed.youtubeId },
          }),
        });
        if (res.status === 401) {
          // Not signed in - bounce to login, return to this URL after.
          const next = `/app/video?yt=${encodeURIComponent(parsed.youtubeId)}`;
          router.replace(`/login?from=${encodeURIComponent(next)}`);
          return;
        }
        if (!res.ok) throw new Error(`Couldn't start session (${res.status})`);
        const { id } = (await res.json()) as { id: string };
        router.replace(`/app/video/${id}?yt=${parsed.youtubeId}&src=user`);
      } catch (e) {
        setAutoStart({
          kind: "error",
          message: e instanceof Error ? e.message : "Couldn't start session.",
        });
      }
    })();
  }, [autoStart.kind, searchParams, router]);

  async function startCurated(clip: VideoClipMeta) {
    if (starting) return;
    setStarting(clip.id);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "video",
          difficulty: clip.level,
          video: {
            source: "curated",
            youtubeId: clip.youtubeId,
            clipId: clip.id,
          },
        }),
      });
      if (!res.ok) throw new Error(`Couldn't start session (${res.status})`);
      const { id } = (await res.json()) as { id: string };
      router.push(`/app/video/${id}?clip=${encodeURIComponent(clip.id)}`);
    } catch (e) {
      console.error(e);
      setStarting(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Video practice" />

      <PasteUrlCard />

      {autoStart.kind === "starting" && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 text-sm text-[var(--color-ink-2)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Starting practice session for the YouTube video you opened…
        </div>
      )}
      {autoStart.kind === "error" && (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 text-sm text-[var(--color-ink-2)]">
          Couldn&apos;t auto-start that video: {autoStart.message} You can paste the YouTube URL above
          and try again.
        </div>
      )}

      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Level
        </span>
        {/* Horizontally scrollable on mobile so chips never wrap. */}
        <div className="scrollbar-hide -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <FilterChip active={level === null} onClick={() => setLevel(null)}>All</FilterChip>
          {VIDEO_LEVELS.map((l) => (
            <FilterChip key={l.id} active={level === l.id} onClick={() => setLevel(l.id)}>
              {l.label}
            </FilterChip>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Topic
        </span>
        <div className="scrollbar-hide -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          <FilterChip active={topic === null} onClick={() => setTopic(null)}>All</FilterChip>
          {VIDEO_TOPICS.map((t) => (
            <FilterChip key={t.id} active={topic === t.id} onClick={() => setTopic(t.id)}>
              {t.label}
            </FilterChip>
          ))}
        </div>
      </section>

      {clips === null ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : clips.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6 text-center text-sm text-[var(--color-mute)]">
          <p>Nothing matches those filters.</p>
          <button
            onClick={() => {
              setLevel(null);
              setTopic(null);
            }}
            className="mt-2 text-[var(--color-ink)] underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clips.map((c) => (
            <ClickableClipCard
              key={c.id}
              clip={c}
              starting={starting === c.id}
              disabled={starting !== null}
              onClick={() => startCurated(c)}
            />
          ))}
        </div>
      )}
    </main>
  );
}

// VideoClipCard is a Link by default. For the picker we want a custom
// click handler (to create the session first), so we wrap it in a button.
function ClickableClipCard({
  clip,
  starting,
  disabled,
  onClick,
}: {
  clip: VideoClipMeta;
  starting: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="text-left disabled:cursor-not-allowed disabled:opacity-60"
    >
      {/* Use the visual layout of VideoClipCard but suppress its Link by
          rendering it inside a non-interactive wrapper. The card uses
          aria-disabled + pointer-events-none on the Link's parent. We
          simply render an equivalent layout here to avoid nested
          interactive elements (button > a is a hydration warning). */}
      <div className="group flex flex-col gap-3 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
        <div className="relative aspect-video w-full overflow-hidden bg-[var(--color-paper-2)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`https://i.ytimg.com/vi/${clip.youtubeId}/hqdefault.jpg`}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">
            {formatDuration(clip.durationSec)}
          </span>
        </div>
        <div className="flex flex-col gap-2 px-4 pb-4">
          <h3 className="line-clamp-2 text-sm font-semibold tracking-tight text-[var(--color-ink)]">
            {clip.title}
          </h3>
          <p className="line-clamp-2 text-xs text-[var(--color-mute)]">{clip.description}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Chip>{capitalize(clip.level)}</Chip>
            <Chip>{capitalize(clip.topic)}</Chip>
          </div>
          {starting && (
            <span className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--color-ink-2)]">
              <Loader2 className="h-3 w-3 animate-spin" /> Starting…
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)]">
      {children}
    </span>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${active
          ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
          : "bg-[var(--color-paper-2)] border border-[var(--color-line)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
        }`}
    >
      {children}
    </button>
  );
}

// Suppress unused-import warning - VideoClipCard isn't used directly
// (we inlined for the button-wrapper case) but is exported by its module
// for /app/saved page or similar surfaces.
void VideoClipCard;
