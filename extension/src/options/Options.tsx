// Options page.
//
// Four sections, each in its own card:
//   1. Account        — token paste + verify. Status badge beside H1.
//   2. Lookup         — chip autoshow, pronunciation, simple def, auto-save.
//   3. YouTube        — three per-feature toggles.
//   4. Appearance     — theme.
//   (Privacy copy lives at the bottom as a card too.)

import { useEffect, useState } from "react";
import { getSettings, setSettings, setWhoamiCache } from "@/lib/storage";
import type { ExtSettings } from "@/lib/types";
import { whoami, FluentwithApiError, resolveSafeApiBase } from "@/lib/api";
import { LANGS } from "@/lib/languages";

export function Options() {
  const [s, setS] = useState<ExtSettings | null>(null);
  const [verifyState, setVerifyState] = useState<
    | { kind: "idle" }
    | { kind: "verifying" }
    | { kind: "ok"; email: string }
    | { kind: "err"; message: string }
  >({ kind: "idle" });
  // Welcome banner: shown once after a fresh install. The SW's
  // onInstalled handler sets chrome.storage.local.justInstalled=true;
  // we read it on mount and clear it when the user dismisses the
  // banner. If chrome.storage is unreachable (e.g. the options page
  // is opened in a weird context) we default to hidden rather than
  // showing it to returning users on every mount.
  const [justInstalled, setJustInstalled] = useState<boolean>(false);

  useEffect(() => {
    void getSettings().then(setS);
    chrome.storage.local.get(["justInstalled"], (r) => {
      if (r?.justInstalled === true) setJustInstalled(true);
    });
  }, []);

  function dismissWelcome() {
    setJustInstalled(false);
    void chrome.storage.local.remove("justInstalled");
  }

  async function update(patch: Partial<ExtSettings>) {
    if (!s) return;
    const next = await setSettings(patch);
    setS(next);
  }

  async function onVerify() {
    if (!s?.token) return;
    setVerifyState({ kind: "verifying" });
    try {
      const r = await whoami(s.token);
      await setWhoamiCache({
        email: r.email,
        name: r.name,
        mymemoryDe: r.mymemoryDe,
        checkedAt: Date.now(),
      });
      setVerifyState({ kind: "ok", email: r.email });
    } catch (err) {
      const msg = err instanceof FluentwithApiError
        ? `${err.status}: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
      setVerifyState({ kind: "err", message: msg });
    }
  }

  if (!s) return <div className="fw-opt-wrap">Loading…</div>;

  // Always go through resolveSafeApiBase so an apiBaseOverride that smuggled
  // a `javascript:` / `data:` / non-loopback `http:` value into storage can
  // never end up as the href of an <a> rendered on this extension page.
  const safeBase = resolveSafeApiBase(s.apiBaseOverride);
  const tokensUrl = `${safeBase}/account/extension`;
  const privacyUrl = `${safeBase}/privacy`;
  const connectedBadge = !!s.token;

  return (
    <div className="fw-opt-wrap">
      <div className="fw-opt-hero">
        <div>
          <h1 className="fw-opt-h1">Settings</h1>
          <p className="fw-opt-sub">Shape how FluentWith works on every page.</p>
        </div>
        <span className={"fw-opt-conn-pill" + (connectedBadge ? " fw-opt-conn-pill--on" : "")}>
          <span className="fw-opt-conn-dot" aria-hidden="true" />
          {connectedBadge ? "Connected" : "Not connected"}
        </span>
      </div>

      {justInstalled && (
        <section className="fw-opt-welcome" aria-label="Welcome">
          <div className="fw-opt-welcome-head">
            <h2 className="fw-opt-welcome-title">Welcome to FluentWith</h2>
            <button
              type="button"
              className="fw-opt-welcome-dismiss"
              onClick={dismissWelcome}
              aria-label="Dismiss welcome message"
            >
              ×
            </button>
          </div>
          <p className="fw-opt-welcome-body">
            You&apos;re all set. Here&apos;s what to try next:
          </p>
          <ol className="fw-opt-welcome-steps">
            <li>
              Open any article or YouTube video and <strong>select a word or sentence</strong>.
              A small icon appears next to your selection — click it.
            </li>
            <li>
              Choose <strong>Meaning</strong> for a definition with US/UK pronunciation audio,
              or <strong>Translate</strong> for your native language.
            </li>
            <li>
              Click <strong>Save</strong> to add the word to your vocabulary library. Daily
              review shows up in the popover&apos;s <strong>Review</strong> tab.
            </li>
          </ol>
          <div className="fw-opt-welcome-cta">
            <a
              className="fw-opt-welcome-link"
              href={`${safeBase}/extension/guide`}
              target="_blank"
              rel="noopener"
            >
              Open the full guide →
            </a>
            <span className="fw-opt-welcome-hint">
              Scroll down to connect your account and unlock Save + Review.
            </span>
          </div>
        </section>
      )}

      {/* Section 1: Account */}
      <section className="fw-opt-card">
        <h2>Account</h2>
        <p>
          Tokens are generated on{" "}
          <a className="fw-opt-link" href={tokensUrl} target="_blank" rel="noopener">
            {tokensUrl}
          </a>
          . Paste yours here to enable saving. Lookups work without one.
        </p>
        <div className="fw-opt-row">
          <input
            type="password"
            className="fw-opt-input"
            placeholder="flw_…"
            value={s.token}
            onChange={(e) => update({ token: e.target.value.trim() })}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            className="fw-opt-btn"
            onClick={onVerify}
            disabled={!s.token || verifyState.kind === "verifying"}
          >
            {verifyState.kind === "verifying" ? "Verifying…" : "Verify"}
          </button>
        </div>
        <div style={{ marginTop: 8 }}>
          {verifyState.kind === "ok" && (
            <span className="fw-opt-status-ok">✓ Signed in as {verifyState.email}</span>
          )}
          {verifyState.kind === "err" && (
            <span className="fw-opt-status-err">✗ {verifyState.message}</span>
          )}
        </div>
      </section>

      {/* Section 2: Lookup */}
      <section className="fw-opt-card">
        <h2>Lookup</h2>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.autoShowOnSelect}
            onChange={(e) => update({ autoShowOnSelect: e.target.checked })}
          />
          <span>Show the lookup chip immediately when I select text.</span>
        </label>

        <div className="fw-opt-field">
          <label className="fw-opt-field-label" htmlFor="opt-lang">Translate to</label>
          <select
            id="opt-lang"
            className="fw-opt-select"
            value={s.targetLanguage}
            onChange={(e) => update({ targetLanguage: e.target.value })}
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </div>

        <div className="fw-opt-field">
          <label className="fw-opt-field-label" htmlFor="opt-accent">Pronunciation accent</label>
          <select
            id="opt-accent"
            className="fw-opt-select"
            value={s.pronunciationAccent}
            onChange={(e) => update({ pronunciationAccent: e.target.value as ExtSettings["pronunciationAccent"] })}
          >
            <option value="both">US + UK (both)</option>
            <option value="us">US only</option>
            <option value="uk">UK only</option>
          </select>
          <p className="fw-opt-field-hint">
            Words with only one accent in the dictionary render only that badge regardless of this setting.
          </p>
        </div>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.showSimpleDefinition}
            onChange={(e) => update({ showSimpleDefinition: e.target.checked })}
          />
          <span>
            Show a <strong>Simple</strong> toggle when a shorter, less-complex definition is available.
          </span>
        </label>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.autoSaveOnLookup}
            onChange={(e) => update({ autoSaveOnLookup: e.target.checked })}
          />
          <span>
            <strong>Auto-save words I look up.</strong>
            <span className="fw-opt-toggle-hint">
              Every word is saved to your deck about a second after you look it up. Close the popover first if the selection was wrong — nothing saves until the delay elapses.
            </span>
          </span>
        </label>
      </section>

      {/* Section 3: YouTube */}
      <section className="fw-opt-card">
        <h2>YouTube</h2>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.enableYoutubeButton === true}
            onChange={(e) => update({ enableYoutubeButton: e.target.checked })}
          />
          <span>Show the &ldquo;Practice&rdquo; button on YouTube watch pages.</span>
        </label>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.enableYoutubeCaptionLookup !== false}
            onChange={(e) => update({ enableYoutubeCaptionLookup: e.target.checked })}
          />
          <span>
            Click any word in a YouTube caption to look it up. The video pauses on click and saved words link back to the moment.
          </span>
        </label>

        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.enableYoutubeCaptionTranslate !== false}
            onChange={(e) => update({ enableYoutubeCaptionTranslate: e.target.checked })}
          />
          <span>
            Show a small icon at the corner of YouTube captions. One click pauses the video and opens the caption in the Translate tab.
          </span>
        </label>
      </section>

      {/* Section 4: Appearance */}
      <section className="fw-opt-card">
        <h2>Appearance</h2>
        <div className="fw-opt-field">
          <label className="fw-opt-field-label" htmlFor="opt-theme">Theme</label>
          <select
            id="opt-theme"
            className="fw-opt-select"
            value={s.theme}
            onChange={(e) => update({ theme: e.target.value as ExtSettings["theme"] })}
          >
            <option value="system">Match the page</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </section>

      {/* Section 3: Privacy */}
      <section className="fw-opt-card">
        <h2>Privacy</h2>
        <p>
          The extension only does anything when you select text. It does not read page content
          otherwise. Translate goes directly from your browser to MyMemory. The public Look-up
          path goes directly to the Free Dictionary API. We never see either call.
        </p>
        <p>
          When you&apos;re signed into FluentWith, three actions talk to our server: <strong>Save</strong>{" "}
          (sends your selection, the surrounding sentence, page URL, and page title),{" "}
          <strong>Review</strong> (fetches cards due today and submits your grade), and the{" "}
          server-enhanced Look-up (richer synonyms and phrase support, same selected text as the
          public lookup). When you&apos;re signed out, only Translate and the public Look-up run,
          and nothing touches our server.
        </p>
        <p>
          Your access token is stored in <code>chrome.storage.local</code> on this device only
          (not synced via Chrome Sync). Revoke it any time at{" "}
          <a className="fw-opt-link" href={tokensUrl} target="_blank" rel="noopener">
            /account/extension
          </a>
          . No analytics. No tracking. No remote code.
        </p>
        <p style={{ marginBottom: 0 }}>
          Full policy:{" "}
          <a
            className="fw-opt-link"
            href={privacyUrl}
            target="_blank"
            rel="noopener"
          >
            fluentwith.com/privacy
          </a>
          .
        </p>
      </section>
    </div>
  );
}
