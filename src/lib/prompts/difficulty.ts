import type { Difficulty } from "../modes";

export const DIFFICULTY_GUIDE: Record<Difficulty, string> = {
  beginner:
    "Use a 1500-word vocabulary. Short sentences (≤12 words). Speak slowly and warmly. If the learner stalls, gently rephrase the question with simpler words. Avoid idioms and slang.",
  intermediate:
    "Use everyday vocabulary including common idioms. Sentences up to 20 words. Natural conversational pace. Push the learner with one follow-up question per turn.",
  advanced:
    "Use rich, idiomatic, professional English. Vary sentence length. Press on hand-wavy answers. Introduce nuance and counter-arguments. Don't soften feedback inside the conversation — that's for the post-session report.",
};
