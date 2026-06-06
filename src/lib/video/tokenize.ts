// Word-tokenizer + lemmatizer for caption cues.
//
// Powered by `compromise` - chosen over hand-rolled suffix-stripping
// because that approach can't handle the cases that matter most for a
// language learner: irregular verbs (went → go, made → make), irregular
// plurals (children → child), and gerund-vs-noun ambiguity ("running a
// business" vs "the running of the bulls"). Compromise reads the
// surrounding cue context, POS-tags each term, and gives us the right
// lemma for each role.
//
// Why we don't use `wink-lemmatizer`: it's tinier but POS-blind - the
// caller has to guess whether to call .verb() / .noun() / .adjective().
// Click time is exactly when we DON'T have that information. compromise
// solves both POS and lemma in one pass.
//
// Why we don't use `wink-nlp + lite-web-model`: more accurate, but the
// model package is ~1MB and has async init. Overkill for v1; revisit
// if we ever see compromise mis-tag enough words to bother users.
//
// Output contract (unchanged from the previous handwritten version):
//   - Each cue character lands in exactly one VideoWord (no gaps).
//   - Words have `isPunctuation` unset (tappable) or true (rendered
//     inline, not tappable).
//   - `headword` is the lowercased lemma; `surface` is the original
//     text the user actually sees.

import nlp from "compromise";
import type { VideoWord } from "@/lib/db/schema/video";

/**
 * Tokenize a single cue's plain text into VideoWord entries with char
 * ranges referencing the input string. Whitespace is excluded;
 * punctuation is emitted as its own non-tappable token.
 */
export function tokenizeCue(text: string): VideoWord[] {
  const words: VideoWord[] = [];

  // compromise tokenizes + POS-tags the entire cue. We walk its terms
  // in order. For each term we (a) emit any leading punctuation as its
  // own tokens, (b) emit the word itself with its lemma, (c) advance
  // the cursor past the term.
  //
  // We deliberately don't use term.pre/post for punctuation because
  // those strings can include leading whitespace that we want to skip,
  // and consecutive terms' pre/post overlap with each other. Walking
  // the source text directly with a cursor + per-term match is simpler
  // and gives us guaranteed contiguous, gap-free char ranges.
  const doc = nlp(text);
  let cursor = 0;

  doc.terms().forEach((term) => {
    // The term's surface text. compromise normalizes minor things
    // (smart quotes, etc.); the original `text` field is preserved.
    const j = (term.json() as TermJson[])[0]?.terms?.[0];
    if (!j) return;
    const surface = j.text ?? "";
    if (!surface) return;

    // Find this term in the source string from the cursor onward. We
    // accept a small mismatch by searching only within a window - if
    // compromise emits a term that doesn't appear in the source as-is
    // (rare), we skip it rather than misalign downstream tokens.
    const idx = text.indexOf(surface, cursor);
    if (idx < 0) return;

    // Anything between `cursor` and `idx` is whitespace and/or
    // punctuation. Emit non-whitespace chars as punctuation tokens
    // one glyph at a time so the renderer can decide spacing per-glyph.
    flushPunctuationAndSpace(text, cursor, idx, words);

    // Emit the word itself with its lemma.
    words.push({
      headword: lemmaFromTerm(term, j, surface),
      surface,
      startCharIdx: idx,
      endCharIdx: idx + surface.length,
    });
    cursor = idx + surface.length;
  });

  // Trailing punctuation after the last term.
  flushPunctuationAndSpace(text, cursor, text.length, words);

  return words;
}

/** Emit non-whitespace glyphs in [from, to) as punctuation tokens.
 *  Whitespace lives in the gaps between tokens; the renderer
 *  reconstructs spacing from the original text. */
function flushPunctuationAndSpace(text: string, from: number, to: number, out: VideoWord[]): void {
  for (let k = from; k < to; k++) {
    const c = text[k]!;
    if (/\s/.test(c)) continue;
    out.push({
      headword: c,
      surface: c,
      startCharIdx: k,
      endCharIdx: k + 1,
      isPunctuation: true,
    });
  }
}

/** Given a single-term view + its parsed JSON, return the right lemma
 *  based on POS tags. Falls back to `normal` (compromise's lowercased
 *  surface) if no POS-specific reduction applies. */
// Loose typing for the compromise term wrapper; the package's TS types
// are minimal and the parts we touch are stable.
interface CompromiseTerm {
  clone: () => CompromiseTerm;
  verbs: () => { toInfinitive: () => { text: (mode: "normal") => string } };
  nouns: () => { toSingular: () => { text: (mode: "normal") => string } };
}

interface TermJson {
  terms?: { text?: string; normal?: string; tags?: string[] }[];
}

function lemmaFromTerm(
  term: unknown,
  j: { text?: string; normal?: string; tags?: string[] },
  surface: string,
): string {
  const tags = j.tags ?? [];
  const fallback = (j.normal ?? surface).toLowerCase();

  // Verbs: "running" → "run", "went" → "go", "made" → "make".
  if (tags.includes("Verb")) {
    try {
      const inf = (term as CompromiseTerm).clone().verbs().toInfinitive().text("normal");
      if (inf) return inf.toLowerCase();
    } catch {
      /* fall through */
    }
  }

  // Plural nouns → singular: "children" → "child", "studies" → "study".
  // We also check Plural directly because compromise tags some nouns
  // (e.g. "boys") as just Plural without an explicit Noun tag in some
  // contexts.
  if (tags.includes("Plural") || tags.includes("Noun")) {
    try {
      const sing = (term as CompromiseTerm).clone().nouns().toSingular().text("normal");
      if (sing) return sing.toLowerCase();
    } catch {
      /* fall through */
    }
  }

  // Adjective comparatives ("better", "worse") and superlatives ("best")
  // don't have a clean compromise → root path. Let them fall through to
  // their normal form - the dictionary API handles them as valid lookup
  // targets, so the user still gets a useful definition.

  return fallback;
}
