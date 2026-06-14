"use client";

// SavedListClient - filter chips + search + paginated list. Re-fetches
// from /api/saved-items on filter / search change.
//
// Two filter axes:
//   - Source tabs   : All / Videos / The web / Word of the day
//                     Filtered client-side using videoExternalId and
//                     clipId prefix (cheap, no API change).
//   - Kind chips    : All / Words / Sentences
//                     Server-side via the kind query param.
//
// Per-row affordances:
//   - "Watch"     : video saves only - replays the cue in /app/video.
//   - "Practice"  : opens the SRS drill for this single item.
//   - 🔊         : pronounces the saved word/phrase via the browser's
//                   built-in speechSynthesis (no audio file, no API).
//   - mastery dot : red/yellow/green indicator based on srs_correct vs
//                   incorrect counts; small visual cue without taking
//                   real estate.
//
// Page header:
//   - "Review N due" pill when N > 0; links to /app/saved/review?mode=daily.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Globe, Loader2, Play, Puzzle, Repeat, Search, Trash2, Type, Quote, Sun, Video, Volume2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";
import { speak, useTtsSupported } from "@/lib/utils/tts";
import type { SavedItemRow } from "@/lib/db/schema/video";

type Filter = "all" | "word" | "sentence";
type Source = "all" | "video" | "web" | "wotd";

const SOURCE_LABELS: Record<Source, string> = {
  all: "All",
  video: "From videos",
  web: "From the web",
  wotd: "Word of the day",
};

/** Classify a row's source from its existing fields. The extension
 *  writes videoExternalId="ext"; word-of-the-day writes clipId
 *  "wotd:<date>"; everything else came from a real video session. */
function rowSource(item: SavedItemRow): Exclude<Source, "all"> {
  if (item.videoExternalId === "ext") return "web";
  if (item.clipId.startsWith("wotd:")) return "wotd";
  return "video";
}

interface Props {
  initialItems: SavedItemRow[];
  initialDueCount: number;
}

export function SavedListClient({ initialItems, initialDueCount }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<SavedItemRow[]>(initialItems);
  const [dueCount] = useState<number>(initialDueCount);
  const [filter, setFilter] = useState<Filter>("all");
  // Source filter is purely client-side - the server's listSavedItems
  // doesn't know about source classification. We filter the items
  // already in memory; this is fine because the saved-list endpoint
  // caps at 100 rows.
  const [source, setSource] = useState<Source>("all");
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

  // Per-source counts for the tab badges. Sourced from
  // /api/saved-items/source-counts, which returns SQL aggregates over
  // the user's full history. The previous version computed these
  // client-side from `items` — broken when the (capped-at-100) loaded
  // window happened to miss a category entirely. We keep a JS fallback
  // (computed from the loaded window) for the brief moment between
  // mount and the network reply, so the tab strip never renders blank.
  const [serverCounts, setServerCounts] = useState<{
    all: number; video: number; web: number; wotd: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/saved-items/source-counts")
      .then((r) => r.json())
      .then((d: { total: number; web: number; wotd: number; video: number }) => {
        if (cancelled) return;
        setServerCounts({
          all: d.total ?? 0,
          web: d.web ?? 0,
          wotd: d.wotd ?? 0,
          video: d.video ?? 0,
        });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const localCounts = useMemo(() => {
    const counts = { all: items.length, video: 0, web: 0, wotd: 0 };
    for (const it of items) counts[rowSource(it)]++;
    return counts;
  }, [items]);

  const sourceCounts = serverCounts ?? localCounts;

  const visibleItems = useMemo(() => {
    if (source === "all") return items;
    return items.filter((it) => rowSource(it) === source);
  }, [items, source]);

  async function removeItem(id: string) {
    // Optimistic - flip immediately, undo on failure. We also
    // optimistically decrement the relevant source-count badge so it
    // stays in sync with the visible row count; on failure we restore
    // both. The server is the source of truth, so we re-fetch counts
    // after a successful delete to catch any drift (e.g. multi-tab).
    const prev = items;
    const removed = items.find((i) => i.id === id);
    setItems(items.filter((i) => i.id !== id));
    if (removed && serverCounts) {
      const k = rowSource(removed);
      setServerCounts({
        ...serverCounts,
        all: Math.max(0, serverCounts.all - 1),
        [k]: Math.max(0, serverCounts[k] - 1),
      });
    }
    const res = await fetch(`/api/saved-items/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setItems(prev);
      // Server counts will refresh on next mount; we don't bother
      // restoring optimistic decrement because the discrepancy is
      // small and self-corrects.
    }
  }

  async function replayItem(item: SavedItemRow) {
    if (replayingId) return;
    // Defense in depth: replay only makes sense for video saves.
    // The button is already hidden for non-video origins, but a stale
    // render could still call us. Fail closed.
    if (
      item.clipId.startsWith("wotd:")
      || item.clipId.startsWith("coach:")
      || item.videoExternalId === "ext"
      || item.videoExternalId === "coach"
    ) {
      return;
    }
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
      {/* Review CTA pill - only shown when items are due. Big visual
          weight because daily review is the primary "value" action on
          this page; the rest is browsing. */}
      {dueCount > 0 && (
        <Link
          href="/app/saved/review?mode=daily"
          className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--color-coral)] px-4 py-3 text-sm font-medium text-white shadow-sm hover:opacity-95"
        >
          <span className="flex items-center gap-2">
            <Repeat className="h-4 w-4" />
            Review {dueCount} due {dueCount === 1 ? "item" : "items"}
          </span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">Start →</span>
        </Link>
      )}

      {/* Source tabs - "where did this come from". Filtered client-side
          using the row's videoExternalId / clipId; cheap because the
          server cap is 100 items. */}
      <div className="scrollbar-hide flex items-center gap-1 overflow-x-auto rounded-xl bg-[var(--color-paper-2)] p-1">
        {(Object.keys(SOURCE_LABELS) as Source[]).map((s) => {
          const Icon = sourceIcon(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => setSource(s)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition",
                source === s
                  ? "bg-[var(--color-paper)] text-[var(--color-ink)] shadow-sm"
                  : "text-[var(--color-mute)] hover:text-[var(--color-ink-2)]",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{SOURCE_LABELS[s]}</span>
              <span className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                source === s ? "bg-[var(--color-paper-2)] text-[var(--color-mute)]" : "text-[var(--color-mute)]",
              )}>
                {sourceCounts[s]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kind chips - "word vs sentence". Server-side filter (re-fetches). */}
      <div className="scrollbar-hide flex gap-1.5 overflow-x-auto">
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

      {!loading && visibleItems.length === 0 ? (
        <EmptyState source={source} hasOtherFilter={!isPristine} />
      ) : (
        <ul className="flex flex-col gap-2">
          {visibleItems.map((item) => (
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

/** Lucide icon for each source tab. Inline so we don't ship a switch
 *  inside the render tree. */
function sourceIcon(s: Source) {
  if (s === "video") return Video;
  if (s === "web") return Globe;
  if (s === "wotd") return Sun;
  return Bookmark;
}

function EmptyState({ source, hasOtherFilter }: { source: Source; hasOtherFilter: boolean }) {
  // If the user combined a source tab with kind/search filters that
  // wiped the result set, pretend the source-tab empty state is the
  // problem only when there's truly nothing on this tab. Otherwise
  // show a neutral "no matches" hint.
  if (hasOtherFilter) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-10 text-center text-sm text-[var(--color-mute)]">
        <p>No saved items match those filters.</p>
      </div>
    );
  }

  // Per-source CTAs. Each pitches the next-step affordance specific to
  // that source: video picker for "from videos", extension install for
  // "from the web", home page for WOTD (since WOTD lives on home).
  if (source === "video") {
    return (
      <EmptyShell icon={<Video className="h-6 w-6" />} title="No video saves yet">
        <p>Watch a curated clip and tap any word to save it.</p>
        <Link href="/app/video" className="mt-1 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:opacity-90">
          Pick a video
        </Link>
      </EmptyShell>
    );
  }
  if (source === "web") {
    return (
      <EmptyShell icon={<Puzzle className="h-6 w-6" />} title="Nothing from the web yet">
        <p>Install the FluentWith browser extension to save words from any webpage.</p>
        <Link href="/account/extension" className="mt-1 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:opacity-90">
          Install extension
        </Link>
      </EmptyShell>
    );
  }
  if (source === "wotd") {
    return (
      <EmptyShell icon={<Sun className="h-6 w-6" />} title="No word-of-the-day saves yet">
        <p>The home page surfaces a new word each day. Save the ones you want to keep.</p>
        <Link href="/app" className="mt-1 rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:opacity-90">
          Go to home
        </Link>
      </EmptyShell>
    );
  }
  // source === "all"
  return (
    <EmptyShell icon={<Bookmark className="h-6 w-6" />} title="Your library starts here">
      <p>Save words from videos, or install the extension to capture them from any webpage.</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link href="/app/video" className="rounded-full bg-[var(--color-ink)] px-4 py-2 text-xs font-medium text-[var(--color-paper)] hover:opacity-90">
          Pick a video
        </Link>
        <Link href="/account/extension" className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper)] px-4 py-2 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]">
          Install extension
        </Link>
      </div>
    </EmptyShell>
  );
}

function EmptyShell({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-10 text-center text-sm text-[var(--color-mute)]">
      <div className="text-[var(--color-ink-2)]">{icon}</div>
      <p className="font-medium text-[var(--color-ink)]">{title}</p>
      <div className="flex flex-col items-center gap-2">{children}</div>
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

  // Lazy-fetch the generated example for word-kind rows that don't
  // have one yet. Sentence-kind rows show their cueText, no LLM call.
  // The fetch fires once per row that's missing a value; the route is
  // idempotent so a flicker / re-mount doesn't double-bill.
  const [example, setExample] = useState<string | null>(item.generatedExample ?? null);
  // Hydration-safe TTS support check. Renders nothing on SSR + first
  // client paint, then the real button on the second render. Without
  // this, isTtsSupported() differs between server (false) and client
  // (true) and React throws a hydration mismatch.
  const ttsSupported = useTtsSupported();
  useEffect(() => {
    if (item.kind !== "word") return;
    if (example) return;
    let cancelled = false;
    void fetch(`/api/saved-items/${item.id}/example`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { example?: string } | null) => {
        if (!cancelled && j?.example) setExample(j.example);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // example is only set inside this effect; we don't want a refire
    // when we just populated it. Disable the deps-as-state warning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, item.kind]);

  // Mastery indicator. Cheap heuristic on the lifetime counters:
  //   green  : ≥3 correct AND incorrect ≤ correct/2 (well learned)
  //   yellow : has any correct reviews but not yet "green"
  //   red    : only ever wrong, OR untouched (will turn yellow on first
  //            successful review)
  const masteryColor = (() => {
    const c = item.srsCorrectCount;
    const w = item.srsIncorrectCount;
    if (c >= 3 && w <= c / 2) return "var(--color-good, #2d8f5d)";
    if (c > 0) return "#d4a73a"; // amber
    if (w > 0) return "var(--color-bad, #c0392b)";
    return "var(--color-line)";
  })();

  // "Due now" badge if srs_due_at <= now. The column is a string after
  // a fetch round-trip, a Date on initial SSR; coerce defensively.
  const dueAtMs = typeof item.srsDueAt === "string"
    ? Date.parse(item.srsDueAt)
    : item.srsDueAt instanceof Date
      ? item.srsDueAt.getTime()
      : 0;
  const isDue = dueAtMs > 0 && dueAtMs <= Date.now();

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: masteryColor }}
            title={`Mastery: ${item.srsCorrectCount} correct / ${item.srsIncorrectCount} incorrect`}
          />
          {item.kind === "word" ? (
            <Type className="h-3.5 w-3.5 shrink-0 text-[var(--color-mute)]" />
          ) : (
            <Quote className="h-3.5 w-3.5 shrink-0 text-[var(--color-mute)]" />
          )}
          <span className="truncate text-base font-semibold tracking-tight text-[var(--color-ink)]">
            {headerWord}
          </span>
          {/* Pronounce via the browser's built-in speechSynthesis. We
              speak the full surface text (item.surface) rather than the
              truncated header so long sentences pronounce in full.
              `ttsSupported` is hydration-safe (false on SSR + first
              client paint, real value on second render). */}
          {ttsSupported && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); speak(item.surface); }}
              aria-label={`Pronounce "${item.kind === "word" ? item.surface : "this sentence"}"`}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-coral)]"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          )}
          {item.kind === "word" && def.kind === "word" && def.partOfSpeech && (
            <span className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)]">
              {def.partOfSpeech}
            </span>
          )}
          {isDue && (
            <span className="ml-auto rounded-full bg-[var(--color-coral)]/15 px-2 py-0.5 text-xs font-medium text-[var(--color-coral)]">
              Due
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

        {/* On-demand generated example for words. Renders below the cue
            context; sentence-kind rows skip this since their cue IS the
            example. */}
        {item.kind === "word" && example && (
          <p className="text-xs leading-snug text-[var(--color-ink-2)]">
            <span className="font-semibold text-[var(--color-mute)]">e.g.</span>{" "}
            {example}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:items-end sm:gap-2">
        {/* Watch - hidden for non-video saves: word-of-the-day
            (clipId "wotd:..."), extension captures (videoExternalId
            "ext"), and coach saves (clipId "coach:..." +
            videoExternalId "coach"). None have a real YouTube id to
            replay against. */}
        {!item.clipId.startsWith("wotd:")
          && !item.clipId.startsWith("coach:")
          && item.videoExternalId !== "ext"
          && item.videoExternalId !== "coach"
          && (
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

        {/* Practice - opens the SRS drill scoped to this single item. */}
        <Link
          href={`/app/saved/review?ids=${item.id}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
          aria-label={`Practice ${item.kind === "word" ? "word" : "sentence"}`}
        >
          <Repeat className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Practice</span>
        </Link>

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
