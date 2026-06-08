// Content script: floating "Practice" button on YouTube watch pages.
//
// YouTube is a SPA: navigating between videos doesn't trigger a full
// page load, so we observe both `popstate` and a custom `yt-navigate-finish`
// event (YT's internal nav signal) plus a fallback URL poll. Each time
// the URL changes, we re-derive the videoId from `?v=` and update the
// button's href.
//
// We mount in our own Shadow DOM so YouTube's CSS can't bleed into the
// button's styling. Distinct from src/content/index.tsx, which handles
// the selection-lookup chip; that one runs on every page, this one only
// on youtube.com/watch.
//
// Disable toggle: the user can turn this off via Options →
// "Show Practice button on YouTube". When disabled we tear the host
// down. We also listen on chrome.storage.onChanged so toggling in
// Options takes effect on open YouTube tabs without a reload.

import themeCss from "../content/theme.css?inline";
import { getSettings } from "@/lib/storage";
import type { ExtSettings } from "@/lib/types";

const HOST_ID = "fluentwith-yt-button-host";
const ENV_BASE = (import.meta.env.VITE_FLUENTWITH_API_BASE as string | undefined) || "https://fluentwith.com";

interface Mount {
  host: HTMLDivElement;
  shadow: ShadowRoot;
  link: HTMLAnchorElement;
}

function mount(): Mount {
  // Idempotent - dev rebuilds re-inject this module, and we don't want
  // duplicate buttons.
  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement("div");
  host.id = HOST_ID;
  // Fixed-position floating button above bottom-right. z-index well below
  // YouTube's modal layer so we don't cover dialogs.
  host.style.cssText =
    "all: initial; position: fixed; bottom: 88px; right: 16px; z-index: 9000; pointer-events: none;";
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = themeCss + `
    .fw-yt-btn {
      pointer-events: auto;
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      /* Brand gradient — matches the chip + popup + extension icon. */
      background: linear-gradient(135deg, var(--fw-brand-from), var(--fw-brand-to));
      color: var(--fw-brand-ink);
      text-decoration: none;
      border: none;
      border-radius: 999px;
      font-family: var(--fw-font);
      font-size: 13px;
      line-height: 1;
      font-weight: 600;
      letter-spacing: 0.01em;
      white-space: nowrap;
      box-shadow: var(--fw-shadow);
      transition: transform 0.12s ease, box-shadow 0.12s ease, filter 0.12s ease;
      user-select: none;
    }
    .fw-yt-btn > * { flex-shrink: 0; }
    .fw-yt-btn:hover { transform: translateY(-1px); filter: brightness(1.06); }
    .fw-yt-btn[hidden] { display: none; }
    .fw-yt-btn-mark {
      width: 18px; height: 18px; display: grid; place-items: center;
      background: rgba(255,255,255,0.2); border-radius: 5px;
      font-weight: 800; font-size: 11px;
    }
    .fw-yt-btn-mark--img {
      background: transparent;
      border-radius: 50%;
      object-fit: contain;
      display: block;
    }
  `;
  shadow.appendChild(style);

  const link = document.createElement("a");
  link.className = "fw-yt-btn";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.hidden = true;
  // Build the label via createElement to avoid innerHTML. The string is
  // static (no user input) so this isn't an XSS fix; it's hygiene —
  // some Web Store reviewers reject any innerHTML even when safe, and
  // the createElement path is identical in cost.
  // Use the actual extension icon (loaded via chrome.runtime.getURL)
  // so the YouTube button matches the toolbar / chip / popup mark.
  const mark = document.createElement("img");
  mark.className = "fw-yt-btn-mark fw-yt-btn-mark--img";
  mark.src = chrome.runtime.getURL("icons/32.png");
  mark.alt = "";
  mark.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.textContent = "Practice";
  link.append(mark, label);
  shadow.appendChild(link);

  return { host, shadow, link };
}

function getYoutubeId(): string | null {
  if (location.hostname !== "www.youtube.com" && location.hostname !== "m.youtube.com") return null;
  if (location.pathname !== "/watch") return null;
  const v = new URLSearchParams(location.search).get("v");
  if (!v || !/^[A-Za-z0-9_-]{11}$/.test(v)) return null;
  return v;
}

function refresh(m: Mount) {
  const id = getYoutubeId();
  if (!id) {
    m.link.hidden = true;
    return;
  }
  const base = ENV_BASE.replace(/\/+$/, "");
  m.link.href = `${base}/app/video?yt=${id}`;
  m.link.hidden = false;
}

function boot() {
  let m: Mount | null = null;

  function attach() {
    if (m) return;
    m = mount();
    refresh(m);
    let lastHref = location.href;
    function maybeRefresh() {
      if (m && location.href !== lastHref) {
        lastHref = location.href;
        refresh(m);
      }
    }
    window.addEventListener("yt-navigate-finish", () => m && refresh(m));
    window.addEventListener("popstate", maybeRefresh);
    setInterval(maybeRefresh, 800);
  }

  function detach() {
    if (!m) return;
    document.getElementById(HOST_ID)?.remove();
    m = null;
  }

  // Initial decision based on saved setting. Default true preserves
  // the prior behavior for users on a fresh install.
  void getSettings().then((s) => {
    if (s.enableYoutubeButton !== false) attach();
  });

  // Live-update when the user toggles the setting from Options.
  // Re-mount or tear down on the spot — no reload needed.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    const next = changes.settings.newValue as Partial<ExtSettings> | undefined;
    if (!next) return;
    if (next.enableYoutubeButton === false) detach();
    else if (next.enableYoutubeButton === true) attach();
  });
}

boot();
