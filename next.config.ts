import type { NextConfig } from "next";

// ─── Security headers ─────────────────────────────────────────────────────
//
// Applied to every route via Next's `headers()` config. The CSP is tuned for
// what this app actually loads:
//   - 'self' for scripts/styles/fonts/images/media (we don't pull external JS)
//   - Google Fonts is allowed because layout.tsx loads them
//   - blob: for media because the recorder URL.createObjectURL's audio blobs
//     played back via the report's <audio> element
//   - 'unsafe-inline' for styles is required by Tailwind's runtime + React's
//     style attribute injection; CSP can't strict-block it without nonces and
//     Tailwind doesn't ship a nonced runtime today
//   - 'unsafe-eval' is added in DEVELOPMENT ONLY because Next.js's React Fast
//     Refresh runtime evaluates HMR code via `new Function(...)`. Production
//     builds don't need it and we don't ship it there.
//   - microphone=(self) is REQUIRED for the recording feature; tightening it
//     to () would break /app/practice and /app/reading entirely
//
// HSTS is set to 2 years + preload - only flip the preload flag when you've
// actually submitted to https://hstspreload.org. Keeping it set is harmless
// pre-submission; it just doesn't get picked up by browsers' built-in lists
// until you submit.
const isDev = process.env.NODE_ENV !== "production";

const SECURITY_HEADERS = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Cross-Origin-Opener-Policy: isolates this top-level browsing context
  // from popups it opens / opens it (defends against window.opener
  // manipulation and same-site Spectre). 'same-origin' is the strict
  // setting; safe here because we don't open popups that need to
  // postMessage back to us. (Auth.js OAuth flow uses a top-level
  // navigation, not a popup, so it isn't affected.) COEP is
  // intentionally NOT set — only needed if we use SharedArrayBuffer.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Google Analytics: gtag.js loads from googletagmanager.com.
      // YouTube IFrame Player API: react-youtube injects a <script> tag
      //   that loads <protocol>//www.youtube.com/iframe_api so the host
      //   page can drive the embedded player. The lib hardcodes the URL
      //   to match window.location.protocol, so on https://fluentwith.com
      //   it requests https://, but on http://localhost:3000 it requests
      //   http://. CSP requires exact-protocol match, so we whitelist
      //   http://www.youtube.com in dev only. s.ytimg.com hosts the
      //   actual widget JS (www-widgetapi.js) that iframe_api pulls in.
      // 'unsafe-eval' is dev-only (Next Fast Refresh).
      `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.youtube.com https://s.ytimg.com${isDev ? " 'unsafe-eval' http://www.youtube.com" : ""}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      // img-src — explicit allowlist instead of bare `https:`. Allowing
      // any HTTPS image origin means a future bug that lets attacker text
      // into <img src=...> turns into a data-exfiltration channel
      // (https://attacker.com/log?...). Concrete domains we actually
      // load images from:
      //   - 'self', data:                     local + Next/Image blur placeholders
      //   - *.googleusercontent.com           NextAuth Google profile photos
      //   - i.ytimg.com                       YouTube thumbnails (hqdefault, maxresdefault)
      //   - www.google-analytics.com          GA4 tracking pixel
      //   - www.googletagmanager.com          gtag.js loader
      "img-src 'self' data: https://*.googleusercontent.com https://i.ytimg.com https://www.google-analytics.com https://www.googletagmanager.com",
      "media-src 'self' blob:",
      // GA4 beacons go to *.google-analytics.com and *.analytics.google.com.
      // ws:/wss: are dev-only for Next HMR.
      `connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com${isDev ? " ws: wss:" : ""}`,
      // YouTube embedded player + the privacy-enhanced variant. Without
      // an explicit frame-src, default-src 'self' refuses the iframe and
      // the embed renders as a blank black box.
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Sentry's Node SDK pulls in OpenTelemetry instrumentations for Prisma,
  // Redis, Fastify, etc. We don't use any of those - telling webpack to leave
  // them external silences the "Critical dependency" warnings without losing
  // the error-capture functionality.
  //
  // wordpos + wordnet-db: our WordNet-backed distractor generator (used by
  // the SRS review page's question builder) imports wordpos via a
  // Function-constructor require trick (see src/lib/vocab/wordposLoader.ts)
  // specifically because webpack's CJS interop breaks wordpos's internal
  // self-reference. Keeping these packages external AND making sure the
  // runtime node_modules includes them (Next's file tracer can't see the
  // dynamic require) is the only way the review page's server component
  // survives on Vercel — otherwise it throws MODULE_NOT_FOUND inside a
  // Server Component which the client surfaces as React error #441.
  serverExternalPackages: [
    "@sentry/nextjs",
    "@sentry/node",
    "@opentelemetry/instrumentation",
    "@prisma/instrumentation",
    "require-in-the-middle",
    "pg-native",
    "wordpos",
    "wordnet-db",
    // wordpos's transitive runtime deps. Marking them external is
    // belt-and-suspenders — wordpos itself is already external, so
    // webpack doesn't descend into it, so it never tries to bundle
    // these. But flagging them keeps the config honest.
    "underscore",
    "commander",
  ],

  // Force Next's output-file-trace to include the wordpos + wordnet-db
  // packages (including the large index.* dictionary files the wordpos
  // constructor reads at runtime). Without these includes, Vercel's
  // Lambda ships without those files and the review page's server
  // component crashes with MODULE_NOT_FOUND → React #441 on the client.
  //
  // The `.json` globs cover the fast-index files our `build:wordpos-index`
  // script writes into node_modules/wordnet-db/dict/ at build time.
  outputFileTracingIncludes: {
    // wordpos has three runtime requires that Next's tracer can't see
    // because we load wordpos itself via `new Function("return require(x)")`
    // in wordposLoader.ts (necessary to dodge webpack's CJS-interop
    // mangling of wordpos's self-reference). Without an explicit
    // include, the tracer deploys the Lambda without wordpos AND its
    // transitive deps (underscore, commander, wordnet-db) and the
    // review page's Server Component throws MODULE_NOT_FOUND on cold
    // start, surfacing to the client as React error #441.
    //
    // Listed deps: wordpos → underscore, commander, wordnet-db.
    // See `npm view wordpos dependencies`. Keep this list in sync if
    // wordpos ever adds another runtime require.
    "/app/saved/review": [
      "./node_modules/wordpos/**/*",
      "./node_modules/wordnet-db/**/*",
      "./node_modules/underscore/**/*",
      "./node_modules/commander/**/*",
    ],
    // Vocab routes also reach into WordNet (via the dictionary fan-out
    // in src/lib/vocab/dictionary.ts). Same trace-include fix applies.
    "/api/vocab/lookup": [
      "./node_modules/wordpos/**/*",
      "./node_modules/wordnet-db/**/*",
      "./node_modules/underscore/**/*",
      "./node_modules/commander/**/*",
    ],
    "/api/ext/lookup": [
      "./node_modules/wordpos/**/*",
      "./node_modules/wordnet-db/**/*",
      "./node_modules/underscore/**/*",
      "./node_modules/commander/**/*",
    ],
  },

  async headers() {
    return [
      {
        // Apply the security baseline to every URL on the site.
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
      {
        // Belt-and-braces: every authenticated /api/me/* response is
        // user-specific and must never be cached by intermediaries (CDN,
        // reverse proxy, browser shared cache). Routes are dynamic by
        // default so nothing is cached today, but adding a CDN later
        // shouldn't risk leaking one user's data to another.
        source: "/api/me/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" },
          { key: "Pragma", value: "no-cache" },
        ],
      },
    ];
  },

  // Canonical-host redirect.
  //
  // Vercel exposes every project at its `.vercel.app` subdomain in
  // addition to the custom domain. Without action, both serve identical
  // HTML and Google indexes both, splitting authority and risking the
  // "duplicate content" penalty. The fix is a 308 redirect from the
  // production .vercel.app host to the canonical custom domain,
  // preserving the path so /blog/foo redirects to fluentwith.com/blog/foo.
  //
  // We MATCH ON HOST so this only fires for the production .vercel.app
  // alias - preview deploys (which have hashes in their hostnames like
  // fluentwith-three-git-feature-x-yourteam.vercel.app) keep working
  // unredirected so you can QA branches before merging.
  //
  // 308 (Permanent Redirect) preserves the HTTP method - a POST to the
  // .vercel.app URL doesn't get demoted to GET. Use 308 for SEO so
  // Google passes link equity to the canonical URL.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "fluentwith-three.vercel.app",
          },
        ],
        destination: "https://fluentwith.com/:path*",
        permanent: true,
      },
    ];
  },

  experimental: {
    // Streaming SSE responses don't need any flag, but keep the option here
    // for future static-asset optimisations.
  },
};

export default nextConfig;
