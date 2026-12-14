// Typed wrappers around chrome.storage.local.
//
// We use storage.local (not .sync) so the access token never syncs across
// devices through Chrome's account-bound sync. If a user wants the same
// extension on two machines, they generate two tokens.
//
// Extension-context-invalidated handling:
//
// When the user reloads or updates the extension while a content script
// is still running on a long-lived tab (e.g. a Wikipedia tab they opened
// an hour ago), the content-script JS keeps running but its bridge to
// the extension's service worker is severed. Any chrome.* call on the
// content side throws "Extension context invalidated" — and because
// most call sites use `void someChromeCall()` or fire-and-forget, the
// rejection lands as an uncaught Promise error in the page's console.
//
// `chrome.runtime.id` becomes `undefined` once the context is dead, so
// we use it as the canonical liveness probe: any wrapper checks it
// before touching chrome.* and throws a typed error the caller can
// recognise. The popover catches this error and surfaces a toast
// asking the user to reload the tab, which re-injects a fresh content
// script.

import {
  DEFAULT_SETTINGS,
  type ExtSettings,
  type RecentSave,
  type WhoamiCache,
} from "./types";

const SETTINGS_KEY = "settings";
const RECENTS_KEY = "recentSaves";
const WHOAMI_KEY = "whoami";
const TUTORIAL_KEY = "tutorialSeen";
const FIRST_SAVE_NUDGE_KEY = "firstSaveNudgeShown";
const RECENTS_CAP = 20;

/**
 * Thrown by any chrome.* wrapper when the content script's bridge to
 * the extension has been severed (extension reloaded / updated /
 * disabled while this tab was open). Callers should catch this
 * specifically and prompt the user to reload, rather than treating it
 * as a generic failure.
 */
export class ExtensionContextInvalidatedError extends Error {
  constructor() {
    super("Extension context invalidated — please reload this tab.");
    this.name = "ExtensionContextInvalidatedError";
  }
}

/**
 * True iff the content script can still reach the extension. After a
 * reload/update, `chrome.runtime.id` becomes undefined; we use that as
 * the liveness probe. Cheap (no async), safe to call before any
 * chrome.* method.
 */
export function isExtensionContextValid(): boolean {
  try {
    return typeof chrome !== "undefined"
      && !!chrome.runtime
      && !!chrome.runtime.id;
  } catch {
    // Some Chrome versions throw when accessing runtime.id post-invalidation.
    return false;
  }
}

/**
 * Wrap any chrome.* read so a dead context resolves to a fallback
 * instead of throwing.
 *
 * Reads (getSettings, getRecentSaves, getWhoamiCache) are called
 * fire-and-forget from many places (boot paths, storage.onChanged
 * listeners, popup mounts). Throwing into those un-catchable call
 * sites surfaces as `Uncaught (in promise) ExtensionContextInvalidated`
 * in the page console, which is noisy and confusing — the liveness
 * poll in content/index.tsx will tear down our React tree within 2s
 * anyway, so the read's return value is irrelevant once the context
 * is dead.
 *
 * Returning the fallback (typically `{}` or `[]`) makes those calls
 * resolve cleanly. Subsequent operations against the fallback
 * (e.g. `(...).filter(...)`) are no-ops.
 */
async function safeRead<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  if (!isExtensionContextValid()) return fallback;
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Extension context invalidated")) return fallback;
    throw err;
  }
}

/**
 * Wrap any chrome.* write so a dead context throws a recognisable
 * typed error.
 *
 * Writes (setSettings, prependRecentSave, setWhoamiCache) are always
 * called from a user-initiated path — language picker, swap, save
 * action, options-page form. The caller WANTS to know if the write
 * failed so it can toast a "reload this tab" prompt rather than
 * silently dropping the change. The Popover's `persistSettingsChange`
 * helper catches this and shows the prompt.
 */
async function safeWrite<T>(fn: () => Promise<T>): Promise<T> {
  if (!isExtensionContextValid()) throw new ExtensionContextInvalidatedError();
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Extension context invalidated")) {
      throw new ExtensionContextInvalidatedError();
    }
    throw err;
  }
}

export async function getSettings(): Promise<ExtSettings> {
  const got = await safeRead(() => chrome.storage.local.get(SETTINGS_KEY), {} as Record<string, unknown>);
  const stored = got[SETTINGS_KEY] as Partial<ExtSettings> & Record<string, unknown> | undefined;
  // Field renames need a one-shot copy from the old key to the new one
  // so existing users keep their preference. Each migration runs idempotent:
  // if the new key is already set, leave it; otherwise copy the old value.
  //
  //   enableYoutubeCaptionExplain → enableYoutubeCaptionTranslate
  //     The YouTube caption icon used to open the Explain (LLM) tab;
  //     after the Explain tab was removed it now opens Translate.
  //     Dropping the old key silently on every call keeps storage tidy.
  if (stored && Object.prototype.hasOwnProperty.call(stored, "enableYoutubeCaptionExplain")) {
    if (!Object.prototype.hasOwnProperty.call(stored, "enableYoutubeCaptionTranslate")) {
      stored.enableYoutubeCaptionTranslate = stored.enableYoutubeCaptionExplain as boolean;
    }
    delete stored.enableYoutubeCaptionExplain;
    // Write the migrated form back so the next read doesn't re-migrate
    // (and so users see the new key in chrome.storage inspectors).
    await safeWrite(() => chrome.storage.local.set({ [SETTINGS_KEY]: stored })).catch(() => {
      // Non-fatal: the merge over DEFAULT_SETTINGS below still uses the
      // migrated value for this session; we'll retry on next read.
    });
  }
  // Merge over defaults so adding a field doesn't break old installs.
  return { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
}

export async function setSettings(patch: Partial<ExtSettings>): Promise<ExtSettings> {
  const next = { ...(await getSettings()), ...patch };
  await safeWrite(() => chrome.storage.local.set({ [SETTINGS_KEY]: next }));
  return next;
}

export async function getRecentSaves(): Promise<RecentSave[]> {
  const got = await safeRead(() => chrome.storage.local.get(RECENTS_KEY), {} as Record<string, unknown>);
  return (got[RECENTS_KEY] as RecentSave[] | undefined) ?? [];
}

export async function prependRecentSave(item: RecentSave): Promise<RecentSave[]> {
  const cur = await getRecentSaves();
  // Dedup by id (re-saves of the same item shouldn't pile up).
  const filtered = cur.filter((r) => r.id !== item.id);
  const next = [item, ...filtered].slice(0, RECENTS_CAP);
  await safeWrite(() => chrome.storage.local.set({ [RECENTS_KEY]: next }));
  return next;
}

export async function getWhoamiCache(): Promise<WhoamiCache | null> {
  const got = await safeRead(() => chrome.storage.local.get(WHOAMI_KEY), {} as Record<string, unknown>);
  return (got[WHOAMI_KEY] as WhoamiCache | null | undefined) ?? null;
}

export async function setWhoamiCache(cache: WhoamiCache | null): Promise<void> {
  await safeWrite(() => chrome.storage.local.set({ [WHOAMI_KEY]: cache }));
}

/** Whether the user has completed (or dismissed) the first-use
 *  tutorial. The tutorial fires inside the Popover on the FIRST
 *  successful word lookup after install, not on install itself — many
 *  users install the extension and don't come back for days, so
 *  tying it to install-time guarantees the tutorial fires into an
 *  empty context. Lookup-time means they're actually using it.
 *
 *  Stored as a boolean. The key may be absent on fresh installs
 *  (returns false). Once set to true it stays set across extension
 *  updates. Users who want to see it again can clear
 *  chrome.storage.local manually or we add a "show onboarding again"
 *  button to Options later. */
export async function hasSeenTutorial(): Promise<boolean> {
  const got = await safeRead(() => chrome.storage.local.get(TUTORIAL_KEY), {} as Record<string, unknown>);
  return got[TUTORIAL_KEY] === true;
}

export async function markTutorialSeen(): Promise<void> {
  await safeWrite(() => chrome.storage.local.set({ [TUTORIAL_KEY]: true })).catch(() => {
    // Non-fatal — worst case the tutorial fires again next time.
  });
}

/** Whether the "congrats on your first save" nudge has already been
 *  shown. Distinct from the tutorial: the tutorial fires on the first
 *  lookup (so the user knows HOW to look up); this nudge fires on the
 *  first save (so the user knows that saved words become flashcards
 *  and that the Review tab is where they come back). One-shot — once
 *  the user dismisses it we never show it again, even if they clear
 *  their saved items. */
export async function hasSeenFirstSaveNudge(): Promise<boolean> {
  const got = await safeRead(() => chrome.storage.local.get(FIRST_SAVE_NUDGE_KEY), {} as Record<string, unknown>);
  return got[FIRST_SAVE_NUDGE_KEY] === true;
}

export async function markFirstSaveNudgeShown(): Promise<void> {
  await safeWrite(() => chrome.storage.local.set({ [FIRST_SAVE_NUDGE_KEY]: true })).catch(() => {
    // Non-fatal — worst case the nudge fires again next time.
  });
}
