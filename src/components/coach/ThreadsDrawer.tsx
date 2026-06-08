// Threads drawer — slide-in left panel listing the user's chats.
//
// Hosted by CoachClient and toggled from the hamburger in CoachHeader.
// Mirrors the Claude/ChatGPT pattern: a `+ New chat` button, a search
// box, and a date-grouped list of past threads. Each row supports
// rename + delete via a kebab menu that opens an inline editor.
//
// Visual: backdrop dim + 320px panel (mobile: 80vw). Reuses the same
// modal mechanics as src/components/nav/MoreSheet.tsx (esc-to-close,
// body-scroll-lock, click-backdrop-to-dismiss).

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MoreVertical, Plus, Trash2, Pencil, X, Check } from "lucide-react";

export interface ThreadSummary {
  id: string;
  title: string | null;
  /** ISO timestamp from the server (createdAt). */
  startedAt: string;
  /** ISO timestamp of the most recent message. Null for empty threads. */
  lastMessageAt: string | null;
  /** First ~120 chars of the last message in the thread. Null when empty. */
  preview: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  threads: ThreadSummary[];
  activeThreadId: string;
  onNewThread: () => void;
  onSelectThread: (id: string) => void;
  onRenameThread: (id: string, newTitle: string) => Promise<void>;
  onDeleteThread: (id: string) => Promise<void>;
}

export function ThreadsDrawer({
  open,
  onClose,
  threads,
  activeThreadId,
  onNewThread,
  onSelectThread,
  onRenameThread,
  onDeleteThread,
}: Props) {
  const [search, setSearch] = useState("");
  const [openMenuFor, setOpenMenuFor] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Esc-to-close + body scroll lock — same pattern as MoreSheet.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (renamingId) {
          setRenamingId(null);
        } else if (openMenuFor) {
          setOpenMenuFor(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose, renamingId, openMenuFor]);

  // Reset transient state on close.
  useEffect(() => {
    if (!open) {
      setSearch("");
      setOpenMenuFor(null);
      setRenamingId(null);
    }
  }, [open]);

  // Focus the rename input when entering rename mode.
  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  // Filter + group threads by recency for the visible list.
  const groups = useMemo(() => groupThreads(threads, search), [threads, search]);

  if (!open) return null;

  function startRename(t: ThreadSummary) {
    setOpenMenuFor(null);
    setRenamingId(t.id);
    setRenameDraft(t.title ?? t.preview?.slice(0, 60) ?? "");
  }

  async function commitRename(id: string) {
    const next = renameDraft.trim();
    setRenamingId(null);
    if (!next) return;
    await onRenameThread(id, next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Coach conversations"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--color-ink)]/30 backdrop-blur-sm"
      />

      {/* Panel */}
      <div
        className="relative ml-0 flex h-full w-[80vw] max-w-[320px] flex-col border-r border-[var(--color-line)] bg-[var(--color-paper)] shadow-2xl"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))" }}
      >
        {/* Header row */}
        <div className="flex items-center justify-between px-4 pb-3">
          <span className="text-sm font-semibold tracking-tight text-[var(--color-ink)]">
            Conversations
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversations"
            className="grid h-8 w-8 place-items-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* + New chat */}
        <div className="px-4">
          <button
            type="button"
            onClick={onNewThread}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-coral)] px-3 py-2.5 text-sm font-medium text-white shadow-sm transition hover:opacity-95"
          >
            <Plus size={16} strokeWidth={2.25} />
            New chat
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pt-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations…"
            className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-mute)] outline-none focus:border-[var(--color-ink-2)]"
          />
        </div>

        {/* Grouped list */}
        <div className="mt-2 flex-1 overflow-y-auto px-2 pb-4">
          {threads.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-[var(--color-mute)]">
              No conversations yet. Start one above.
            </p>
          ) : groups.every((g) => g.items.length === 0) ? (
            <p className="px-2 py-8 text-center text-sm text-[var(--color-mute)]">
              No matches.
            </p>
          ) : (
            groups.map((group) => group.items.length > 0 && (
              <div key={group.label} className="mt-2">
                <div className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-[var(--color-mute)]">
                  {group.label}
                </div>
                <ul className="flex flex-col">
                  {group.items.map((t) => {
                    const isActive = t.id === activeThreadId;
                    const isRenaming = renamingId === t.id;
                    const displayTitle = t.title ?? (t.preview ? t.preview.slice(0, 40) : "New chat");
                    return (
                      <li key={t.id} className="relative">
                        <div
                          className={`group flex items-start gap-2 rounded-lg px-2 py-2 transition ${
                            isActive
                              ? "bg-[var(--color-paper-2)]"
                              : "hover:bg-[var(--color-paper-2)]"
                          }`}
                        >
                          {/* Coach-accent stripe on the active row. */}
                          {isActive && (
                            <span
                              aria-hidden
                              className="mt-1 h-9 w-[2px] shrink-0 rounded-full"
                              style={{ backgroundColor: "var(--coach-accent)" }}
                            />
                          )}
                          {!isActive && <span className="mt-1 h-9 w-[2px] shrink-0" />}

                          <div className="flex min-w-0 flex-1 flex-col">
                            {isRenaming ? (
                              <div className="flex items-center gap-1">
                                <input
                                  ref={renameInputRef}
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") void commitRename(t.id);
                                    if (e.key === "Escape") setRenamingId(null);
                                  }}
                                  maxLength={80}
                                  className="min-w-0 flex-1 rounded-md border border-[var(--color-ink-2)] bg-[var(--color-paper)] px-2 py-1 text-sm text-[var(--color-ink)] outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => void commitRename(t.id)}
                                  aria-label="Save title"
                                  className="grid h-7 w-7 place-items-center rounded-full text-[var(--color-good)] hover:bg-[var(--color-paper)]"
                                >
                                  <Check size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingId(null)}
                                  aria-label="Cancel"
                                  className="grid h-7 w-7 place-items-center rounded-full text-[var(--color-mute)] hover:bg-[var(--color-paper)]"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectThread(t.id)}
                                className="flex flex-col items-start gap-0.5 text-left"
                              >
                                <span className={`line-clamp-1 text-sm ${isActive ? "font-semibold text-[var(--color-ink)]" : "text-[var(--color-ink)]"}`}>
                                  {displayTitle}
                                </span>
                                {t.preview && t.preview !== displayTitle && (
                                  <span className="line-clamp-1 text-xs text-[var(--color-mute)]">
                                    {t.preview}
                                  </span>
                                )}
                                <span className="text-[10px] uppercase tracking-wide text-[var(--color-mute)]">
                                  {formatRelative(t.lastMessageAt ?? t.startedAt)}
                                </span>
                              </button>
                            )}
                          </div>

                          {!isRenaming && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuFor(openMenuFor === t.id ? null : t.id);
                              }}
                              aria-label="Conversation actions"
                              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--color-mute)] opacity-0 transition group-hover:opacity-100 hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
                            >
                              <MoreVertical size={14} strokeWidth={1.75} />
                            </button>
                          )}
                        </div>

                        {openMenuFor === t.id && (
                          <div
                            className="absolute right-2 top-12 z-10 w-36 rounded-lg border border-[var(--color-line)] bg-[var(--color-paper)] p-1 shadow-lg"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => startRename(t)}
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]"
                            >
                              <Pencil size={14} strokeWidth={1.75} />
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuFor(null);
                                void onDeleteThread(t.id);
                              }}
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-[var(--color-coral)] hover:bg-[var(--color-paper-2)]"
                            >
                              <Trash2 size={14} strokeWidth={1.75} />
                              Delete
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Date grouping ──────────────────────────────────────────────────────────

interface Group {
  label: string;
  items: ThreadSummary[];
}

function groupThreads(threads: ThreadSummary[], search: string): Group[] {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? threads.filter((t) =>
        (t.title?.toLowerCase().includes(q) ?? false)
        || (t.preview?.toLowerCase().includes(q) ?? false),
      )
    : threads;

  const now = Date.now();
  const today: ThreadSummary[] = [];
  const yesterday: ThreadSummary[] = [];
  const week: ThreadSummary[] = [];
  const earlier: ThreadSummary[] = [];

  for (const t of filtered) {
    const stamp = t.lastMessageAt ?? t.startedAt;
    const ms = now - new Date(stamp).getTime();
    if (ms < 86_400_000) today.push(t);
    else if (ms < 2 * 86_400_000) yesterday.push(t);
    else if (ms < 7 * 86_400_000) week.push(t);
    else earlier.push(t);
  }

  return [
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "This week", items: week },
    { label: "Earlier", items: earlier },
  ];
}

function formatRelative(iso: string): string {
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  const days = Math.floor(ms / 86_400_000);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString();
}
