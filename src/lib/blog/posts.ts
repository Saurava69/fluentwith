// Blog post registry. New posts are added here as imports - no DB, no
// CMS, no MDX pipeline. Each post is a TypeScript module exporting a
// `BlogPost` object. Keep it boring: when the post count gets unwieldy
// (50+) we can swap to MDX, but for the first 10–20 this is fine and
// gives type-safety + tree-shakable imports.

import { post1 } from "./posts/practice-english-speaking-with-ai";
import { post2 } from "./posts/improve-english-communication-skills";

export interface BlogPost {
  /** URL slug under /blog/. Must match the file name and the export. */
  slug: string;
  /** <title> tag - front-load the target keyword. */
  title: string;
  /** Meta description (155-160 chars optimal). */
  description: string;
  /** Author display name. */
  author: string;
  /** ISO date string (YYYY-MM-DD). */
  publishedAt: string;
  /** Optional ISO date for the last edit. Drives "lastModified" in JSON-LD. */
  updatedAt?: string;
  /** Read-time estimate, e.g. "8 min read". */
  readingTime: string;
  /** Hero / OG image relative to /public. Optional but recommended for share previews. */
  ogImage?: string;
  /** Primary keyword (used for keyword density checks at write-time). */
  primaryKeyword: string;
  /** Comma-separated long-tail variants for the keywords meta tag. */
  keywords: string[];
  /** Ordered content blocks - rendered in sequence by the post page. */
  body: BlogBlock[];
  /** 2-4 related-post slugs for the "Read next" footer. */
  related?: string[];
}

export type BlogBlock =
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "quote"; text: string; cite?: string }
  | { type: "callout"; tone: "tip" | "note" | "warn"; text: string };

export const POSTS: BlogPost[] = [post1, post2];

/** Lookup helper used by the dynamic [slug] route. */
export function getPost(slug: string): BlogPost | null {
  return POSTS.find((p) => p.slug === slug) ?? null;
}

/** Newest-first list for the index page. */
export function listPosts(): BlogPost[] {
  return [...POSTS].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0,
  );
}
