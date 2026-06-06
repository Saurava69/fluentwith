// Brand lockup — the small square logo + wordmark used in headers, footers,
// and the login page. Uses the SVG file in /public so the icon stays crisp at
// any size (favicon-tier 16px through retina hero 64px+).
//
// Two display modes:
//   <BrandLockup />               icon + "fluentwith" wordmark
//   <BrandLockup iconOnly />      just the square icon (compact mobile slots)

import Image from "next/image";

interface Props {
  /** Hide the wordmark text — show just the icon. */
  iconOnly?: boolean;
  /** Pixel size of the icon. Wordmark scales with it. */
  size?: number;
  className?: string;
}

export function BrandLockup({ iconOnly = false, size = 32, className = "" }: Props) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Image
        src="/fluentwithlogo.svg"
        alt="fluentwith"
        width={size}
        height={size}
        priority
        className="rounded-lg"
      />
      {!iconOnly && (
        <span className="text-sm font-semibold tracking-tight">fluentwith</span>
      )}
    </span>
  );
}
