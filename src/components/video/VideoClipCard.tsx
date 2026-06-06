"use client";

// VideoClipCard - picker card. Used on /app/video to pick a curated clip.
// Mobile-first: full-width 16:9 thumbnail with title + chips below.

import Link from "next/link";
import { Clock } from "lucide-react";
import type { VideoClipMeta } from "@/lib/video/clips";

interface VideoClipCardProps {
  clip: VideoClipMeta;
  /** Where to navigate on tap. Built by the picker page so it can pass
   *  the curated clipId through to the session route. */
  href: string;
}

export function VideoClipCard({ clip, href }: VideoClipCardProps) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[var(--color-paper-2)]">
        {/* hqdefault is reliably available for any public video. mqdefault
            sometimes 404s on auto-generated thumbnails. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`https://i.ytimg.com/vi/${clip.youtubeId}/hqdefault.jpg`}
          alt=""
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          loading="lazy"
        />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">
          <Clock className="h-3 w-3" />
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
      </div>
    </Link>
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
