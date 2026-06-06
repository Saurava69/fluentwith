"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { getMode, type Difficulty, type ModeId } from "@/lib/modes";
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

export default function HistoryPage() {
  const [records, setRecords] = useState<ServerSession[] | null>(null);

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

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between">
        <Link
          href="/"
          aria-label="Home"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Home</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Session history</h1>
        <span className="w-12" />
      </header>

      {records === null ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : records.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-10">
            <p className="text-base">No sessions yet.</p>
            <Link href="/" className="text-sm font-medium underline">
              Start your first
            </Link>
          </CardBody>
        </Card>
      ) : (
        <>
          <Sparkline records={records} />
          <div className="flex flex-col gap-2">
            {records.map((r) => {
              const mode = getMode(r.mode);
              const overall = sessionOverall(r);
              return (
                <Card key={r.id}>
                  <CardBody className="flex flex-wrap items-center gap-4 py-4">
                    <div className="flex flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{mode?.label || r.mode}</span>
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
                    <Link
                      href={r.mode === "reading" ? `/app/reading/${r.id}/report` : `/app/report/${r.id}`}
                      className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
                    >
                      Open
                    </Link>
                    <button
                      onClick={() => onDelete(r.id)}
                      className="rounded-full p-2 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-bad)]"
                      aria-label="Delete session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </main>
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
