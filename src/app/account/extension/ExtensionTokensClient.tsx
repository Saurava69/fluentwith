"use client";

// Client island for /account/extension.
//
// Three states it juggles:
//   1. List of existing (active) tokens, server-rendered initially.
//   2. Newly-generated raw token - shown ONCE, dismissable, never sent
//      to the server again. Lives in component state, gone on refresh.
//   3. Per-row "Revoke" pending state to disable double-clicks.
//
// We deliberately don't optimistic-update the list when revoking; the
// server action's revalidatePath handles re-render. The UI shows a brief
// "revoking…" spinner instead.

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, ArrowUpRight, Copy, Check, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { PageTitle } from "@/components/nav/PageTitle";
import { storeHref, storeIsExternal } from "@/lib/extension/storeUrl";
import { createTokenAction, revokeTokenAction, type CreateTokenState } from "./actions";

interface TokenRow {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface Props {
  initialTokens: TokenRow[];
}

export function ExtensionTokensClient({ initialTokens }: Props) {
  const [label, setLabel] = useState("");
  const [creating, startCreating] = useTransition();
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [, startRevoking] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState<{ raw: string; label: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function onCreate() {
    if (!label.trim()) return;
    setError(null);
    startCreating(async () => {
      const res: CreateTokenState = await createTokenAction(label.trim());
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setJustCreated({ raw: res.token.raw, label: res.token.label });
      setLabel("");
    });
  }

  function onRevoke(id: string) {
    setRevokingId(id);
    startRevoking(async () => {
      await revokeTokenAction(id);
      setRevokingId(null);
    });
  }

  async function copyToken() {
    if (!justCreated) return;
    try {
      await navigator.clipboard.writeText(justCreated.raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be denied in some contexts; the field is selectable
      // anyway, so failure here is non-fatal.
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Browser extension" kicker="Account" />

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Connect the extension
          </h2>
          {/* Three-step onboarding. Step 1 links out to the Chrome
              Web Store (external when NEXT_PUBLIC_CHROME_STORE_URL is
              set; falls back to the /extension marketing page when
              unset, which itself shows a "launching soon" pill — the
              misconfigured-deploy safety net). */}
          <ol className="flex flex-col gap-2 text-sm text-[var(--color-ink-2)]">
            <li className="flex gap-2">
              <span className="font-mono text-xs text-[var(--color-mute)]">1.</span>
              <span>
                {storeIsExternal() ? (
                  <a
                    href={storeHref()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline decoration-[var(--color-mute)] underline-offset-4 hover:text-[var(--color-ink)] hover:decoration-[var(--color-ink)]"
                  >
                    Install the FluentWith extension from the Chrome Web Store
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <Link
                    href={storeHref()}
                    className="underline decoration-[var(--color-mute)] underline-offset-4 hover:text-[var(--color-ink)] hover:decoration-[var(--color-ink)]"
                  >
                    Install the FluentWith extension
                  </Link>
                )}
                .
              </span>
            </li>
            <li className="flex gap-2">
              <span className="font-mono text-xs text-[var(--color-mute)]">2.</span>
              <span>Generate a token below.</span>
            </li>
            <li className="flex gap-2">
              <span className="font-mono text-xs text-[var(--color-mute)]">3.</span>
              <span>Paste it into the extension&apos;s Options page.</span>
            </li>
          </ol>
          <p className="text-sm text-[var(--color-ink-2)]">
            The extension lets you select any word or sentence on a webpage and save it to your
            account &mdash; the same saved-items list you use during video practice. Lookups work
            without an account; saving requires this token.
          </p>
        </CardBody>
      </Card>

      {/* New-token-just-created banner. Disappears when dismissed; raw value
          is NEVER recoverable after that. */}
      {justCreated && (
        <Card>
          <CardBody className="flex flex-col gap-3 pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-coral)]">
                Copy your token now
              </h2>
              <button
                onClick={() => setJustCreated(null)}
                aria-label="Dismiss"
                className="rounded-full p-1 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--color-ink-2)]">
              This is the only time we&apos;ll show it. Paste it into the FluentWith extension&apos;s
              Options page. If you lose it, revoke this entry and generate a new one.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 font-mono text-xs">
              <code className="flex-1 select-all break-all">{justCreated.raw}</code>
              <Button variant="ghost" size="sm" onClick={copyToken} aria-label="Copy token">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Generate a new token
          </h2>
          <p className="text-sm text-[var(--color-ink-2)]">
            Give it a label so you can recognize it later (e.g. &ldquo;Chrome on MacBook&rdquo;).
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Chrome on MacBook"
              maxLength={60}
              disabled={creating}
              className="flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-coral)] focus:outline-none disabled:opacity-50"
            />
            <Button
              variant="primary"
              size="sm"
              onClick={onCreate}
              disabled={!label.trim() || creating}
            >
              <Plus className="h-4 w-4" /> {creating ? "Generating…" : "Generate"}
            </Button>
          </div>
          {error && <p className="text-sm text-[var(--color-bad)]">{error}</p>}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="flex flex-col gap-3 pt-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Active tokens
          </h2>
          {initialTokens.length === 0 ? (
            <p className="text-sm text-[var(--color-ink-2)]">
              No active tokens. Generate one above to enable the extension.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--color-line)]">
              {initialTokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{t.label}</span>
                    <span className="text-xs text-[var(--color-mute)]">
                      Created <LocalDate iso={t.createdAt} />
                      {t.lastUsedAt
                        ? <> · last used <LocalDateTime iso={t.lastUsedAt} /></>
                        : " · never used"}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRevoke(t.id)}
                    disabled={revokingId === t.id}
                    aria-label={`Revoke ${t.label}`}
                    className="text-[var(--color-bad)] hover:bg-[var(--color-bad)]/10"
                  >
                    <Trash2 className="h-4 w-4" />
                    {revokingId === t.id ? "Revoking…" : "Revoke"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </main>
  );
}

// ─── Hydration-safe date renderers ─────────────────────────────────────
//
// `toLocaleDateString` and `toLocaleString` use the runtime's locale +
// timezone, so the server (UTC) and the client (user's zone) produce
// different strings - which makes React throw a hydration mismatch
// when the values diverge. We render an ISO-derived placeholder for
// the SSR pass and the very first client render, then swap to the
// user's locale string on the second render (after useEffect fires).
//
// The placeholder uses YYYY-MM-DD (UTC) for LocalDate and a UTC
// "yyyy-mm-dd HH:MM" for LocalDateTime - both deterministic from the
// ISO string alone.

function isoDatePlaceholder(iso: string): string {
  return iso.slice(0, 10);
}
function isoDateTimePlaceholder(iso: string): string {
  // "2026-06-08T16:13:10.000Z" -> "2026-06-08 16:13"
  return iso.slice(0, 10) + " " + iso.slice(11, 16);
}

function LocalDate({ iso }: { iso: string }) {
  const [text, setText] = useState(() => isoDatePlaceholder(iso));
  useEffect(() => {
    setText(new Date(iso).toLocaleDateString());
  }, [iso]);
  return <>{text}</>;
}

function LocalDateTime({ iso }: { iso: string }) {
  const [text, setText] = useState(() => isoDateTimePlaceholder(iso));
  useEffect(() => {
    setText(new Date(iso).toLocaleString());
  }, [iso]);
  return <>{text}</>;
}
