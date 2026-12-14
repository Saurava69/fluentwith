// Service worker entry. CRXJS picks this up via manifest.background.
//
// MV3 SWs sleep aggressively; we don't keep state in module-scope beyond
// short-lived fetch caches because Chrome can wake/kill us between calls.
// All persistent state lives in chrome.storage.local.

import "./router";

/** Base URL for the FluentWith webapp. The default matches the shipped
 *  production host; a dev build (vite --mode development) rewrites
 *  manifest.json to use localhost and can additionally override via
 *  `chrome.storage.local.apiBaseOverride`. For the install/uninstall
 *  URLs we hardcode the prod host — those surfaces are user-facing and
 *  only make sense on the real site. */
const WEBAPP_BASE = "https://fluentwith.com";

/** Extension version, read from the manifest. Attached to the uninstall
 *  URL so /goodbye's survey submission can record which version the
 *  user was on when they left. */
const EXTENSION_VERSION = chrome.runtime.getManifest().version;

// Set the uninstall URL exactly once per SW wake. Chrome opens this page
// in a new tab when the user uninstalls the extension. We attach the
// extension version as a query param so the anonymous survey endpoint
// can correlate feedback by release without storing any user identity.
//
// setUninstallURL is idempotent and safe to call repeatedly; we call it
// at top-level (not just from onInstalled) so a user who was on an older
// build without this call still gets the URL registered the first time
// 1.1 SW wakes.
try {
  void chrome.runtime.setUninstallURL(
    `${WEBAPP_BASE}/goodbye?v=${encodeURIComponent(EXTENSION_VERSION)}`,
  );
} catch {
  // Older Chrome builds or unexpected runtime contexts — fail silently.
  // The survey is a nice-to-have, not a correctness guarantee.
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    // Mark this as a fresh install so the Options page can render its
    // "welcome, here's how to use FluentWith" hero on first open. The
    // page clears the flag once the user has acknowledged it.
    void chrome.storage.local.set({ justInstalled: true });

    // Open the options page so users can paste their token without
    // going looking.
    void chrome.runtime.openOptionsPage().catch(() => {
      // Silently swallow — the popup also exposes a link.
    });
  }
});
