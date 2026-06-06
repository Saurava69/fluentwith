"use client";

// SavedListClient - filter chips + search + paginated list. Re-fetches
// from /api/saved-items on filter / search change.
//
// Tapping the "Watch" button on any row creates a fresh video session
// via POST /api/video/replay and routes the user back into our own
// /app/video/[sessionId] page at the saved cue's start time. We
// deliberately don't deep-link to youtube.com - the whole point of
// saving is to come back to the *practice* surface (popovers,
// captions, save more vocab), not to be bounced out to YouTube.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Loader2, Play, Search, Trash2, Type, Quote } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";
import type { SavedItemRow } from "@/lib/db/schema/video";

type Filter = "all" | "word" | "sentence";

interface Props {
  initialItems: SavedItemRow[];
}

export function SavedListClient({ initialItems }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<SavedItemRow[]>(initialItems);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(false);
  // Track which row is currently spawning a replay session - so we
  // can disable its Watch button + show a spinner. Stored as the
  // saved-item id; null when no replay is in flight.
  const [replayingId, setReplayingId] = useState<string | null>(null);

  // Debounce search to avoid one fetch per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Re-fetch when filter / search change. Skip the initial render -
  // server already pre-loaded items with no filter.
  const isPristine = filter === "all" && debouncedSearch === "";
  useEffect(() => {
    if (isPristine) {
      // Restoring to no-filter: use the SSR-loaded list (avoids one
      // round-trip on filter clear).
      setItems(initialItems);
      return;
    }
    setLoading(true);
    const params = new URLSearchParams();
    if (filter !== "all") params.set("kind", filter);
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("limit", "100");
    void fetch(`/api/saved-items?${params.toString()}`)
      .then((r) => r.json())
      .then((d: { items?: SavedItemRow[] }) => setItems(d.items ?? []))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [filter, debouncedSearch, isPristine, initialItems]);

  async function removeItem(id: string) {
    // Optimistic - flip immediately, undo on failure.
    const prev = items;
    setItems(items.filter((i) => i.id !== id));
    const res = await fetch(`/api/saved-items/${id}`, { method: "DELETE" });
    if (!res.ok) setItems(prev);
  }

  async function replayItem(item: SavedItemRow) {
    if (replayingId) return;
    setReplayingId(item.id);
    try {
      const res = await fetch("/api/video/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clipId: item.clipId,
          videoExternalId: item.videoExternalId,
          cueStartMs: item.cueStartMs,
        }),
      });
      if (!res.ok) {
        // Rare; surface a console error rather than silently failing.
        console.error("replay failed", res.status, await res.text().catch(() => ""));
        setReplayingId(null);
        return;
      }
      const j = (await res.json()) as { redirectUrl: string };
      router.push(j.redirectUrl);
      // Don't clear replayingId - leave the spinner visible during the
      // navigation transition. The component unmounts on route change.
    } catch (e) {
      console.error("replay error", e);
      setReplayingId(null);
    }
  }

  return (
    <>
      {/* Filter chips. */}
      <div className="flex gap-1.5 overflow-x-auto">
        {(["all", "word", "sentence"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition",
              filter === f
                ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
                : "bg-[var(--color-paper-2)] border border-[var(--color-line)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]",
            )}
          >
            {f === "all" ? "All" : f === "word" ? "Words" : "Sentences"}
          </button>
        ))}
      </div>

      {/* Search. */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-mute)]" />
        <input
          type="search"
          inputMode="search"
          autoComplete="off"
          // 16px to prevent iOS Safari auto-zoom on focus.
          style={{ fontSize: 16 }}
          placeholder="Search words or context…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] py-2.5 pl-9 pr-3 text-[var(--color-ink)] placeholder:text-[var(--color-mute)] focus:border-[var(--color-ink-2)] focus:outline-none"
        />
      </div>

      {loading && (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      )}

      {!loading && items.length === 0 ? (
        <EmptyState hasFilter={!isPristine} />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <SavedRow
              key={item.id}
              item={item}
              isReplaying={replayingId === item.id}
              disabled={replayingId !== null && replayingId !== item.id}
              onWatch={() => void replayItem(item)}
              onRemove={() => removeItem(item.id)}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function EmptyState({ hasFilter }: { hasFilter: boolean }) {
  if (hasFilter) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-10 text-center text-sm text-[var(--color-mute)]">
        <p>No saved items match those filters.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-10 text-center text-sm text-[var(--color-mute)]">
      <Bookmark className="h-6 w-6" />
      <p>Save words and sentences from videos to see them here.</p>
      <Link
        href="/app/video"
        className="rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:opacity-90"
      >
        Find a video to practice with
      </Link>
    </div>
  );
}

function SavedRow({
  item,
  isReplaying,
  disabled,
  onWatch,
  onRemove,
}: {
  item: SavedItemRow;
  isReplaying: boolean;
  disabled: boolean;
  onWatch: () => void;
  onRemove: () => void;
}) {
  const def = item.definitionSnapshot;
  const headerWord = item.kind === "word" ? item.surface : truncate(item.cueText, 90);

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-1.5">
          {item.kind === "word" ? (
            <Type className="h-3.5 w-3.5 shrink-0 text-[var(--color-mute)]" />
          ) : (
            <Quote className="h-3.5 w-3.5 shrink-0 text-[var(--color-mute)]" />
          )}
          <span className="truncate text-base font-semibold tracking-tight text-[var(--color-ink)]">
            {headerWord}
          </span>
          {item.kind === "word" && def.kind === "word" && def.partOfSpeech && (
            <span className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)]">
              {def.partOfSpeech}
            </span>
          )}
        </div>

        {item.kind === "word" && def.kind === "word" && (
          <p className="text-sm leading-snug text-[var(--color-ink-2)]">{def.definition}</p>
        )}
        {item.kind === "sentence" && def.kind === "sentence" && (
          <p className="text-sm leading-snug text-[var(--color-ink-2)]">{def.explanation}</p>
        )}

        {/* Cue context - for word saves, show the surrounding sentence. */}
        {item.kind === "word" && (
          <p className="text-xs italic text-[var(--color-mute)]">
            “{truncate(item.cueText, 140)}”
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:items-end sm:gap-2">
        {/* Watch - creates a fresh session via /api/video/replay and
            navigates to /app/video/[id] at the cue start. We never
            redirect to youtube.com here; saved items are practice
            material, not bookmarks.
            Hidden for word-of-the-day entries (synthetic clipId
            "wotd:<date>"): there's no source video to replay, so the
            button would just error. The save still appears in the
            list with its definition + example. */}
        {!item.clipId.startsWith("wotd:") && (
          <button
            type="button"
            onClick={onWatch}
            disabled={disabled || isReplaying}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-line)] disabled:opacity-50 disabled:hover:bg-[var(--color-line)]"
          >
            {isReplaying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isReplaying ? "Opening…" : "Watch"}</span>
          </button>
        )}
        <Button variant="ghost" size="sm" onClick={onRemove} aria-label="Remove">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </li>
  );
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
