// /app/reading - picker for the curated passage library.
//
// Auth-gated by the parent /app layout. Shows level + topic chips at the top
// and a grid of passage cards. Tapping a card creates a practice_session
// with mode='reading' and routes to /app/reading/[sessionId] which runs the
// teleprompter.

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  READING_LEVELS,
  READING_TOPICS,
  countPassageWords,
  type ReadingLevel,
  type ReadingPassage,
  type ReadingTopic,
} from "@/lib/reading/passages";

export default function ReadingPickerPage() {
  const router = useRouter();
  const [level, setLevel] = useState<ReadingLevel | null>(null);
  const [topic, setTopic] = useState<ReadingTopic | null>(null);
  const [passages, setPassages] = useState<ReadingPassage[] | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (level) params.set("level", level);
    if (topic) params.set("topic", topic);
    void fetch(`/api/reading/passages?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setPassages(d.passages ?? []))
      .catch(() => setPassages([]));
  }, [level, topic]);

  async function startPassage(passage: ReadingPassage) {
    if (starting) return;
    setStarting(passage.id);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "reading",
          difficulty: passage.level,
        }),
      });
      if (!res.ok) throw new Error(`Couldn't start session (${res.status})`);
      const { id } = await res.json();
      router.push(`/app/reading/${id}?passage=${encodeURIComponent(passage.id)}`);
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
        <h1 className="text-base font-semibold tracking-tight">Reading aloud</h1>
        <span className="w-12" />
      </header>

      <section className="flex flex-col gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Level
        </span>
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={level === null} onClick={() => setLevel(null)}>All</FilterChip>
          {READING_LEVELS.map((l) => (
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
        <div className="flex flex-wrap gap-1.5">
          <FilterChip active={topic === null} onClick={() => setTopic(null)}>All</FilterChip>
          {READING_TOPICS.map((t) => (
            <FilterChip key={t.id} active={topic === t.id} onClick={() => setTopic(t.id)}>
              {t.label}
            </FilterChip>
          ))}
        </div>
      </section>

      {passages === null ? (
        <p className="text-sm text-[var(--color-mute)]">Loading…</p>
      ) : passages.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--color-mute)]">
            <p>Nothing matches those filters.</p>
            <button
              onClick={() => {
                setLevel(null);
                setTopic(null);
              }}
              className="text-[var(--color-ink)] underline"
            >
              Clear filters
            </button>
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {passages.map((p) => {
            const words = countPassageWords(p.text);
            const seconds = Math.round((words / p.targetWpm) * 60);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => startPassage(p)}
                disabled={starting !== null}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="flex items-center gap-2">
                  <Badge tone="coral">{p.level}</Badge>
                  <Badge>{p.topic}</Badge>
                </div>
                <h3 className="text-base font-semibold tracking-tight">{p.title}</h3>
                <p className="text-sm leading-snug text-[var(--color-mute)]">
                  {p.text.split("\n").join(" ").slice(0, 110)}…
                </p>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-[var(--color-mute)]">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> ~{seconds}s</span>
                  <span>·</span>
                  <span>{words} words</span>
                  <span>·</span>
                  <span>{p.targetWpm} wpm</span>
                </div>
                {starting === p.id && (
                  <span className="text-xs text-[var(--color-coral)]">Starting…</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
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
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${active
          ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
          : "bg-[var(--color-paper-2)] border border-[var(--color-line)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
        }`}
    >
      {children}
    </button>
  );
}
