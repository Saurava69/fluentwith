// Options page.
//
// Three sections:
//   1. Personal access token - paste + Verify (calls /api/ext/whoami).
//   2. Behavior - autoshow toggle, Translate target language, theme.
//   3. Privacy - what leaves the device, link to README.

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

  return (
    <div className="fw-opt-wrap">
      <h1 className="fw-opt-h1">FluentWith - Options</h1>
      <p className="fw-opt-sub">Connect to your account, and tune how the lookup chip behaves.</p>

      {/* Section 1: Token */}
      <section className="fw-opt-card">
        <h2>Personal access token</h2>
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

      {/* Section 2: Behavior */}
      <section className="fw-opt-card">
        <h2>Behavior</h2>
        <label className="fw-opt-toggle">
          <input
            type="checkbox"
            checked={s.autoShowOnSelect}
            onChange={(e) => update({ autoShowOnSelect: e.target.checked })}
          />
          <span>Show the lookup chip immediately when I select text.</span>
        </label>

        <label className="fw-opt-toggle" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={s.enableYoutubeButton !== false}
            onChange={(e) => update({ enableYoutubeButton: e.target.checked })}
          />
          <span>Show the &ldquo;Practice&rdquo; button on YouTube watch pages.</span>
        </label>

        <label className="fw-opt-toggle" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={s.enableYoutubeCaptionLookup !== false}
            onChange={(e) => update({ enableYoutubeCaptionLookup: e.target.checked })}
          />
          <span>
            Click any word in a YouTube caption to look it up. The video pauses
            on click and saved words link back to the moment.
          </span>
        </label>

        <label className="fw-opt-toggle" style={{ marginTop: 8 }}>
          <input
            type="checkbox"
            checked={s.enableYoutubeCaptionTranslate !== false}
            onChange={(e) => update({ enableYoutubeCaptionTranslate: e.target.checked })}
          />
          <span>
            Show a small icon at the corner of YouTube captions. One click
            pauses the video and opens the caption in the Translate tab.
          </span>
        </label>

        <div style={{ marginTop: 12 }}>
          <label className="fw-opt-toggle" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <span>Translate to</span>
            <select
              className="fw-opt-select"
              value={s.targetLanguage}
              onChange={(e) => update({ targetLanguage: e.target.value })}
            >
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ marginTop: 12 }}>
          <label className="fw-opt-toggle" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <span>Pronunciation accent</span>
            <select
              className="fw-opt-select"
              value={s.pronunciationAccent}
              onChange={(e) => update({ pronunciationAccent: e.target.value as ExtSettings["pronunciationAccent"] })}
            >
              <option value="both">US + UK (both)</option>
              <option value="us">US only</option>
              <option value="uk">UK only</option>
            </select>
            <span style={{ fontSize: 12, color: "var(--fw-mute)", fontWeight: 400 }}>
              Controls which pronunciation badges appear on the Meaning tab. Words with only one accent in the dictionary render only the available badge regardless of this setting.
            </span>
          </label>
        </div>

        <label className="fw-opt-toggle" style={{ marginTop: 12 }}>
          <input
            type="checkbox"
            checked={s.showSimpleDefinition}
            onChange={(e) => update({ showSimpleDefinition: e.target.checked })}
          />
          <span>
            Show a <strong>Simple</strong> toggle when a shorter, less-complex definition is available.
          </span>
        </label>

        <label className="fw-opt-toggle" style={{ marginTop: 12, alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={s.autoSaveOnLookup}
            onChange={(e) => update({ autoSaveOnLookup: e.target.checked })}
            style={{ marginTop: 2 }}
          />
          <span>
            <strong>Auto-save words I look up.</strong>
            <span style={{ display: "block", fontSize: 12, color: "var(--fw-mute)", marginTop: 2, fontWeight: 400 }}>
              Every word you look up is saved to your deck automatically about a second later. Close the popover first if you looked up the wrong word — nothing saves until the delay elapses.
            </span>
          </span>
        </label>

        <div style={{ marginTop: 12 }}>
          <label className="fw-opt-toggle" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
            <span>Theme</span>
            <select
              className="fw-opt-select"
              value={s.theme}
              onChange={(e) => update({ theme: e.target.value as ExtSettings["theme"] })}
            >
              <option value="system">Match the page</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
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
