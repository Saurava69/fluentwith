"use client";

// Client island for the account settings form. Was previously the entire
// /account/page.tsx but got split out so the parent can be a server
// component that runs requireAuth (the layout no longer does that - see
// /account/layout.tsx for why).

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Puzzle, Trash2 } from "lucide-react";
import { PageTitle } from "@/components/nav/PageTitle";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";

export function AccountSettings() {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirm, setConfirm] = useState("");

  async function onDelete() {
    if (confirm.toLowerCase() !== "delete") return;
    setDeleting(true);
    try {
      const res = await fetch("/api/me", { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      setDeleted(true);
      // Force a reload so the session cookie is gone and middleware bounces.
      setTimeout(() => router.replace("/"), 1500);
    } catch (e) {
      console.error(e);
      setDeleting(false);
    }
  }

  if (deleted) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Account scheduled for deletion.</h1>
        <p className="text-sm text-[var(--color-ink-2)]">
          You can restore it by signing in within 30 days. After that we hard-delete everything.
          Redirecting…
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Account" />

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Browser extension
          </h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            Select any word or sentence on a webpage and save it straight into your FluentWith
            account. Generate a token here to connect the extension.
          </p>
          <div>
            <Link
              href="/account/extension"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-2 text-sm font-medium hover:bg-[var(--color-line)]"
            >
              <Puzzle className="h-4 w-4" /> Manage extension tokens
            </Link>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Export your data
          </h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            Download a JSON file with every session, message, mistake, drill, attempt, goal, and snapshot
            we have for you.
          </p>
          <div>
            <a
              href="/api/me/export"
              className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-2 text-sm font-medium hover:bg-[var(--color-line)]"
            >
              <Download className="h-4 w-4" /> Download my data
            </a>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-bad)]">
            Delete account
          </h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            This marks your account for deletion. Your sessions, messages, mistakes, drills, and snapshots
            are hard-deleted within 30 days. <strong>You can change your mind</strong> by signing in again
            within those 30 days - we&apos;ll show you a restore screen.
          </p>
          <p className="text-sm text-[var(--color-ink-2)]">
            Type <code className="rounded bg-[var(--color-paper-2)] px-1 py-0.5 font-mono text-xs">delete</code>{" "}
            to confirm.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="delete"
              disabled={deleting}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-bad)] focus:outline-none disabled:opacity-50"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={onDelete}
              disabled={confirm.toLowerCase() !== "delete" || deleting}
            >
              <Trash2 className="h-4 w-4" /> {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </div>
        </CardBody>
      </Card>
    </main>
  );
}
