// Translate languages exposed in the extension UI.
//
// Single source of truth for the dropdown shown in two places:
//   1. The Options page (chrome-extension://…/options).
//   2. The selection-popover Translate tab — a per-translation picker
//      that writes back to chrome.storage.local so the choice persists.
//
// MyMemory (the back-end translation API) supports many more language
// pairs than this list. We curate to ~25 to keep the dropdown
// scannable without a search affordance, ordered by approximate
// L2-English-learner population so the most-likely picks sit at the
// top of the menu and most users never scroll. Adding a new language
// is one row here — it appears in both UIs the next time the
// extension loads.
//
// `code` is the ISO-639-1 two-letter code MyMemory expects in the
// `langpair` query parameter (e.g. `en|hi`). For Chinese we expose
// both Simplified (`zh-CN`) and Traditional (`zh-TW`) because users
// reading characters genuinely need to pick one; MyMemory accepts the
// regional codes and returns the correct script. `label` is what the
// user sees in the dropdown.

export interface Language {
  code: string;
  label: string;
}

export const LANGS: Language[] = [
  // Largest L2-English-learner blocks first.
  { code: "hi", label: "Hindi" },
  { code: "es", label: "Spanish" },
  { code: "zh-CN", label: "Chinese (Simplified)" },
  { code: "ar", label: "Arabic" },
  { code: "pt", label: "Portuguese" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "ja", label: "Japanese" },
  { code: "ru", label: "Russian" },
  // Tier 2 — large speaker populations that read English daily on the web.
  { code: "id", label: "Indonesian" },
  { code: "bn", label: "Bengali" },
  { code: "ko", label: "Korean" },
  { code: "tr", label: "Turkish" },
  { code: "vi", label: "Vietnamese" },
  { code: "it", label: "Italian" },
  { code: "ur", label: "Urdu" },
  { code: "fa", label: "Persian (Farsi)" },
  // Indian regional — smaller individual blocks but very high English-on-web overlap.
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "mr", label: "Marathi" },
  { code: "pa", label: "Punjabi" },
  // Other meaningful blocks.
  { code: "th", label: "Thai" },
  { code: "tl", label: "Tagalog (Filipino)" },
  { code: "pl", label: "Polish" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "el", label: "Greek" },
  { code: "he", label: "Hebrew" },
  { code: "cs", label: "Czech" },
  { code: "zh-TW", label: "Chinese (Traditional)" },
];

/**
 * Resolve a language code to its display label.
 *
 * Used by the Translate tab to render "English → Hindi" instead of
 * "English → hi" in the static-label fallback (e.g. in tests, or
 * when storage holds a code the user picked in an older build before
 * we curated the list).
 *
 * Falls back to upper-casing the code so unknown codes still render
 * legibly rather than as raw lowercase.
 */
export function labelForCode(code: string): string {
  const found = LANGS.find((l) => l.code === code);
  return found ? found.label : code.toUpperCase();
}
