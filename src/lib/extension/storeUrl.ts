// Single source of truth for the Chrome Web Store listing URL.
//
// We read NEXT_PUBLIC_CHROME_STORE_URL once here so a future URL change,
// analytics tag (e.g. wrapping the URL in a UTM), or conditional logic
// only edits this file. Three callers consume this util:
//   - src/app/extension/page.tsx           (the marketing landing)
//   - src/components/home/ExtensionCard.tsx (the dashboard card)
//   - src/app/account/extension/ExtensionTokensClient.tsx (token onboarding)
//
// NEXT_PUBLIC_* values are inlined into the client bundle at BUILD time
// by Next.js — a production deploy must be triggered after the env var
// is added to the hosting provider for the new CTAs to appear.

export const CHROME_STORE_URL: string | null =
  process.env.NEXT_PUBLIC_CHROME_STORE_URL ?? null;

// Soft fallback for any caller that wants a working href even when the
// env var is unset (misconfigured deploy, local dev without the var).
// Routes the user to the keyword-rich /extension marketing page, which
// itself shows a "launching soon" pill in that case — so the visitor
// always has a real next step.
export const STORE_FALLBACK = "/extension" as const;

export function storeHref(): string {
  return CHROME_STORE_URL ?? STORE_FALLBACK;
}

// Lets callers decide between <a target="_blank"> (external) and
// <Link> (internal) without duplicating the env check. When the
// env var is unset and we fall back to /extension, the link is
// internal — Next.js' <Link> is the right choice.
export function storeIsExternal(): boolean {
  return CHROME_STORE_URL !== null;
}
