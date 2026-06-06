// Blog block renderer. Pure-React, no MDX, no remark/rehype. Each block
// is a tagged union (see src/lib/blog/posts.ts) and we map types to JSX.
//
// Markdown-style **bold** is supported inline within text via a lightweight
// regex split. We DON'T accept arbitrary HTML/markdown from posts because
// posts are author-controlled (in-repo) and that's all we currently need.

import type { BlogBlock } from "@/lib/blog/posts";

interface Props {
  blocks: BlogBlock[];
}

export function BlogBody({ blocks }: Props) {
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-5 text-[var(--color-ink)]">
      {blocks.map((b, i) => renderBlock(b, i))}
    </article>
  );
}

function renderBlock(b: BlogBlock, key: number) {
  switch (b.type) {
    case "h2":
      return (
        <h2 key={key} className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
          {b.text}
        </h2>
      );
    case "h3":
      return (
        <h3 key={key} className="mt-4 text-lg font-semibold tracking-tight sm:text-xl">
          {b.text}
        </h3>
      );
    case "p":
      return (
        <p key={key} className="text-base leading-relaxed text-[var(--color-ink-2)]">
          {renderInline(b.text)}
        </p>
      );
    case "ul":
      return (
        <ul key={key} className="ml-5 flex list-disc flex-col gap-2 text-base leading-relaxed text-[var(--color-ink-2)]">
          {b.items.map((it, j) => (
            <li key={j}>{renderInline(it)}</li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} className="ml-5 flex list-decimal flex-col gap-2 text-base leading-relaxed text-[var(--color-ink-2)]">
          {b.items.map((it, j) => (
            <li key={j}>{renderInline(it)}</li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote
          key={key}
          className="border-l-4 border-[var(--color-coral)] bg-[var(--color-paper-2)] px-4 py-3 text-base italic leading-relaxed text-[var(--color-ink-2)]"
        >
          {renderInline(b.text)}
          {b.cite && <cite className="mt-2 block text-sm not-italic text-[var(--color-mute)]">- {b.cite}</cite>}
        </blockquote>
      );
    case "callout": {
      // Tone tints use color-mix against `--color-paper` (the theme's
      // page background) rather than literal white. On the light
      // theme, paper is cream so the tip/warn tiles read as soft
      // mint / soft amber. On the dark theme, paper is charcoal so
      // the same tokens produce muted dark-tinted tiles instead of
      // bright pastel squares against the dark page.
      const tones = {
        tip: "border-[var(--color-good)] bg-[color-mix(in_oklab,var(--color-good),var(--color-paper)_88%)]",
        note: "border-[var(--color-line)] bg-[var(--color-paper-2)]",
        warn: "border-[var(--color-warn)] bg-[color-mix(in_oklab,var(--color-warn),var(--color-paper)_88%)]",
      } as const;
      return (
        <aside
          key={key}
          className={`rounded-2xl border-l-4 px-4 py-3 text-sm leading-relaxed text-[var(--color-ink)] ${tones[b.tone]}`}
        >
          {renderInline(b.text)}
        </aside>
      );
    }
  }
}

/**
 * Inline renderer: turns **bold** into <strong>. No links yet - when we
 * need them we'll add a [text](url) pattern. Keeping the surface narrow
 * keeps the parser trivial and predictable.
 */
function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) {
      return <strong key={i}>{p.slice(2, -2)}</strong>;
    }
    return <span key={i}>{p}</span>;
  });
}
