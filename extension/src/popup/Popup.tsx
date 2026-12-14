// Toolbar-action popup.
//
// Job: show the user whether they're connected, give a quick glance
// at what they've been saving, and route them to the two next actions
// (Options for setup, FluentWith webapp for review). The chip itself
// works on any page whether this popup is open or not — the popup is
// signage, not a required entry point.

import { useEffect, useState } from "react";
import { getRecentSaves, getSettings, getWhoamiCache } from "@/lib/storage";
import type { RecentSave, ExtSettings, WhoamiCache } from "@/lib/types";
import { resolveSafeApiBase } from "@/lib/api";

export function Popup() {
  const [settings, setSettings] = useState<ExtSettings | null>(null);
  const [recents, setRecents] = useState<RecentSave[]>([]);
  const [who, setWho] = useState<WhoamiCache | null>(null);

  useEffect(() => {
    void Promise.all([getSettings(), getRecentSaves(), getWhoamiCache()]).then(
      ([s, r, w]) => {
        setSettings(s);
        setRecents(r);
        setWho(w);
      },
    );
  }, []);

  function openOptions() {
    chrome.runtime.openOptionsPage();
  }

  function openUrl(path: string) {
    // resolveSafeApiBase strips a poisoned override (anything other than
    // https://… or http://localhost). Without this, a chrome.tabs.create
    // call would happily open `javascript:` / `http://evil.com`.
    const base = resolveSafeApiBase(settings?.apiBaseOverride);
    chrome.tabs.create({ url: `${base}${path}` });
  }

  if (!settings) {
    return <div className="fw-pop"><div className="fw-pop-empty">Loading…</div></div>;
  }

  const hasToken = !!settings.token;
  const connectedName = who?.name || who?.email || (hasToken ? "Signed in" : "Not connected");

  return (
    <div className="fw-pop">
      <header className="fw-pop-header">
        <img
          className="fw-pop-mark"
          src={chrome.runtime.getURL("icons/48.png")}
          alt=""
          aria-hidden="true"
        />
        <div className="fw-pop-identity">
          <span className="fw-pop-brand">FluentWith</span>
          <span className={"fw-pop-conn" + (hasToken ? " fw-pop-conn--on" : "")}>
            <span className="fw-pop-conn-dot" aria-hidden="true" />
            <span className="fw-pop-conn-text">{connectedName}</span>
          </span>
        </div>
      </header>

      {!hasToken && (
        <div className="fw-pop-banner">
          <div className="fw-pop-banner-text">
            <strong>Sign in to save words.</strong>
            <span>Lookups work either way; your deck needs an account.</span>
          </div>
          <button className="fw-pop-banner-btn" onClick={openOptions}>Set up</button>
        </div>
      )}

      {hasToken && (
        <div className="fw-pop-section fw-pop-cta-row">
          <button
            className="fw-pop-stat-btn"
            onClick={() => openUrl("/app/saved")}
            disabled={recents.length === 0}
          >
            <span className="fw-pop-stat-value">{recents.length}</span>
            <span className="fw-pop-stat-label">recent saves</span>
          </button>
          <button
            className="fw-pop-stat-btn"
            onClick={() => openUrl("/app/saved/review")}
          >
            <span className="fw-pop-stat-value">↗</span>
            <span className="fw-pop-stat-label">review on web</span>
          </button>
        </div>
      )}

      <div className="fw-pop-section">
        <div className="fw-pop-section-header">
          <h2>Recently saved</h2>
          {recents.length > 0 && (
            <button
              className="fw-pop-section-link"
              onClick={() => openUrl("/app/saved")}
            >
              See all
            </button>
          )}
        </div>
        {recents.length === 0 ? (
          <p className="fw-pop-empty-prose">
            Select any word on a webpage, then click the coral chip. Your saves land here.
          </p>
        ) : (
          <ul className="fw-pop-recents">
            {recents.slice(0, 6).map((r) => (
              <li key={r.id} className="fw-pop-recent">
                <button
                  className="fw-pop-recent-btn"
                  onClick={() => r.sourceUrl && chrome.tabs.create({ url: r.sourceUrl })}
                  disabled={!r.sourceUrl}
                  title={r.sourceUrl ? `Open ${r.sourceUrl}` : undefined}
                >
                  <span className="fw-pop-recent-surface">{r.surface}</span>
                  <span className="fw-pop-recent-meta">
                    {r.kind === "word" ? "Word" : "Sentence"} · {timeAgo(r.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="fw-pop-footer">
        <button className="fw-pop-btn" onClick={openOptions}>Settings</button>
        <button
          className="fw-pop-btn primary"
          onClick={() => openUrl("/app/saved")}
        >
          Open FluentWith →
        </button>
      </footer>
    </div>
  );
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}
