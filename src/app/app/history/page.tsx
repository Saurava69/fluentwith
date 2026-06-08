"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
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
  const [records, setRecords] = useState<ServerSession[] | null>(null);
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    try {
      const res = await fetch("/api/me/sessions");
      if (!res.ok) {
        setRecords([]);
        return;
      }
      const data = await res.json();
      setRecords(data.sessions);
    } catch {
      setRecords([]);
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this session?")) return;
    try {
      await fetch(`/api/me/sessions/${id}`, { method: "DELETE" });
    } catch {
      // ignore - reload will refresh state
    }
    void load();
  }

  // Top-stats are computed from ALL records, not the filtered subset -
  // the user wants to see their overall progress in the hero, then
  // drill down via filters in the list.
  const stats = useMemo(() => {
    if (!records) return { sessions: 0, totalMinutes: 0, modesTried: 0 };
    let totalSec = 0;
    const modes = new Set<ModeId>();
    for (const r of records) {
      if (r.durationSec) totalSec += r.durationSec;
      modes.add(r.mode);
    }
    return {
      sessions: records.length,
      totalMinutes: Math.round(totalSec / 60),
      modesTried: modes.size,
    };
  }, [records]);

  const visible = useMemo(() => {
    if (!records) return null;
    if (modeFilter === "all") return records;
    return records.filter((r) => r.mode === modeFilter);
  }, [records, modeFilter]);

  // Mode filter chips: only show modes the user has actually used. Keeps
  // the chip row short for new users who've only tried one or two modes.
  const usedModes = useMemo(() => {
    if (!records) return [];
    const seen = new Set<ModeId>();
    for (const r of records) seen.add(r.mode);
    return MODES.filter((m) => seen.has(m.id)).map((m) => m.id);
  }, [records]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Session history" />

      {records === null ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : records.length === 0 ? (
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
          {/* Top stats. Computed from ALL records regardless of filter. */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-4 sm:gap-6 sm:px-5">
            <Stat label="Sessions" value={stats.sessions} />
            <Stat label="Minutes" value={stats.totalMinutes} />
            <Stat label="Modes tried" value={stats.modesTried} />
          </div>

          {/* Recent trend sparkline. */}
          <Sparkline records={records} />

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
          </div>
        </>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--color-mute)] sm:text-xs">
        {label}
      </span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
        {value}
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
            Overall score over time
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
