"use client";

// Google Analytics 4 loader, consent-gated.
//
// Renders nothing (and injects no scripts) when:
//   - NEXT_PUBLIC_GA_MEASUREMENT_ID is not set (e.g., local dev)
//   - The user hasn't accepted analytics on the consent banner
//
// When both conditions are met, we inject the gtag.js script + a small
// init snippet. We listen for consent changes so toggling "Accept" on
// /cookies takes effect on the next page load (we don't try to inject GA
// mid-session because GA's own initialization assumes it ran on document
// load — best to require a navigation).
//
// CSP note: gtag.js is loaded from www.googletagmanager.com and beacons
// to www.google-analytics.com. Both domains are added to script-src and
// connect-src in next.config.ts.
//
// Configuration choices:
//   - anonymize_ip: true — strips the last octet before storage
//   - allow_google_signals: false — disables ad personalization features
//   - allow_ad_personalization_signals: false — same idea, belt-and-braces

import Script from "next/script";
import { useEffect, useState } from "react";
import { getConsent, onConsentChange } from "@/lib/consent";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

export function Analytics() {
  const [consent, setConsent] = useState<"accepted" | "rejected" | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setConsent(getConsent());
    setHydrated(true);
    return onConsentChange((v) => setConsent(v));
  }, []);

  // Gate on env config + consent + hydration. SSR returns nothing so the
  // server-rendered HTML never includes GA — the client decides on mount.
  if (!hydrated) return null;
  if (!GA_ID) return null;
  if (consent !== "accepted") return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_ID}', {
            anonymize_ip: true,
            allow_google_signals: false,
            allow_ad_personalization_signals: false,
          });
        `}
      </Script>
    </>
  );
}
