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

  useEffect(() => {
    void getSettings().then(setS);
  }, []);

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
            checked={s.enableYoutubeButton !== false}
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
          otherwise. Look-up and Translate go directly from your browser to the dictionary /
          translation service &mdash; we never see them. Explain runs entirely on your device via
          Chrome&apos;s on-device AI.
        </p>
        <p>
          The <strong>Save</strong> action is the only call that touches our servers. It sends the
          selected text, the surrounding sentence, the page URL, and the page title to your
          FluentWith account. Nothing else.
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
