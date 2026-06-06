// Centralized client-side helpers for cookie/analytics consent.
//
// Storage: a single localStorage key on the user's device. We don't sync
// consent across devices - each browser asks once. Three states:
//
//   "accepted"  - user clicked Accept; analytics may load.
//   "rejected"  - user clicked Reject (or "essentials only"); analytics off.
//   absent      - user hasn't decided yet; banner shows. Treated as
//                 "rejected" for actual analytics gating, since GDPR/
//                 ePrivacy require positive opt-in.
//
// We do NOT load Google Analytics until consent === "accepted". The
// ConsentBanner exposes setConsent() so the same accept/reject logic
// powers both the banner and the dedicated /cookies page.

"use client";

export type ConsentValue = "accepted" | "rejected" | null;

const STORAGE_KEY = "fluentwith:cookie-consent";
const CHANGE_EVENT = "fluentwith:cookie-consent-changed";

/** Read the current consent state. SSR-safe: returns null on the server. */
export function getConsent(): ConsentValue {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(STORAGE_KEY);
  return v === "accepted" || v === "rejected" ? v : null;
}

/** Persist a new consent state and broadcast a same-tab event so other
 *  components (the GA loader, the banner, the cookies-page toggle) can
 *  react without a page reload. */
export function setConsent(value: "accepted" | "rejected"): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, value);
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
}

/** Subscribe to consent changes. Returns the unsubscribe function. */
export function onConsentChange(listener: (v: ConsentValue) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = (e: Event) => {
    const detail = (e as CustomEvent).detail as ConsentValue | undefined;
    listener(detail ?? getConsent());
  };
  window.addEventListener(CHANGE_EVENT, handler);
  // Also listen for storage events from other tabs.
  const storageHandler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener(getConsent());
  };
  window.addEventListener("storage", storageHandler);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
    window.removeEventListener("storage", storageHandler);
  };
}
