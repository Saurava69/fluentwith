// robots.txt — disallow authenticated areas, allow everything else.

import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL || "http://localhost:3001";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app/", "/account", "/onboarding", "/api/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
