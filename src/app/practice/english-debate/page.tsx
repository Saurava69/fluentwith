// /practice/english-debate - landing page targeting:
//   primary: "english debate practice" (KD ~12, vol 700)
//   long-tail: "improve english argumentation", "english debate
//              vocabulary", "english speaking debate practice",
//              "ielts speaking part 3 practice".
//
// Distinct angle: this is the only mode where the AI deliberately
// disagrees with the user. The page leans into that - debate
// trains a specific skill that nothing else trains: defending a
// position under live pressure. Useful for IELTS Speaking Part 3,
// MBA case discussions, panel interviews.

import type { Metadata } from "next";
import { ModeLandingPage, type ModeLandingConfig } from "@/components/marketing/ModeLandingPage";

export const metadata: Metadata = {
  title: "English Debate Practice - Defend Your Position Out Loud",
  description:
    "Practice English debate and argumentation with an AI that takes the opposing side. Defend your view, push back on objections, build the structured speaking skill IELTS and interviews reward. Free.",
  alternates: { canonical: "https://fluentwith.com/practice/english-debate" },
  openGraph: {
    title: "English Debate Practice with AI | fluentwith",
    description:
      "Defend a position, get pushed back on, build real argumentation skills. Free.",
    type: "website",
    url: "https://fluentwith.com/practice/english-debate",
  },
  keywords: [
    "english debate practice",
    "improve english argumentation",
    "english debate vocabulary",
    "english speaking debate practice",
    "ielts speaking part 3 practice",
    "argumentation in english",
    "english discussion practice",
    "defend a position in english",
    "english critical thinking practice",
  ],
};

const config: ModeLandingConfig = {
  slug: "english-debate",
  modeId: "debate",
  h1: "English Debate Practice - Defend a Position Until It Holds",
  intro:
    "The hardest test of fluency isn't telling someone about your weekend. It's defending a position when someone smart pushes back. Pick a topic, take a side. The AI argues the other side as rigorously as it can. You sharpen, or you fold. Free.",
  valueProps: [
    {
      title: "Adversarial, not friendly",
      body: "Other modes are encouraging. This one isn't. The AI looks for holes in your argument, asks for evidence, flags logical leaps, and steelmans the position you didn't pick. You'll feel the difference between 'fluent' and 'persuasive' - they're not the same skill.",
    },
    {
      title: "Vocabulary for argument and concession",
      body: "'I see your point, but…', 'that's a fair concern, however…', 'the evidence actually suggests…', 'I'd push back on that for two reasons'. The phrasing tools that let you disagree without being rude - and concede a point without losing the room.",
    },
    {
      title: "IELTS Speaking Part 3, MBA cases, panel interviews",
      body: "Test situations that ask you to take and defend a position reward this exact skill. Daily debate practice transfers more directly to those settings than ten textbook practice tests. You're training the actual muscle.",
    },
  ],
  bodyParagraphs: [
    "There's a stage of English fluency that almost everyone gets stuck at. You can hold a conversation. You can give a presentation. You can write a clear email. But when someone smart asks 'why?' three times in a row, you start to scramble. The vocabulary is there, the grammar is mostly fine, but the argument falls apart. You retreat to filler ('well, you know, basically...'), you concede prematurely, or you get stubborn and repeat yourself louder.",
    "This is the gap between functional fluency and persuasive fluency. Most language courses don't address it because it's hard to teach in a curriculum format. You can't drill 'think under pressure' the way you can drill 'past simple'. The only way to build it is to actually do it - defend positions, in real time, against someone who's pushing back.",
    "fluentwith's Debate mode is built specifically for that. You pick a topic - anything you have an opinion on, anything from current events, or one of the prompts the AI offers ('remote work is better than office work', 'AI will create more jobs than it destroys', 'taxes on extreme wealth should be much higher'). You take a side. The AI takes the other and argues it as rigorously as it can. You defend your position, respond to counter-arguments, ask for evidence, concede when a point is genuinely good, and stay civil while doing it.",
    "The AI doesn't fold. If your argument is weak, it'll keep poking. If your evidence is anecdotal, it'll ask for studies. If your reasoning has a hidden assumption, it'll surface it. The discomfort is the point - you'll find the seams in your argument that a friendly conversation would never expose.",
    "The post-session report rates four things specific to debate: argumentative clarity (could a listener restate your position?), evidence handling (did you cite anything specific?), concession and steelman (did you fairly engage with the other side?), and register (were you firm without being personal?). Plus the standard speaking metrics. Most users find their first three sessions exposing - they were more confident than their arguments deserved. By session ten, the structured-speaking muscle is real and visible.",
    "Specific use cases this is great for: IELTS Speaking Part 3 prep (the examiner asks abstract questions and pushes for justification), MBA admissions interviews (case-style 'defend your decision' questions), graduate-school admissions (academic-style 'why this approach?' questions), product reviews and design critiques (defending a choice to skeptics), and any high-stakes meeting where someone senior will ask 'why?' more than twice.",
  ],
  faqs: [
    {
      q: "How can I improve my argumentation skills in English?",
      a: "Three things: (1) practice defending positions out loud regularly - argumentation is a verbal skill, not a written one; (2) get pushed back on, not just affirmed - the rigor matters more than the practice volume; (3) learn the specific vocabulary of concession and pivot - 'fair point, but...', 'I'd push back on that...', 'the evidence actually suggests...'. Debate mode is built around exactly this loop.",
    },
    {
      q: "Is this useful for IELTS Speaking Part 3?",
      a: "Yes - Part 3 is essentially abstract debate. The examiner asks questions about social/cultural/economic topics and pushes for justification. Daily debate practice (10-15 minutes, 5 days a week) builds the exact skill: take a position fast, defend it with structured reasoning, handle a follow-up that challenges your premise. Most learners see Part 3 score improvements within 3-4 weeks.",
    },
    {
      q: "What if I don't have strong opinions on the suggested topics?",
      a: "Pick the position you can defend better, not the one you actually hold. Debate practice trains argumentation, not personal conviction. Lawyers do this professionally - they argue both sides depending on whose case they're handling. Treating debate as a craft, not a confession, lets you practice without needing to feel strongly first.",
    },
    {
      q: "How do I disagree politely in English?",
      a: "Three move-types: acknowledge ('that's a fair point'), pivot ('but I'd push back on...'), and reframe ('the way I'd think about it instead is...'). Avoid 'you're wrong' or 'no, but'. Use 'I see it differently' or 'I'd offer a different angle'. The AI uses these phrases naturally so you'll absorb them by repetition.",
    },
    {
      q: "Can the AI argue both sides of the same topic?",
      a: "Yes. Run the same topic twice with you on each side. You'll see how the strongest counter-arguments shift depending on which side starts. This is one of the highest-leverage exercises for IELTS prep - it builds the flexibility to defend either position.",
    },
    {
      q: "Will the AI ever concede that I'm right?",
      a: "Yes, when the argument is genuinely strong. The AI is instructed to never concede prematurely but to acknowledge a strong point when it's made. If you make a clear, evidenced, well-structured argument, you'll feel the rhythm of the debate shift - and the post-session report will flag the moment as a high point.",
    },
  ],
};

export default function EnglishDebateLanding() {
  return <ModeLandingPage config={config} />;
}
