import { cn } from "@/lib/utils/cn";

interface ScoreRingProps {
  /** 0-100 */
  value: number;
  label: string;
  size?: number;
  className?: string;
  /** Hex/CSS color for the arc. */
  color?: string;
  big?: boolean;
}

export function ScoreRing({ value, label, size = 96, className, color, big }: ScoreRingProps) {
  const v = Math.max(0, Math.min(100, value));
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (v / 100) * c;
  const arcColor = color ?? "var(--color-ink)";

  return (
    <div className={cn("flex flex-col items-center gap-1.5", className)}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={arcColor}
            strokeWidth={stroke}
            strokeDasharray={c}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 600ms ease-out" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={cn("font-semibold tabular-nums", big ? "text-3xl" : "text-xl")}>{Math.round(v)}</span>
        </div>
      </div>
      <span className="text-xs font-medium text-[var(--color-mute)] uppercase tracking-wider">{label}</span>
    </div>
  );
}
