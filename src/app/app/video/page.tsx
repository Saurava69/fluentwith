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
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Bookmark } from "lucide-react";
import { PasteUrlCard } from "@/components/video/PasteUrlCard";
import { VideoClipCard } from "@/components/video/VideoClipCard";
import {
  VIDEO_LEVELS,
  VIDEO_TOPICS,
  type VideoClipMeta,
  type VideoLevel,
  type VideoTopic,
} from "@/lib/video/clips";

export default function VideoPickerPage() {
  const router = useRouter();
  const [level, setLevel] = useState<VideoLevel | null>(null);
  const [topic, setTopic] = useState<VideoTopic | null>(null);
  const [clips, setClips] = useState<VideoClipMeta[] | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (level) params.set("level", level);
    if (topic) params.set("topic", topic);
    void fetch(`/api/video/clips?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setClips((d.clips ?? []) as VideoClipMeta[]))
      .catch(() => setClips([]));
  }, [level, topic]);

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
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/app"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Home</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Video practice</h1>
        <Link
          href="/app/saved"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <Bookmark className="h-4 w-4" />
          <span className="hidden sm:inline">Saved</span>
        </Link>
      </header>

      <PasteUrlCard />

      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Level
        </span>
        {/* Horizontally scrollable on mobile so chips never wrap. */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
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
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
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
