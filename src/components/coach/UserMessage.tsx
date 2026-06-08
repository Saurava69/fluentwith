// User message — right-aligned coral pill, max-width ~480px.

interface Props {
  text: string;
}

export function UserMessage({ text }: Props) {
  return (
    <div className="flex justify-end">
      <div
        className="max-w-[480px] break-words rounded-3xl bg-[var(--color-coral)] px-4 py-2.5 text-sm font-medium leading-relaxed text-white sm:text-base"
      >
        {/* Preserve user-entered newlines without enabling markdown. */}
        {text.split("\n").map((line, i) => (
          <span key={i}>
            {line}
            {i < text.split("\n").length - 1 && <br />}
          </span>
        ))}
      </div>
    </div>
  );
}
