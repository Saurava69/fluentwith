// /blog - index page listing all posts. Newest first. Each card links to
// the dynamic [slug] route below.
//
// SEO: this is a hub page so its job is internal-link distribution to the
// post pages. We use BlogPosting JSON-LD on the post pages themselves; the
// index gets a basic Blog WebPage schema.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { listPosts } from "@/lib/blog/posts";

export const metadata: Metadata = {
  title: "Blog - English Speaking Tips, Pronunciation, AI Practice",
  description:
    "Practical guides on practicing English speaking with AI, improving communication skills, pronunciation tips, and interview prep. Updated weekly.",
  alternates: { canonical: "https://fluentwith.com/blog" },
  openGraph: {
    title: "fluentwith Blog - English Speaking Tips & AI Practice",
    description:
      "Practical guides on English speaking, pronunciation, and AI conversation practice.",
    type: "website",
    url: "https://fluentwith.com/blog",
  },
};

// ISR: re-render the index hourly so newly-added posts surface fast.
// Same logic as the post pages - keep static-speed advantage, gain
// freshness without manual rebuilds.
export const revalidate = 3600;

export default function BlogIndexPage() {
  const posts = listPosts();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": "https://fluentwith.com/blog#blog",
    name: "fluentwith Blog",
    description:
      "Practical guides on practicing English speaking with AI, improving communication skills, and pronunciation.",
    url: "https://fluentwith.com/blog",
    blogPost: posts.map((p) => ({
      "@type": "BlogPosting",
      headline: p.title,
      datePublished: p.publishedAt,
      author: { "@type": "Organization", name: p.author },
      url: `https://fluentwith.com/blog/${p.slug}`,
    })),
  };

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-12 px-4 pb-16 pt-6 sm:gap-16 sm:px-6 sm:pt-10"
    >
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      <MarketingNav />

      <section className="flex flex-col items-center gap-4 pt-4 text-center sm:pt-8">
        <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
          The fluentwith Blog
        </h1>
        <p className="max-w-2xl text-base text-[var(--color-ink-2)]">
          Practical guides on practicing English speaking with AI, improving communication skills, pronunciation, and interview prep.
        </p>
      </section>

      <section className="flex flex-col gap-4">
        {posts.map((p) => (
          <Link
            key={p.slug}
            href={`/blog/${p.slug}`}
            className="group flex flex-col gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6 transition hover:border-[var(--color-ink)]"
          >
            <div className="flex items-center gap-3 text-xs text-[var(--color-mute)]">
              <time dateTime={p.publishedAt}>
                {new Date(p.publishedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
              </time>
              <span>·</span>
              <span>{p.readingTime}</span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-[var(--color-ink)] group-hover:underline sm:text-2xl">
              {p.title}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{p.description}</p>
            <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-[var(--color-ink)]">
              Read post <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </section>

      <SiteFooter />
    </main>
  );
}
