// Assistant message — full-width prose with a 2px coach-accent stripe
// on the left. No bubble. Editorial reading rhythm: max-width ~640px
// so prose doesn't sprawl on wide monitors.
//
// During streaming, content updates token-by-token and the TypingCursor
// renders at the tail. Once the stream completes, the cursor goes
// away. Action-card content is rendered AS A SIBLING (not a child) —
// the parent (CoachClient) decides when to mount the card, so this
// component only renders prose.
//
// Markdown rendering: the coach is allowed to emit bold/italic, lists,
// tables, inline code, and fenced code blocks. We use react-markdown
// + remark-gfm for tables/strikethrough/task-lists. The renderer is
// configured WITHOUT raw HTML support (XSS guard — the coach output
// goes straight into the DOM and we don't want raw <script> from a
// confused/jailbroken model). All elements get scoped Tailwind classes
// so they read consistently with the surrounding prose.

import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { TypingCursor } from "./TypingCursor";

interface Props {
  /** Markdown content. Bold, italics, lists, links, tables, code. */
  text: string;
  /** True while the stream is still arriving — keeps the typing
   *  cursor visible at the tail. */
  streaming?: boolean;
  /** Optional inline children rendered AFTER the prose, inside the
   *  same accent-stripe container. The parent uses this to render
   *  action cards inset under the prose that introduced them. */
  children?: ReactNode;
}

export function AssistantMessage({ text, streaming, children }: Props) {
  // Empty + streaming: the parent renders ThinkingDots separately.
  const empty = !text.trim();

  return (
    <div className="relative max-w-[640px] pl-4">
      {/* Coach-accent stripe on the left margin. Visual signal that
          this is the coach speaking, no bubble needed. */}
      <span
        aria-hidden
        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full"
        style={{ backgroundColor: "var(--coach-accent)" }}
      />
      <div className="coach-prose flex min-w-0 flex-col break-words text-base leading-relaxed text-[var(--color-ink)]">
        {empty && streaming ? (
          <span />
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            // Pinning components: scope every Tailwind class explicitly
            // so the rest of the page's typography doesn't bleed in.
            // No `rehype-raw` => raw HTML in the model output is
            // ignored, which is what we want (XSS guard).
            components={{
              p: ({ children: c }) => <p className="my-0 mb-3 last:mb-0">{c}</p>,
              strong: ({ children: c }) => (
                <strong className="font-semibold text-[var(--color-ink)]">{c}</strong>
              ),
              em: ({ children: c }) => <em className="italic">{c}</em>,
              del: ({ children: c }) => <del className="opacity-70">{c}</del>,
              a: ({ href, children: c }) => (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--color-coral)] underline decoration-[var(--color-coral)]/40 underline-offset-2 hover:decoration-[var(--color-coral)]"
                >
                  {c}
                </a>
              ),
              ul: ({ children: c }) => (
                <ul className="my-2 ml-5 list-disc space-y-1 marker:text-[var(--color-mute)]">{c}</ul>
              ),
              ol: ({ children: c }) => (
                <ol className="my-2 ml-5 list-decimal space-y-1 marker:text-[var(--color-mute)]">{c}</ol>
              ),
              li: ({ children: c }) => <li className="leading-relaxed">{c}</li>,
              h1: ({ children: c }) => (
                <h1 className="mb-2 mt-4 text-lg font-semibold tracking-tight first:mt-0">{c}</h1>
              ),
              h2: ({ children: c }) => (
                <h2 className="mb-2 mt-4 text-base font-semibold tracking-tight first:mt-0">{c}</h2>
              ),
              h3: ({ children: c }) => (
                <h3 className="mb-1.5 mt-3 text-sm font-semibold tracking-tight first:mt-0">{c}</h3>
              ),
              blockquote: ({ children: c }) => (
                <blockquote className="my-2 border-l-2 border-[var(--color-line)] pl-3 text-[var(--color-ink-2)] italic">
                  {c}
                </blockquote>
              ),
              hr: () => <hr className="my-3 border-[var(--color-line)]" />,
              code: ({ className, children: c }) => {
                const isBlock = (className ?? "").includes("language-");
                if (isBlock) {
                  // Block <code> is wrapped by <pre> below; just style
                  // its inner element minimally.
                  return <code className="font-mono text-[0.92em]">{c}</code>;
                }
                return (
                  <code className="rounded bg-[var(--color-paper-2)] px-1 py-[1px] font-mono text-[0.9em] text-[var(--color-ink)]">
                    {c}
                  </code>
                );
              },
              pre: ({ children: c }) => (
                <pre className="my-3 overflow-x-auto rounded-lg border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-[0.92em] text-[var(--color-ink)]">
                  {c}
                </pre>
              ),
              table: ({ children: c }) => (
                <div className="my-3 overflow-x-auto">
                  <table className="w-full border-collapse text-sm">{c}</table>
                </div>
              ),
              thead: ({ children: c }) => (
                <thead className="bg-[var(--color-paper-2)] text-left text-[var(--color-ink-2)]">{c}</thead>
              ),
              tbody: ({ children: c }) => <tbody>{c}</tbody>,
              tr: ({ children: c }) => (
                <tr className="border-b border-[var(--color-line)] last:border-b-0">{c}</tr>
              ),
              th: ({ children: c }) => (
                <th className="px-3 py-2 text-left font-semibold">{c}</th>
              ),
              td: ({ children: c }) => <td className="px-3 py-2 align-top">{c}</td>,
            }}
          >
            {text}
          </ReactMarkdown>
        )}
        {/* Typing cursor only while streaming — appended outside the
            markdown tree so it doesn't fight the renderer's element
            choices. */}
        {streaming && !empty && <TypingCursor />}
        {/* Action cards / follow-up content. Sit inside the
            accent-stripe container so they read as part of the
            coach's "block" rather than a free-floating element. */}
        {children}
      </div>
    </div>
  );
}
