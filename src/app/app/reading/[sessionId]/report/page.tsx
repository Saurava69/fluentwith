"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Repeat, Volume2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { ScoreRing } from "@/components/ui/ScoreRing";
import { PronunciationCard } from "@/components/reading/PronunciationCard";
import { ReadingPlayback } from "@/components/reading/ReadingPlayback";
import { ReadingReportSchema, type ReadingReport, type ReadingScores, type WordMatch } from "@/lib/schemas/reading";
import { getPassage } from "@/lib/reading/passages";
import { useTabAttention, type TabAttentionState } from "@/hooks/useTabAttention";

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

interface SessionRow {
  id: string;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  analysisStatus: "pending" | "running" | "ready" | "failed" | "skipped";
}

interface AttemptRow {
  passageId: string;
  targetWpm: number;
  transcript: string;
  report: ReadingReport | null;
}

const SCORE_ENTRIES: { key: keyof ReadingScores; label: string; color: string }[] = [
  { key: "accuracy", label: "Accuracy", color: "var(--color-coral)" },
  { key: "pace", label: "Pace", color: "var(--color-indigo)" },
  { key: "fluency", label: "Fluency", color: "var(--color-sky)" },
  { key: "clarity", label: "Clarity", color: "var(--color-emerald)" },
  { key: "confidence", label: "Confidence", color: "var(--color-violet)" },
];

export default function ReadingReportPage({ params }: PageProps) {
  const { sessionId } = use(params);
  // "analyzing" is the new state for the running-but-not-yet-done case.
  // Pre-Inngest the analyze ran inline so this state never existed; now
  // it can take ~5-15s typical, ~30s+ for slow Groq runs, so we poll.
  const [status, setStatus] = useState<
    "loading" | "analyzing" | "ready" | "skipped" | "failed" | "missing"
  >("loading");
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionRow | null>(null);
  const [attempt, setAttempt] = useState<AttemptRow | null>(null);

  // Tab-attention: pulse the title + favicon while we're polling so
  // the user notices when the report's ready, even if they tabbed away.
  // Same hook the conversational report uses.
  const tabAttention: TabAttentionState =
    status === "analyzing" ? "analyzing" : status === "ready" ? "ready" : null;
  useTabAttention({ state: tabAttention });

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      const res = await fetch(`/api/me/reading/${sessionId}`);
      if (res.status === 404) {
        setStatus("missing");
        return;
      }
      if (!res.ok) throw new Error(`Failed to load (${res.status})`);
      const data = await res.json();
      setSession(data.session);
      setAttempt(data.attempt);

      if (data.attempt?.report) {
        // Validate before trusting it.
        const parsed = ReadingReportSchema.safeParse(data.attempt.report);
        if (parsed.success) {
          setStatus("ready");
          return;
        }
      }
      if (data.session?.analysisStatus === "skipped") {
        setStatus("skipped");
        return;
      }
      if (data.session?.analysisStatus === "failed") {
        setStatus("failed");
        setError("Analysis failed. Try the reading again.");
        return;
      }
      // pending / running - analyze runs in Inngest now, so poll until
      // it's ready (or fails, or we time out at ~2 minutes).
      setStatus("analyzing");
      void pollUntilReady();
    } catch (e) {
      setStatus("failed");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  /**
   * Poll /api/me/reading/[id] every 2s for up to ~2 minutes. Same
   * contract as the conversational report's poller - the reading
   * analyze is normally faster (~5-15s) but slow Groq paths or future
   * heavier pronunciation models could need the full window.
   */
  async function pollUntilReady() {
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await fetch(`/api/me/reading/${sessionId}`);
        if (!res.ok) continue;
        const data = await res.json();
        setSession(data.session);
        setAttempt(data.attempt);
        if (data.attempt?.report) {
          const parsed = ReadingReportSchema.safeParse(data.attempt.report);
          if (parsed.success) {
            setStatus("ready");
            return;
          }
        }
        if (data.session?.analysisStatus === "failed") {
          setStatus("failed");
          setError("Analysis failed on the server. Try reading again.");
          return;
        }
        if (data.session?.analysisStatus === "skipped") {
          setStatus("skipped");
          return;
        }
      } catch {
        // network blip - keep polling
      }
    }
    setStatus("failed");
    setError("Analysis is taking longer than expected. Try reading again.");
  }

  const passage = attempt ? getPassage(attempt.passageId) : null;
  const report = attempt?.report ?? null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/app/reading"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Reading</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Reading report</h1>
        <span className="w-12" />
      </header>

      {status === "loading" && (
        <p className="text-sm text-[var(--color-mute)]">Loading report…</p>
      )}

      {status === "analyzing" && (
        <>
          <Card>
            <CardBody className="flex flex-col gap-1.5 pt-5">
              <div className="flex items-center gap-3">
                <div className="h-2 w-2 animate-pulse rounded-full bg-[var(--color-coral)]" />
                <span className="text-sm text-[var(--color-ink-2)]">
                  Scoring your reading… usually 20–60 seconds.
                </span>
              </div>
              <p className="ml-5 text-xs text-[var(--color-mute)]">
                Feel free to leave this page - we&apos;ll keep working in the background. Refresh
                later or check your <Link href="/app/history" className="underline">history</Link>{" "}
                to find the report.
              </p>
            </CardBody>
          </Card>
          {/* Skeleton matching the real report layout so the page doesn't feel empty. */}
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-3">
                <div className="h-16 w-16 animate-pulse rounded-full bg-[var(--color-paper-2)]" />
                <div className="h-2 w-12 animate-pulse rounded bg-[var(--color-paper-2)]" />
              </div>
            ))}
          </div>
          <Card>
            <CardBody className="flex flex-col gap-2 pt-5">
              <div className="h-3 w-20 animate-pulse rounded bg-[var(--color-paper-2)]" />
              <div className="h-3 w-full animate-pulse rounded bg-[var(--color-paper-2)]" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-[var(--color-paper-2)]" />
              <div className="h-3 w-3/5 animate-pulse rounded bg-[var(--color-paper-2)]" />
            </CardBody>
          </Card>
        </>
      )}

      {status === "missing" && (
        <Card>
          <CardBody className="py-8 text-center text-sm">That session isn&apos;t saved on this account.</CardBody>
        </Card>
      )}

      {status === "skipped" && (
        <Card>
          <CardBody className="flex flex-col gap-3 pt-5">
            <p className="text-sm font-medium">That reading was too short to score.</p>
            <p className="text-sm text-[var(--color-mute)]">Try reading the passage all the way through this time.</p>
            <div>
              <Link
                href="/app/reading"
                className="inline-flex rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
              >
                Pick a passage
              </Link>
            </div>
          </CardBody>
        </Card>
      )}

      {status === "failed" && (
        <Card>
          <CardBody className="flex flex-col gap-3 pt-5">
            <p className="text-sm font-medium text-[var(--color-bad)]">Couldn&apos;t generate the report.</p>
            {error && <p className="text-xs text-[var(--color-mute)]">{error}</p>}
            <div>
              <Link
                href="/app/reading"
                className="inline-flex rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
              >
                Try again
              </Link>
            </div>
          </CardBody>
        </Card>
      )}

      {status === "ready" && report && passage && (
        <>
          {/* Scores */}
          <div className="flex flex-col items-center gap-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:gap-6 sm:p-6">
            <ScoreRing
              value={Math.round(
                (report.scores.pace + report.scores.accuracy + report.scores.fluency +
                  report.scores.confidence + report.scores.clarity) / 5,
              )}
              label="Overall"
              size={120}
              color="var(--color-ink)"
              big
            />
            <div className="grid w-full grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4">
              {SCORE_ENTRIES.map((e) => (
                <ScoreRing key={e.key} value={report.scores[e.key]} label={e.label} color={e.color} size={72} />
              ))}
            </div>
          </div>

          {/* Listen back + reference reading */}
          <ReadingPlayback
            sessionId={sessionId}
            targetText={passage.text}
            targetWpm={attempt?.targetWpm ?? passage.targetWpm}
          />

          {/* Overall summary */}
          <Card>
            <CardBody className="flex flex-col gap-2 pt-5">
              <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">Overall</span>
              <p className="text-base leading-relaxed">{report.overall}</p>
            </CardBody>
          </Card>

          {/* Strengths + improvements */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Card>
              <CardBody className="flex flex-col gap-2 pt-5">
                <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-good)]">Strengths</span>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {report.strengths.map((s, i) => (
                    <li key={i} className="rounded-xl bg-[color-mix(in_oklab,var(--color-good),var(--color-paper)_88%)] px-3 py-2 text-[var(--color-good)]">
                      {s}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="flex flex-col gap-2 pt-5">
                <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-coral)]">Work on</span>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {report.improvements.map((s, i) => (
                    <li key={i} className="rounded-xl bg-[var(--color-coral-soft)] px-3 py-2">{s}</li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>

          {/* Pronunciation hints */}
          {report.pronunciationHints.length > 0 && (
            <Card>
              <CardBody className="flex flex-col gap-3 pt-5">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4" />
                  <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
                    Pronunciation guide
                  </span>
                </div>
                <ul className="flex flex-col gap-2">
                  {report.pronunciationHints.map((h, i) => (
                    <PronunciationCard key={i} hint={h} />
                  ))}
                </ul>
                <p className="text-[11px] text-[var(--color-mute)]">
                  Tap <strong>Hear it</strong> for a reference pronunciation. Use <strong>Slow</strong> to focus on the highlighted sound.
                </p>
              </CardBody>
            </Card>
          )}

          {/* Highlighted passage */}
          <Card>
            <CardBody className="flex flex-col gap-3 pt-5">
              <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
                Your reading vs the passage
              </span>
              <p className="text-sm leading-relaxed">
                {report.wordMatches.map((m, i) => (
                  <WordChip key={i} match={m} />
                ))}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2 text-[11px] text-[var(--color-mute)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-good)]/70" />
                  matched
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-warn)]/70" />
                  substituted
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-[var(--color-bad)]/70" />
                  skipped
                </span>
              </div>
            </CardBody>
          </Card>

          {/* Stats */}
          <Card>
            <CardBody className="grid grid-cols-2 gap-3 pt-5 sm:grid-cols-3">
              <Stat label="Words spoken" value={`${report.stats.spokenWords} / ${report.stats.targetWords}`} />
              <Stat label="Actual WPM" value={String(Math.round(report.stats.actualWpm))} />
              <Stat label="Target WPM" value={String(report.stats.targetWpm)} />
              <Stat label="Matched" value={`${report.stats.matchedWords} / ${report.stats.targetWords}`} />
              <Stat label="Duration" value={`${Math.round(report.stats.durationSec)}s`} />
              <Stat label="Passage" value={passage.title} />
            </CardBody>
          </Card>

          {/* CTA: try another passage */}
          <div className="flex justify-center pt-2">
            <Link
              href="/app/reading"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-5 py-2 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
            >
              <Repeat className="h-4 w-4" /> Try another passage
            </Link>
          </div>

          {session && (
            <p className="text-center text-[11px] text-[var(--color-mute)]">
              {new Date(session.startedAt).toLocaleString()}
            </p>
          )}
        </>
      )}
    </main>
  );
}

function WordChip({ match }: { match: WordMatch }) {
  const cls =
    match.status === "matched"
      ? "text-[var(--color-ink)]"
      : match.status === "substituted"
        ? "rounded-sm bg-[color-mix(in_oklab,var(--color-warn),white_82%)] px-0.5 text-[var(--color-warn)] underline decoration-dotted decoration-2 underline-offset-2"
        : "rounded-sm bg-[color-mix(in_oklab,var(--color-bad),white_85%)] px-0.5 text-[var(--color-bad)] line-through";
  const title =
    match.status === "matched"
      ? undefined
      : match.status === "substituted"
        ? `heard as "${match.heard ?? "?"}"`
        : "not heard";
  return (
    <>
      <span className={cls} title={title}>
        {match.target}
      </span>
      <span> </span>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] uppercase tracking-wider text-[var(--color-mute)]">{label}</span>
      <span className="font-mono text-sm tabular-nums">{value}</span>
    </div>
  );
}
