// /practice/storytelling-english - landing page targeting:
//   primary: "english storytelling practice" (KD ~8, vol 400)
//   long-tail: "tell story in english practice", "narrative english
//              fluency", "english story telling skills", "improve
//              english speaking fluency long form".
//
// Distinct angle: this is the only mode where the user does most of
// the talking. The AI is a listener, not a partner. The page leans
// into that - long-form fluency is a different skill from turn-taking
// fluency, and most learners need explicit practice for it.

import type { Metadata } from "next";
import { ModeLandingPage, type ModeLandingConfig } from "@/components/marketing/ModeLandingPage";

export const metadata: Metadata = {
  title: "English Storytelling Practice - Hold an Audience for Two Minutes",
  description:
    "Practice telling stories in English with an AI listener. Build long-form fluency, sharpen pacing, find the vivid details that make a story land. Free voice-to-voice practice.",
  alternates: { canonical: "https://fluentwith.com/practice/storytelling-english" },
  openGraph: {
    title: "English Storytelling Practice with AI | fluentwith",
    description:
      "Long-form speaking fluency. Tell a story, hold an audience. Free.",
    type: "website",
    url: "https://fluentwith.com/practice/storytelling-english",
  },
  keywords: [
    "english storytelling practice",
    "tell story in english practice",
    "narrative english fluency",
    "english story telling skills",
    "improve english speaking fluency long form",
    "english monologue practice",
    "long form english speaking",
    "english speech practice ai",
    "english anecdote practice",
  ],
};

const config: ModeLandingConfig = {
  slug: "storytelling-english",
  modeId: "storytelling",
  h1: "English Storytelling Practice - Tell a Story That Lands",
  intro:
    "Most English practice is turn-taking. This one's different. Here, you do most of the talking - two minutes, three, five - and the AI listens. Then it asks one question that helps you tell the story sharper next time. Long-form fluency is its own muscle. Train it.",
  valueProps: [
    {
      title: "Long-form fluency is different from conversation fluency",
      body: "You can be perfect in five-second exchanges and still lose a listener after thirty seconds of monologue. Storytelling builds the pacing, transitions, and emotional structure that hold an audience past the where-are-you-from level.",
    },
    {
      title: "Sensory details, not summaries",
      body: "'Then I went to the airport' is summary. 'I got there with five minutes to spare and the line wrapped around the building' is story. The AI listener asks the questions that pull out those details - what someone said, what changed, what you saw - until the moment is concrete.",
    },
    {
      title: "Endings that land",
      body: "Most learners' stories trail off - 'and then... yeah, that was it'. The AI flags weak endings and offers two or three closing patterns (the punchline, the reflection, the open question) so your stories actually end.",
    },
  ],
  bodyParagraphs: [
    "Storytelling is one of the most underrated speaking skills. It's the difference between sounding fluent in five-second exchanges and being someone people want to listen to for a full minute. It's what gets called on in interview answers ('tell me about a time when...'), in best-man toasts, in pitches, in icebreaker introductions, in the hundred small moments at work and socially when someone hands you the floor and expects you to fill it.",
    "Most English practice doesn't train this. Conversation practice trains turn-taking - you produce thirty seconds of speech, then it's their turn, then yours, and the back-and-forth keeps things fluid. But long-form speaking is a different muscle. You have to sustain energy, manage transitions, signal the structure to the listener ('first... then... and the strange thing was...'), and end on a beat that lands. None of those skills get built in a Q&A.",
    "fluentwith's Storytelling mode is built around that gap. The AI plays an attentive listener - at a storytelling night, in a 1:1, after dinner - and the floor is yours. You pick the story (or the AI suggests one: a recent moment, a childhood memory, a near-miss travel story, a small misunderstanding that became something). You tell it. The AI listens, reacts, and asks ONE curious question to draw out a vivid detail. Then it asks one closing question that helps you tell the story sharper next time.",
    "What you'll notice in the first three sessions: you summarize when you should describe, you skip the moment-of-change in favor of the lead-up, you trail off at the end. The post-session report names these specifically. By session ten, you'll find yourself reaching for 'and the strange thing was' and 'I remember thinking, just for a second...' - the structural phrases that turn anecdotes into stories.",
    "The post-session report scores three things specific to storytelling: structural clarity (could a listener summarize your story afterward?), sensory specificity (did you describe at least one concrete detail - a sound, a face, a place?), and pacing (did the energy build, or flatten?). Plus standard fluency metrics. Most learners are surprised by how mechanical their stories feel until they see the report - fixing one or two things makes a noticeable difference within a week.",
    "Specific situations this is excellent for: behavioral interview answers (the STAR framework is just structured storytelling), best-man / maid-of-honor toasts in English, public-speaking warmup, podcast or video introductions, and the long-tail of 'tell me about yourself' moments at work and socially. Many users use it as warmup before any high-stakes English speaking event - five minutes of storytelling primes the long-form muscles in a way conversation practice doesn't.",
  ],
  faqs: [
    {
      q: "How can I improve my English fluency for long-form speaking?",
      a: "Daily storytelling practice - even three minutes a day - builds long-form fluency faster than any other form of practice. The reason is that storytelling forces you to sustain a single thread, which trains transitions, pacing, and structural English ('first... then... what happened next was...') that conversation practice doesn't surface as much.",
    },
    {
      q: "What kinds of stories should I practice telling?",
      a: "Short personal stories work best for fluency: a recent moment that surprised you, a childhood memory, a small misunderstanding, a travel anecdote, the most interesting thing that happened this week. Avoid trying to tell complex multi-character narratives at first - the structural overhead competes with fluency. The AI suggests prompts at every difficulty level.",
    },
    {
      q: "Is this useful for behavioral interview answers?",
      a: "Yes - STAR-format interview answers are essentially structured stories. Practicing storytelling explicitly trains the muscle of 'set the scene, describe the action, name the result' that interviews reward. Most users notice their interview-answer quality improving within 2 weeks of daily storytelling practice, even though they didn't 'practice for interviews'.",
    },
    {
      q: "Will the AI interrupt me while I'm telling the story?",
      a: "No. Storytelling mode is the only mode where the AI deliberately stays quiet during your turn. It listens. After you signal you're done (a pause, or 'so yeah, that's the story'), it reacts and asks one question. The full floor is yours.",
    },
    {
      q: "How long should each story be?",
      a: "Aim for one to three minutes at first. Long enough to develop fluency challenges (transitions, pacing), short enough that the structural problems are fixable in a single iteration. Once one-minute stories feel automatic, push toward three. Five-minute stories are the next stretch goal - that's the length of a real toast or a strong interview answer.",
    },
    {
      q: "What's a 'sensory detail' and why does the AI keep asking for them?",
      a: "Sensory details are concrete specifics: what someone wore, what the room smelled like, what color the sky was, what someone said in their exact words. Stories that include them are dramatically more memorable than stories that summarize. The AI asks because most learners summarize by default - pulling one specific detail out of you per session is a high-leverage habit shift.",
    },
  ],
};

export default function StorytellingEnglishLanding() {
  return <ModeLandingPage config={config} />;
}
