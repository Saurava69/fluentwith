// Fixed taxonomy of mistake rule keys.
//
// Every Mistake row stores a `ruleKey` from this list. Two requirements:
//   (1) Stable across sessions — the same key for the same underlying issue.
//   (2) Bounded — the LLM picks from this exact list, never invents new keys.
//       New keys are added here in code; old data never breaks because Drizzle
//       stores `ruleKey` as text.
//
// If you add a key, also add a description so the LLM can disambiguate.

import type { mistakeCategoryEnum } from "@/lib/db/schema/enums";

type MistakeCategory = (typeof mistakeCategoryEnum.enumValues)[number];

export interface RuleKey {
  key: string;
  category: MistakeCategory;
  description: string;
  /** Example user span → corrected. Used in Haiku's classifier prompt. */
  example: { said: string; correction: string };
}

export const RULE_KEYS: RuleKey[] = [
  // ─── Tense ──────────────────────────────────────────────────────────────
  {
    key: "tense.simple_past_irregular",
    category: "tense",
    description: "Used base form of an irregular verb where simple past was needed (e.g., 'I go yesterday').",
    example: { said: "yesterday I go to the store", correction: "yesterday I went to the store" },
  },
  {
    key: "tense.present_perfect_vs_past_simple",
    category: "tense",
    description: "Used past simple where present perfect fits (or vice-versa) — common with 'since', 'for', 'ever'.",
    example: { said: "I live here since 2020", correction: "I have lived here since 2020" },
  },
  {
    key: "tense.continuous_for_state_verb",
    category: "tense",
    description: "Used continuous form on a stative verb that doesn't take it (know, believe, want, etc.).",
    example: { said: "I am knowing him", correction: "I know him" },
  },
  {
    key: "tense.future_will_vs_going_to",
    category: "tense",
    description: "Confused 'will' (decision/promise) with 'going to' (planned future).",
    example: { said: "I will go to dentist tomorrow, I have appointment", correction: "I am going to the dentist tomorrow" },
  },

  // ─── Subject–verb agreement ─────────────────────────────────────────────
  {
    key: "subject_verb.third_person_s",
    category: "subject_verb",
    description: "Missing -s on third-person-singular present-tense verb.",
    example: { said: "she go to school", correction: "she goes to school" },
  },
  {
    key: "subject_verb.does_doesnt",
    category: "subject_verb",
    description: "Used 'don't' instead of 'doesn't' (or 'do' for 'does') with third-person-singular subject.",
    example: { said: "she don't like it", correction: "she doesn't like it" },
  },

  // ─── Articles ───────────────────────────────────────────────────────────
  {
    key: "article.missing_definite",
    category: "article",
    description: "Missing 'the' before a specific or unique noun.",
    example: { said: "I went to bank", correction: "I went to the bank" },
  },
  {
    key: "article.missing_indefinite",
    category: "article",
    description: "Missing 'a/an' before a singular countable noun introduced for the first time.",
    example: { said: "I have idea", correction: "I have an idea" },
  },
  {
    key: "article.unnecessary",
    category: "article",
    description: "Used an article where none is needed (proper nouns, abstract nouns).",
    example: { said: "the life is hard", correction: "life is hard" },
  },

  // ─── Prepositions ───────────────────────────────────────────────────────
  {
    key: "preposition.depend_on",
    category: "preposition",
    description: "Used wrong preposition with 'depend' — should be 'on'.",
    example: { said: "it depends of the weather", correction: "it depends on the weather" },
  },
  {
    key: "preposition.discuss_no_about",
    category: "preposition",
    description: "Added 'about' after 'discuss' — discuss is transitive in English.",
    example: { said: "we discussed about the plan", correction: "we discussed the plan" },
  },
  {
    key: "preposition.in_on_at_time",
    category: "preposition",
    description: "Mixed up in/on/at for time references (in months/years, on days, at clock times).",
    example: { said: "I will see you in Monday", correction: "I will see you on Monday" },
  },
  {
    key: "preposition.in_on_at_place",
    category: "preposition",
    description: "Mixed up in/on/at for places (in cities, on streets, at addresses).",
    example: { said: "I live on Mumbai", correction: "I live in Mumbai" },
  },
  {
    key: "preposition.married_to",
    category: "preposition",
    description: "Used 'with' instead of 'to' for marriage / engagement / similar relations.",
    example: { said: "she is married with him", correction: "she is married to him" },
  },

  // ─── Word choice ─────────────────────────────────────────────────────────
  {
    key: "word_choice.borrow_lend",
    category: "word_choice",
    description: "Confused borrow (take) with lend (give).",
    example: { said: "can you borrow me your pen", correction: "can you lend me your pen" },
  },
  {
    key: "word_choice.say_tell",
    category: "word_choice",
    description: "Used 'say' where 'tell' fits (or vice-versa). 'Tell' usually takes a recipient.",
    example: { said: "she said me the news", correction: "she told me the news" },
  },
  {
    key: "word_choice.fun_funny",
    category: "word_choice",
    description: "Used 'funny' (humorous) for something that's enjoyable/fun.",
    example: { said: "the party was very funny", correction: "the party was a lot of fun" },
  },
  {
    key: "word_choice.do_make",
    category: "word_choice",
    description: "Mixed up do/make in common collocations (make a decision, do homework).",
    example: { said: "I need to do a decision", correction: "I need to make a decision" },
  },

  // ─── Collocations ───────────────────────────────────────────────────────
  {
    key: "collocation.make_question_ask",
    category: "collocation",
    description: "'Make a question' instead of 'ask a question'.",
    example: { said: "can I make a question", correction: "can I ask a question" },
  },
  {
    key: "collocation.do_mistake_make",
    category: "collocation",
    description: "'Do a mistake' instead of 'make a mistake'.",
    example: { said: "I did a mistake", correction: "I made a mistake" },
  },
  {
    key: "collocation.heavy_strong_weather",
    category: "collocation",
    description: "Wrong adjective intensifier (heavy rain, strong wind, etc.).",
    example: { said: "strong rain", correction: "heavy rain" },
  },

  // ─── Awkward phrasing ───────────────────────────────────────────────────
  {
    key: "awkward_phrasing.shift_postpone_meeting",
    category: "awkward_phrasing",
    description: "Direct translation 'shift the meeting' instead of 'postpone' / 'reschedule'.",
    example: { said: "can we shift the meeting", correction: "can we postpone the meeting" },
  },
  {
    key: "awkward_phrasing.do_the_needful",
    category: "awkward_phrasing",
    description: "Indian English 'do the needful' — generally avoided in international business English.",
    example: { said: "please do the needful", correction: "please take care of this" },
  },
  {
    key: "awkward_phrasing.revert_back",
    category: "awkward_phrasing",
    description: "'Revert back to me' is a common L1-influence pattern; native English uses 'get back to me'.",
    example: { said: "please revert back to me", correction: "please get back to me" },
  },
  {
    key: "awkward_phrasing.literal_translation",
    category: "awkward_phrasing",
    description: "Direct word-for-word translation from L1 producing unnatural English not covered by other rules.",
    example: { said: "I have only one doubt", correction: "I have just one question" },
  },

  // ─── Fillers ─────────────────────────────────────────────────────────────
  {
    key: "filler.basically_overuse",
    category: "filler",
    description: "'Basically' used as a verbal tic, not as a real adverb.",
    example: { said: "basically I went there basically to meet him", correction: "I went there to meet him" },
  },
  {
    key: "filler.like_overuse",
    category: "filler",
    description: "'Like' used as filler between clauses (not the verb or comparison sense).",
    example: { said: "I was like really tired and like couldn't focus", correction: "I was really tired and couldn't focus" },
  },
  {
    key: "filler.you_know_overuse",
    category: "filler",
    description: "'You know' tic at end of clauses.",
    example: { said: "the project was hard, you know, and we shipped it, you know", correction: "the project was hard, and we shipped it" },
  },

  // ─── Hedges ──────────────────────────────────────────────────────────────
  {
    key: "hedge.i_think_overuse",
    category: "hedge",
    description: "'I think' or 'I guess' prefacing nearly every claim — undermines confidence.",
    example: { said: "I think we shipped it on time, I think", correction: "we shipped it on time" },
  },
  {
    key: "hedge.maybe_overuse",
    category: "hedge",
    description: "'Maybe' used to soften statements where you actually have certainty.",
    example: { said: "maybe I can lead the next sprint", correction: "I'd like to lead the next sprint" },
  },

  // ─── Pronunciation-likely (inferred from STT misrecognition patterns) ─
  {
    key: "pronunciation.th_sound",
    category: "pronunciation",
    description: "STT consistently misrecognized 'th' words (the → de, three → tree).",
    example: { said: "tree people", correction: "three people" },
  },
  {
    key: "pronunciation.v_w_confusion",
    category: "pronunciation",
    description: "STT confused v/w (very → wery, week → veek).",
    example: { said: "wery good", correction: "very good" },
  },
  {
    key: "pronunciation.final_cluster",
    category: "pronunciation",
    description: "Final consonant cluster simplified (asked → ast, films → fim, helped → help).",
    example: { said: "I ast him", correction: "I asked him" },
  },
  {
    key: "pronunciation.l_r_confusion",
    category: "pronunciation",
    description: "L/R confusion in some L1 backgrounds (right → light, free → flee).",
    example: { said: "the light answer", correction: "the right answer" },
  },
  {
    key: "pronunciation.schwa",
    category: "pronunciation",
    description: "Unstressed vowels not reduced to schwa (about → abowt, photo → pho-to).",
    example: { said: "ah-bout it", correction: "uh-bout it (about)" },
  },
  {
    key: "pronunciation.word_stress",
    category: "pronunciation",
    description: "Wrong syllable stressed (PHO-to-graph vs pho-TO-graph).",
    example: { said: "PHO-to-graphy", correction: "pho-TOG-raphy" },
  },
  {
    key: "pronunciation.other",
    category: "pronunciation",
    description: "Pronunciation issue not covered by a more specific key. Use sparingly.",
    example: { said: "various unclear words", correction: "any pronunciation issue not in other keys" },
  },

  // ─── Register ────────────────────────────────────────────────────────────
  {
    key: "register.too_casual_for_interview",
    category: "register",
    description: "Casual / slang phrasing in a professional / interview context.",
    example: { said: "the project was kinda cool", correction: "the project was interesting" },
  },
  {
    key: "register.too_formal_for_casual",
    category: "register",
    description: "Stilted / overly formal phrasing in casual conversation.",
    example: { said: "I would like to inquire about your weekend", correction: "how was your weekend" },
  },

  // ─── Fluency / structure ────────────────────────────────────────────────
  {
    key: "fluency.run_on",
    category: "fluency",
    description: "Run-on sentence with multiple clauses joined by 'and' / 'so' instead of broken into discrete sentences.",
    example: {
      said: "I went there and I met him and we discussed the plan and then I came back",
      correction: "I went there to meet him. We discussed the plan, and then I came back.",
    },
  },
  {
    key: "fluency.no_structure_in_answer",
    category: "fluency",
    description: "Interview / structured-question answer that rambles without a clear opening / point / closing.",
    example: {
      said: "yeah so the project was about basically you know we wanted to ship faster…",
      correction: "I led a frontend migration to React. The goal was to ship faster. We achieved a 30% latency reduction.",
    },
  },
  {
    key: "fluency.long_pauses",
    category: "fluency",
    description: "Frequent multi-second pauses mid-utterance suggest the user is translating mentally.",
    example: { said: "I … was … going … to the …", correction: "I was going to the office" },
  },

  // ─── Word-choice fallback ───────────────────────────────────────────────
  {
    key: "word_choice.other",
    category: "word_choice",
    description: "Word-choice issue not covered by a more specific key. Use sparingly.",
    example: { said: "the meeting was very heavy", correction: "the meeting was very intense" },
  },
];

/** Indexed lookup. */
export const RULE_KEY_INDEX: Record<string, RuleKey> = Object.fromEntries(
  RULE_KEYS.map((r) => [r.key, r]),
);

/** Just the key strings — used for the LLM classifier's enum. */
export const RULE_KEY_LIST: string[] = RULE_KEYS.map((r) => r.key);

/** Validate that a string is a known rule key. */
export function isKnownRuleKey(s: string): boolean {
  return Object.prototype.hasOwnProperty.call(RULE_KEY_INDEX, s);
}
