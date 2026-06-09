// Shared types between the FluentWith Next.js backend and this extension.
// Kept in lock-step manually with src/lib/db/schema/video.ts on the server -
// when DefinitionSnapshot changes server-side, update this file too. The
// alternative (importing from the monorepo) would couple build configs in
// a way that's not worth it for this small surface.

export type WordSnapshot = {
  kind: "word";
  headword: string;
  partOfSpeech?: string;
  ipa?: string;
  definition: string;
  examples: string[];
};

export type SentenceSnapshot = {
  kind: "sentence";
  explanation: string;
  paraphrase: string;
  idioms?: string[];
};

export type DefinitionSnapshot = WordSnapshot | SentenceSnapshot;

/** What we store in chrome.storage.local for the popup's "recently saved"
 *  list. Capped at 20 entries. Distinct from the server's SavedItemRow -
 *  we keep only what the popup needs to render. */
export interface RecentSave {
  id: string;
  kind: "word" | "sentence";
  surface: string;
  headword: string;
  /** ISO string. */
  createdAt: string;
  sourceUrl: string;
}

export interface ExtSettings {
  /** Personal access token from /account/extension. Empty = not connected. */
  token: string;
  /** Override for the API base; falls back to the build-time env. Useful
   *  for local dev where the bundled value might point at production. */
  apiBaseOverride: string;
  /** Show the chip immediately for a single-word selection (vs requiring
   *  a click on a tiny dot). Default true. */
  autoShowOnSelect: boolean;
  /** ISO 639-1 target language for the Translate tab. */
  targetLanguage: string;
  /** Light / Dark / Match the page (best-effort). */
  theme: "light" | "dark" | "system";
  /** Show the floating "Practice" button on YouTube watch pages. Default
   *  true. Set to false from Options if it gets in the way of YouTube's
   *  own UI. */
  enableYoutubeButton: boolean;
}

export const DEFAULT_SETTINGS: ExtSettings = {
  token: "",
  apiBaseOverride: "",
  autoShowOnSelect: true,
  targetLanguage: "hi",
  theme: "system",
  enableYoutubeButton: true,
};

export interface WhoamiCache {
  /** Redacted form (e.g. "s****@sap.com"). Safe to display in UI. */
  email: string;
  name: string | null;
  /** Stable, opaque identifier for MyMemory's `de=` param (lifts the
   *  free-tier word cap from 5K → 50K/day). NOT the user's real email
   *  — sha256(userId)-derived, served from /api/ext/whoami. Optional
   *  so older caches (pre-this-field) keep deserializing. */
  mymemoryDe?: string;
  /** Unix ms when /api/ext/whoami last returned ok. Used to grey the
   *  status indicator if it's been a while since we verified. */
  checkedAt: number;
}

/** What the content script sends to the backend's /api/ext/saved-items.
 *  Keep this in sync with the Zod schema in that route. */
export interface ExtensionSavePayload {
  kind: "word" | "sentence";
  headword: string;
  surface: string;
  sourceUrl: string;
  sourcePageTitle: string;
  contextSentence: string;
  definitionSnapshot: DefinitionSnapshot;
}
