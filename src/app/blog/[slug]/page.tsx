// /blog/[slug] - dynamic post page. Looks up the slug in the post
// registry; 404s if not found. Uses generateStaticParams so Next can
// pre-render every post at build time.
//
// SEO: each post emits BlogPosting JSON-LD with author, dates, and
// keywords. Per-post canonical URLs.
//
// ISR: `revalidate` set to 1 hour. Posts stay statically cached at the
// CDN edge for fast TTFB (Core Web Vitals → ranking signal), but the
// next request after the hour mark triggers a background regeneration.
// Net effect: you can edit a post and ship it with `git push` (no
// redeploy of the whole app) and within an hour it's live globally with
// no manual cache bust. Best of both static-speed and dynamic-freshness.
//
// `dynamicParams: true` means slugs not in generateStaticParams() (e.g.
// a post added after build) are rendered on first request and cached.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { BlogBody } from "@/components/blog/BlogBody";
import { POSTS, getPost } from "@/lib/blog/posts";

export const revalidate = 3600;
export const dynamicParams = true;

interface Params {
  slug: string;
}

interface Props {
  params: Promise<Params>;
}

export async function generateStaticParams(): Promise<Params[]> {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) return { title: "Post not found" };
  const url = `https://fluentwith.com/blog/${post.slug}`;
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: url },
    openGraph: {
      title: post.title,
      description: post.description,
      type: "article",
      url,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [post.author],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.description,
    },
    keywords: post.keywords,
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post) notFound();

  const url = `https://fluentwith.com/blog/${post.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#post`,
    headline: post.title,
    description: post.description,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    author: { "@type": "Organization", name: post.author, url: "https://fluentwith.com/" },
    publisher: {
      "@type": "Organization",
      name: "fluentwith",
      url: "https://fluentwith.com/",
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    keywords: post.keywords.join(", "),
    inLanguage: "en",
  };

  const related = (post.related ?? [])
    .map((s) => getPost(s))
    .filter((p): p is NonNullable<typeof p> => p !== null);

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-10 px-4 pb-16 pt-6 sm:gap-12 sm:px-6 sm:pt-10"
    >
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      <MarketingNav />

      <Link
        href="/blog"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
      >
        <ArrowLeft className="h-4 w-4" /> Back to blog
      </Link>

      <header className="flex flex-col gap-4">
        <div className="flex items-center gap-3 text-xs text-[var(--color-mute)]">
          <time dateTime={post.publishedAt}>
            {new Date(post.publishedAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
          </time>
          <span>·</span>
          <span>{post.readingTime}</span>
          <span>·</span>
          <span>{post.author}</span>
        </div>
        <h1 className="text-3xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">{post.title}</h1>
        <p className="text-base text-[var(--color-ink-2)] sm:text-lg">{post.description}</p>
      </header>

      <BlogBody blocks={post.body} />

      {/* Related posts - internal linking. */}
      {related.length > 0 && (
        <section className="flex flex-col gap-4 rounded-2xl bg-[var(--color-paper-2)] p-6">
          <h2 className="text-xl font-semibold tracking-tight">Read next</h2>
          <ul className="flex flex-col gap-3">
            {related.map((r) => (
              <li key={r.slug}>
                <Link
                  href={`/blog/${r.slug}`}
                  className="group inline-flex items-center gap-2 text-base font-medium text-[var(--color-ink)] hover:underline"
                >
                  {r.title}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* CTA - every post ends with a soft conversion. */}
      <section className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-8 text-center">
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Ready to practice English speaking with AI?
        </h2>
        <p className="text-sm text-[var(--color-ink-2)]">Free, voice-to-voice. Start in under a minute.</p>
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--color-ink)] px-6 py-3 text-sm font-medium text-[var(--color-paper)] hover:bg-[var(--color-ink-2)]"
        >
          Get started <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <SiteFooter />
    </main>
  );
}
