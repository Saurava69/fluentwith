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
      "img-src 'self' data: https: https://www.google-analytics.com https://www.googletagmanager.com",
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
  serverExternalPackages: [
    "@sentry/nextjs",
    "@sentry/node",
    "@opentelemetry/instrumentation",
    "@prisma/instrumentation",
    "require-in-the-middle",
    "pg-native",
  ],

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
