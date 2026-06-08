// Word-of-the-Day opener generator.
//
// Used when a chat session is created with `focusWords` set (i.e. the
// user hit "Practice with these words" on the Word-of-the-Day card).
// The standard deterministic-opener pool can't help here because the
// words vary per day per user — we need to weave them into the line
// dynamically.
//
// Output is a single-paragraph opening message. The model will see
// this in subsequent turns' sliding window, so the chat handler's
// system prompt directive ("steer toward these words") plus this
// concrete first turn give the AI two strong signals.
//
// Stem rotation: there are several conversational openings, picked by
// hashing the sessionId so the same reload is stable while new
// sessions get variety. The first focus word is highlighted in the
// stem; secondary words are listed up front so the user knows what to
// expect.

interface Args {
  /** Words the user wants to practice. ≥1, capped server-side at 10. */
  focusWords: string[];
  /** First name (may be empty). Used for a soft greeting prefix. */
  firstName: string;
  /** Stable seed so reloads of the same session render the same opener. */
  sessionId: string;
}

/** A list of stem templates. {primary} = the first focus word. The
 *  opener should INVITE the user to speak the primary word (or any
 *  focus word) in their reply — so the question is open-ended around
 *  a context where that word fits naturally. */
const STEMS: Array<(primary: string) => string> = [
  (w) => `to start, tell me about a time something felt ${w} in your life — what was happening?`,
  (w) => `pick one moment from this week when you'd describe what you were doing as ${w}. what was it?`,
  (w) => `imagine you're explaining "${w}" to a friend who's never heard the word. how would you put it?`,
  (w) => `when's the last time you used the word "${w}" or wanted to? give me the scene.`,
  (w) => `tell me about something in your day-to-day that you'd call ${w}.`,
  (w) => `what's the first thing that comes to mind when you hear "${w}"? give me a quick story.`,
];

export interface WotdOpener {
  text: string;
  /** Stable id for the rotation tracker (so we don't show the same stem
   *  back-to-back across sessions). Format: `wotd:<stem-index>`. */
  id: string;
}

export function buildWotdOpener({ focusWords, firstName, sessionId }: Args): WotdOpener {
  if (focusWords.length === 0) {
    // Defensive — caller should have already short-circuited.
    return {
      text: "Hi! What would you like to practice today?",
      id: "wotd:fallback",
    };
  }

  const stemIdx = stableHash(sessionId) % STEMS.length;
  const stem = STEMS[stemIdx]!;
  const primary = focusWords[0]!;

  const greeting = firstName ? `Hey ${firstName}!` : "Hi!";

  // List intro: phrase the words clearly so the user knows the day's
  // focus before answering. Matches the pattern: "Today let's practice
  // three words: A, B, and C."
  const wordList = humanList(focusWords);
  const opener =
    `${greeting} Today let's practice ${focusWords.length === 1 ? "one word" : `${focusWords.length} words`}: ${wordList}. ` +
    `${capitalize(stem(primary))}`;

  return {
    text: opener.replace(/\s+/g, " ").trim(),
    id: `wotd:${stemIdx}`,
  };
}

/** FNV-1a 32-bit. Stable across reloads, cheap. We don't need
 *  cryptographic strength — just a deterministic pick. */
function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h;
}

/** Oxford-comma list: ["a"] → "a"; ["a","b"] → "a and b";
 *  ["a","b","c"] → "a, b, and c". */
function humanList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function capitalize(s: string): string {
  if (!s) return s;
  return s[0]!.toUpperCase() + s.slice(1);
}
