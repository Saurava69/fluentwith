// Sitemap - generated server-side at request time. Lists public routes.
// Authenticated /app routes are excluded by design (no SEO benefit, may
// surface user-only content if indexed).
//
// Priority guide (Google treats it as a hint, not a ranking signal):
//   1.0 - homepage
//   0.8 - primary landing pages (mode-specific keyword targets)
//   0.6 - blog index + posts
//   0.7 - help / how it works
//   0.3 - legal pages

import type { MetadataRoute } from "next";
import { listPosts } from "@/lib/blog/posts";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL || "http://localhost:3001";
  const now = new Date();

  // Generate one entry per blog post so Google discovers new posts the
  // moment they ship - no manual sitemap edits needed.
  const blogPosts = listPosts().map((p) => ({
    url: `${base}/blog/${p.slug}`,
    lastModified: new Date(p.updatedAt ?? p.publishedAt),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    // Mode-specific landing pages. Each targets a dedicated keyword
    // cluster from the SEMrush research.
    { url: `${base}/practice/interview-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/business-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/english-pronunciation`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/video-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/casual-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/travel-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/networking-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/english-debate`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/practice/storytelling-english`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    // Browser extension landing — separate from /practice/* because the
    // CTA points to the Chrome Web Store, not into /app. Same priority
    // band: it's a primary keyword target, not a secondary page.
    { url: `${base}/extension`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    ...blogPosts,
    { url: `${base}/help`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/cookies`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/login`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
  ];
}
