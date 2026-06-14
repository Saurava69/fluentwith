"use client";

// History page: shows the user's past sessions, newest first.
//
// Data layout (post-pagination rewrite):
//   - GET /api/me/stats        → aggregate hero stats (sessions /
//     minutes / modes), computed in SQL across the user's entire
//     non-video history. Stable regardless of how many list rows
//     are loaded.
//   - GET /api/me/sessions     → first page of the session list
//     (default 20 rows, cursor-paginated). The user can load more
//     via the "Load more" button at the bottom of the list.
//
// Splitting stats from the list fixed a long-standing bug where the
// hero numbers were derived from `records.length` of a hard-capped
// 50-row fetch — a user with 200 sessions used to see "Sessions: 50".
//
// The sparkline shows recent overall scores from the currently-loaded
// window of sessions; the label says "Recent overall scores" to make
// it clear it's not all-time. Loading more sessions extends the line.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { PageTitle } from "@/components/nav/PageTitle";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";
import { getMode, MODES, type Difficulty, type ModeId } from "@/lib/modes";
import { fmtDate, fmtMMSS } from "@/lib/utils/time";
import type { AnalysisReport, Scores } from "@/lib/schemas/analysis";
import type { ReadingReport, ReadingScores } from "@/lib/schemas/reading";

interface ServerSession {
  id: string;
  mode: ModeId;
  difficulty: Difficulty;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  analysisStatus: "pending" | "running" | "ready" | "failed" | "skipped";
  report: AnalysisReport | null;
  readingReport: ReadingReport | null;
}

interface SessionStats {
  sessions: number;
  totalSec: number;
  modesUsed: number;
}

function overallOfChat(scores: Scores): number {
  return Math.round(
    (scores.fluency + scores.confidence + scores.clarity + scores.grammar + scores.naturalness) / 5,
  );
}

function overallOfReading(scores: ReadingScores): number {
  return Math.round(
    (scores.pace + scores.accuracy + scores.fluency + scores.confidence + scores.clarity) / 5,
  );
}

/** Session-shape-aware overall score. Returns null when no report exists. */
function sessionOverall(s: ServerSession): number | null {
  if (s.mode === "reading") {
    return s.readingReport ? overallOfReading(s.readingReport.scores) : null;
  }
  return s.report ? overallOfChat(s.report.scores) : null;
}

type ModeFilter = "all" | ModeId;

export default function HistoryPage() {
  // Records: paginated session list. null while the first page is
  // loading; an empty array means "loaded, zero rows".
  const [records, setRecords] = useState<ServerSession[] | null>(null);
  const [stats, setStats] = useState<SessionStats | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");

  useEffect(() => {
    // Fire stats + first page in parallel — they're independent
    // and the hero shouldn't wait for the list (or vice versa).
    void loadStats();
    void loadFirstPage();
  }, []);

  async function loadStats() {
    try {
      const res = await fetch("/api/me/stats");
      if (!res.ok) return;
      const data = (await res.json()) as SessionStats;
      setStats(data);
    } catch {
      // Stats are non-critical — leave null and the hero shows dashes.
    }
  }

  async function loadFirstPage() {
    try {
      const res = await fetch("/api/me/sessions");
      if (!res.ok) {
        setRecords([]);
        setNextCursor(null);
        return;
      }
      const data = await res.json();
      setRecords(data.sessions);
      setNextCursor(data.nextCursor ?? null);
    } catch {
      setRecords([]);
      setNextCursor(null);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/me/sessions?cursor=${encodeURIComponent(nextCursor)}`);
      if (!res.ok) return;
      const data = await res.json();
      setRecords((prev) => [...(prev ?? []), ...(data.sessions as ServerSession[])]);
      setNextCursor(data.nextCursor ?? null);
    } catch {
      // Keep existing nextCursor so the user can retry.
    } finally {
      setLoadingMore(false);
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this session?")) return;
    try {
      await fetch(`/api/me/sessions/${id}`, { method: "DELETE" });
    } catch {
      // ignore - reload will refresh state
    }
    // Drop locally + reload stats so the hero count drops by one too.
    setRecords((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    void loadStats();
  }

  const visible = useMemo(() => {
    if (!records) return null;
    if (modeFilter === "all") return records;
    return records.filter((r) => r.mode === modeFilter);
  }, [records, modeFilter]);

  // Mode filter chips: only show modes the user has actually used in
  // the loaded window. (When "Load more" pulls in a new mode, it'll
  // appear in the chip row automatically on next render.)
  const usedModes = useMemo(() => {
    if (!records) return [];
    const seen = new Set<ModeId>();
    for (const r of records) seen.add(r.mode);
    return MODES.filter((m) => seen.has(m.id)).map((m) => m.id);
  }, [records]);

  const isInitialLoading = records === null;
  const isEmpty = records !== null && records.length === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Session history" />

      {isInitialLoading ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : isEmpty ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-10">
            <p className="text-base">No sessions yet.</p>
            <Link href="/app" className="text-sm font-medium underline">
              Start your first
            </Link>
          </CardBody>
        </Card>
      ) : (
        <>
          {/* Top stats hero — sourced from /api/me/stats. Shows "—"
              while the stats request is in flight; doesn't block the
              session list below. */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-4 sm:gap-6 sm:px-5">
            <Stat label="Sessions" value={stats?.sessions} />
            <Stat label="Minutes" value={stats ? Math.round(stats.totalSec / 60) : null} />
            <Stat label="Modes tried" value={stats?.modesUsed} />
          </div>

          {/* Recent trend sparkline. Renders from the loaded window
              of sessions only — labelled "Recent" so the user knows
              it isn't all-time. */}
          <Sparkline records={records ?? []} />

          {/* Mode filter chips - horizontal scroll on mobile. Only shown
              when the user has tried 2+ modes (single-mode users don't
              need a filter). */}
          {usedModes.length > 1 && (
            <div className="scrollbar-hide flex gap-1.5 overflow-x-auto">
              <ModeChip active={modeFilter === "all"} onClick={() => setModeFilter("all")} label="All" />
              {usedModes.map((id) => {
                const m = getMode(id);
                if (!m) return null;
                return (
                  <ModeChip
                    key={id}
                    active={modeFilter === id}
                    onClick={() => setModeFilter(id)}
                    label={m.label}
                  />
                );
              })}
            </div>
          )}

          {/* List. */}
          <div className="flex flex-col gap-2">
            {visible && visible.length === 0 ? (
              <Card>
                <CardBody className="py-6 text-center text-sm text-[var(--color-mute)]">
                  No sessions match this filter.
                </CardBody>
              </Card>
            ) : visible?.map((r) => {
              const mode = getMode(r.mode);
              const overall = sessionOverall(r);
              return (
                <Link
                  key={r.id}
                  href={r.mode === "reading" ? `/app/reading/${r.id}/report` : `/app/report/${r.id}`}
                  className="group flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3 transition hover:border-[var(--color-ink-2)] sm:gap-4 sm:px-5 sm:py-4"
                >
                  <div className="flex flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium tracking-tight">{mode?.label || r.mode}</span>
                      <Badge>{r.difficulty}</Badge>
                    </div>
                    <span className="text-xs text-[var(--color-mute)]">
                      {fmtDate(new Date(r.startedAt).getTime())}
                      {r.durationSec ? ` · ${fmtMMSS(r.durationSec * 1000)}` : ""}
                    </span>
                  </div>
                  {overall !== null ? (
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-semibold tabular-nums">{overall}</span>
                      <span className="text-xs text-[var(--color-mute)]">overall</span>
                    </div>
                  ) : r.analysisStatus === "failed" ? (
                    <Badge tone="bad">failed</Badge>
                  ) : r.analysisStatus === "skipped" ? (
                    <Badge tone="neutral">too short</Badge>
                  ) : r.endedAt ? (
                    <Badge tone="warn">analyzing</Badge>
                  ) : (
                    <Badge tone="warn">in progress</Badge>
                  )}
                  <button
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); void onDelete(r.id); }}
                    className="rounded-full p-2 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-bad)]"
                    aria-label="Delete session"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Link>
              );
            })}

            {/* Load more — only rendered when the server says there
                might be another page. Hidden after we hit the tail
                (nextCursor === null) or while a "load more" is in
                flight. */}
            {nextCursor && (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="mt-2 self-center rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-5 py-2 text-sm font-medium text-[var(--color-ink-2)] transition hover:bg-[var(--color-line)] hover:text-[var(--color-ink)] disabled:opacity-50"
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)] sm:text-xs">
        {label}
      </span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
        {value ?? "—"}
      </span>
    </div>
  );
}

function ModeChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition",
        active
          ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
          : "bg-[var(--color-paper-2)] border border-[var(--color-line)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]",
      )}
    >
      {label}
    </button>
  );
}

function Sparkline({ records }: { records: ServerSession[] }) {
  // Include both chat and reading sessions; both report shapes resolve to a
  // 0-100 overall via sessionOverall.
  const series = [...records]
    .map((r) => ({ r, score: sessionOverall(r) }))
    .filter((x): x is { r: ServerSession; score: number } => x.score !== null)
    .sort((a, b) => new Date(a.r.startedAt).getTime() - new Date(b.r.startedAt).getTime())
    .map((x) => x.score);

  if (series.length < 2) return null;

  const w = 600;
  const h = 80;
  const stepX = w / (series.length - 1);
  const points = series
    .map((v, i) => `${(i * stepX).toFixed(1)},${(h - (v / 100) * h).toFixed(1)}`)
    .join(" ");

  return (
    <Card>
      <CardBody className="flex flex-col gap-2 pt-5">
        <div className="flex items-baseline justify-between">
          <div className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
            Recent overall scores
          </div>
          <div className="text-sm tabular-nums">
            {series[0]} → <span className="font-semibold">{series[series.length - 1]}</span>
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="h-20 w-full">
          <polyline
            fill="none"
            stroke="var(--color-coral)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
          {series.map((v, i) => (
            <circle key={i} cx={i * stepX} cy={h - (v / 100) * h} r={2.5} fill="var(--color-coral)" />
          ))}
        </svg>
      </CardBody>
    </Card>
  );
}
