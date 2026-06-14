"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, History as HistoryIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { ScoreGrid } from "@/components/report/ScoreGrid";
import { AnnotatedTranscript } from "@/components/report/AnnotatedTranscript";
import { VocabUpgrades } from "@/components/report/VocabUpgrades";
import { FillerBreakdown } from "@/components/report/FillerBreakdown";
import { PacingChart } from "@/components/report/PacingChart";
import { getMode, type Difficulty, type ModeId } from "@/lib/modes";
import { AnalysisReportSchema, type AnalysisReport } from "@/lib/schemas/analysis";
import { useTabAttention, type TabAttentionState } from "@/hooks/useTabAttention";

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

type Status = "loading" | "analyzing" | "ready" | "error" | "missing" | "skipped";

interface ServerSession {
  id: string;
  mode: ModeId;
  difficulty: Difficulty;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  analysisStatus: "pending" | "running" | "ready" | "failed" | "skipped";
}

interface ServerMessage {
  role: "user" | "assistant";
  content: string;
  startedAt: number;
  endedAt: number;
  position: number;
}

export default function ReportPage({ params }: PageProps) {
  const { sessionId } = use(params);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<ServerSession | null>(null);
  const [messages, setMessages] = useState<ServerMessage[]>([]);
  const [report, setReport] = useState<AnalysisReport | null>(null);

  // Tab-attention: when the user tabs away while we're polling, flash
  // the title + favicon so they notice the report's done. Map our
  // page status to the hook's tri-state. Only "analyzing" pulses;
  // "ready" shows a static checkmark until they come back.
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
      const res = await fetch(`/api/me/sessions/${sessionId}`);
      if (res.status === 404) {
        setStatus("missing");
        return;
      }
      if (!res.ok) throw new Error(`Failed to load session (${res.status})`);
      const data = await res.json();
      setRecord(data.session);
      setMessages(data.messages);

      if (data.report) {
        setReport(data.report);
        setStatus("ready");
        return;
      }

      // Report not yet ready. Server kicked off analyze on session-end; poll.
      if (data.session.analysisStatus === "failed") {
        setStatus("error");
        setError("Analysis failed on the server. Click Retry.");
        return;
      }
      if (data.session.analysisStatus === "skipped") {
        setStatus("skipped");
        setError("Session was too short for a meaningful report.");
        return;
      }
      // Pending or running - poll every 2s.
      setStatus("analyzing");
      pollUntilReady();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  async function pollUntilReady() {
    // 60 retries × 2s = ~2 min budget. The Sonnet call inside Inngest
    // can legitimately take that long on long sessions with a schema
    // repair retry. Earlier this was 30 retries (60s budget) which was
    // enough when analyze ran inline on Vercel; not enough now that
    // it runs in Inngest where the heaviest path is realistic.
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await fetch(`/api/me/sessions/${sessionId}`);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.report) {
          const validated = AnalysisReportSchema.safeParse(data.report);
          if (validated.success) {
            setReport(validated.data);
            setStatus("ready");
            return;
          }
        }
        if (data.session.analysisStatus === "failed") {
          setStatus("error");
          setError("Analysis failed on the server. Click Retry.");
          return;
        }
        if (data.session.analysisStatus === "skipped") {
          setStatus("skipped");
          setError("Session was too short for a meaningful report.");
          return;
        }
      } catch {
        // keep polling
      }
    }
    setStatus("error");
    setError("Analysis is taking longer than expected. Click Retry.");
  }

  async function runAnalyze() {
    if (!record) return;
    setStatus("analyzing");
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/analyze`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const msg =
          [body.error, body.detail].filter(Boolean).join(" - ") || `Analyze failed (${res.status})`;
        throw new Error(msg);
      }
      // Server has updated the row + persisted the report; reload.
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  if (status === "loading") {
    return (
      <Centered>
        <p className="text-sm text-[var(--color-mute)]">Loading session…</p>
      </Centered>
    );
  }
  if (status === "missing") {
    return (
      <Centered>
        <p className="text-base">That session isn&apos;t saved on this device.</p>
        <Link href="/" className="mt-4 underline">
          Back home
        </Link>
      </Centered>
    );
  }

  const mode = record ? getMode(record.mode) : undefined;

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/"
          aria-label="Home"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Home</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:flex-initial sm:justify-start">
          {mode && <Badge tone="coral" className="max-w-[12ch] truncate sm:max-w-none">{mode.label}</Badge>}
          {record && <Badge className="hidden sm:inline-flex">{record.difficulty}</Badge>}
        </div>
        <Link
          href="/app/history"
          aria-label="History"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-line)]"
        >
          <HistoryIcon className="h-4 w-4" />
          <span className="hidden sm:inline">History</span>
        </Link>
      </header>

      {status === "analyzing" && (
        <>
          <Card>
            <CardBody className="flex flex-col gap-1.5 pt-5">
              <div className="flex items-center gap-3">
                <div className="h-2 w-2 animate-pulse rounded-full bg-[var(--color-coral)]" />
                <span className="text-sm text-[var(--color-ink-2)]">
                  Analyzing your conversation… usually 20–60 seconds, longer for very long sessions.
                </span>
              </div>
              <p className="ml-5 text-xs text-[var(--color-mute)]">
                Feel free to leave this page - we&apos;ll keep working in the background. The report
                will be waiting in your <Link href="/app/history" className="underline">history</Link>{" "}
                when it&apos;s ready.
              </p>
            </CardBody>
          </Card>
          {/* Skeleton placeholders so the page doesn't feel empty during the wait. */}
          <div className="flex flex-col items-center gap-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:p-6">
            <div className="h-32 w-32 animate-pulse rounded-full bg-[var(--color-paper-2)]" />
            <div className="grid w-full grid-cols-3 gap-3 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  <div className="h-16 w-16 animate-pulse rounded-full bg-[var(--color-paper-2)]" />
                  <div className="h-2 w-12 animate-pulse rounded bg-[var(--color-paper-2)]" />
                </div>
              ))}
            </div>
          </div>
          <Card>
            <CardBody className="flex flex-col gap-2 pt-5">
              <div className="h-3 w-20 animate-pulse rounded bg-[var(--color-paper-2)]" />
              <div className="h-3 w-full animate-pulse rounded bg-[var(--color-paper-2)]" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-[var(--color-paper-2)]" />
            </CardBody>
          </Card>
        </>
      )}

      {status === "skipped" && record && (
        <Card>
          <CardBody className="flex flex-col gap-3 pt-5">
            <div className="text-sm font-medium">Session was too short for a meaningful report.</div>
            {error && <div className="text-xs text-[var(--color-mute)]">{error}</div>}
            <div className="flex gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-1.5 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
              >
                Start a new session
              </Link>
              <Button variant="secondary" size="sm" onClick={() => runAnalyze()}>
                <RefreshCw className="h-3.5 w-3.5" /> Try analyze anyway
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {status === "error" && record && (
        <Card>
          <CardBody className="flex flex-col gap-3 pt-5">
            <div className="text-sm text-[var(--color-bad)]">Couldn&apos;t generate the report.</div>
            {error && <div className="text-xs text-[var(--color-mute)]">{error}</div>}
            <div>
              <Button variant="primary" size="sm" onClick={() => runAnalyze()}>
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {status === "ready" && report && record && (
        <>
          <ScoreGrid scores={report.scores} />

          <Card>
            <CardBody className="flex flex-col gap-2 pt-5">
              <div className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
                Overall
              </div>
              <p className="text-base leading-relaxed text-[var(--color-ink)]">{report.overall}</p>
            </CardBody>
          </Card>

          <Tabs defaultValue="strengths" className="flex flex-col gap-4">
            <TabsList>
              <TabsTrigger value="strengths">Strengths & Improvements</TabsTrigger>
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
              <TabsTrigger value="vocab">Vocab upgrades</TabsTrigger>
              <TabsTrigger value="fillers">Fillers</TabsTrigger>
              <TabsTrigger value="pacing">Pacing</TabsTrigger>
            </TabsList>

            <TabsContent value="strengths">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardBody className="flex flex-col gap-3 pt-5">
                    <div className="text-xs font-medium uppercase tracking-wider text-[var(--color-good)]">
                      Strengths
                    </div>
                    <ul className="flex flex-col gap-2">
                      {report.strengths.map((s, i) => (
                        <li key={i} className="rounded-xl bg-[color-mix(in_oklab,var(--color-good),var(--color-paper)_88%)] px-3 py-2 text-sm text-[var(--color-good)]">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
                <Card>
                  <CardBody className="flex flex-col gap-3 pt-5">
                    <div className="text-xs font-medium uppercase tracking-wider text-[var(--color-coral)]">
                      Work on
                    </div>
                    <ul className="flex flex-col gap-2">
                      {report.improvements.map((s, i) => (
                        <li key={i} className="rounded-xl bg-[var(--color-coral-soft)] px-3 py-2 text-sm">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="transcript">
              <AnnotatedTranscript
                turns={messages.map((m) => ({
                  role: m.role,
                  content: m.content,
                  startedAt: m.startedAt,
                  endedAt: m.endedAt,
                }))}
                annotations={report.annotatedTurns}
              />
            </TabsContent>

            <TabsContent value="vocab">
              <VocabUpgrades upgrades={report.vocabUpgrades} />
            </TabsContent>

            <TabsContent value="fillers">
              <FillerBreakdown data={report.fillerBreakdown} />
            </TabsContent>

            <TabsContent value="pacing">
              <PacingChart data={report.pacing} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="m-auto flex min-h-dvh flex-col items-center justify-center gap-2 px-6 text-center">{children}</div>;
}
