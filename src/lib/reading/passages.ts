// Curated passage library for reading practice.
//
// 25 hand-picked passages bucketed by CEFR level (A2..C1) and topic. Each
// passage is 100-220 words — short enough to read in 60-90 seconds at a
// natural pace, long enough to surface real pronunciation patterns.
//
// Adding a new passage = add a new entry. No DB row needed; passages are
// referenced by id in reading_attempts.
//
// Picking the right passage at runtime: the picker filters by level (default
// = user's defaultDifficulty) and optionally by topic, then random-shuffles
// the matching set. The user can tap "Try a different one" to reshuffle.

export type ReadingLevel = "beginner" | "intermediate" | "advanced";
export type ReadingTopic =
  | "story"
  | "news"
  | "business"
  | "casual"
  | "motivational"
  | "dialogue"
  | "tech"
  | "travel";

export interface ReadingPassage {
  id: string;
  level: ReadingLevel;
  topic: ReadingTopic;
  title: string;
  /** Plain text. Sentences separated by \n for natural teleprompter line breaks. */
  text: string;
  /** Speaking targets for this passage. The teleprompter starts at `targetWpm`,
   *  user can adjust 60-180. The pacing score uses these bounds. */
  targetWpm: number;
}

export const READING_PASSAGES: ReadingPassage[] = [
  // ─── BEGINNER (~A2-B1) ─────────────────────────────────────────────────
  {
    id: "morning-coffee",
    level: "beginner",
    topic: "casual",
    title: "Morning coffee",
    targetWpm: 110,
    text: `Every morning, I wake up and walk to the kitchen. I make a cup of coffee with milk and a little sugar.
I sit by the window and watch the street outside. Sometimes a neighbor walks by with a small brown dog.
The coffee tastes warm and a bit bitter. I read the news on my phone for ten or fifteen minutes.
After that, I take a slow shower, get dressed, and start my day. It's a simple habit, but I look forward to it every single morning.`,
  },
  {
    id: "lost-keys",
    level: "beginner",
    topic: "story",
    title: "The lost keys",
    targetWpm: 115,
    text: `Yesterday, I lost my keys. I looked everywhere — in my bag, in my coat, in the kitchen, and even in the fridge.
I was sure I had put them on the table when I came home, but they were not there.
After thirty minutes of looking, I sat down on the sofa to think. Then I felt something small under the cushion.
It was the keys! I was so happy. I made a promise to myself: from now on, I will always put my keys in the same place when I come home.`,
  },
  {
    id: "weekend-plans",
    level: "beginner",
    topic: "dialogue",
    title: "Weekend plans",
    targetWpm: 120,
    text: `"Hey, what are you doing this weekend?"
"I'm not sure yet. Maybe I'll go to the park if the weather is nice. What about you?"
"My sister is coming to visit. We're going to try that new Italian place on Main Street."
"Oh, the one with the red door? I've heard the pasta is great."
"Yeah, that one. You should come with us if you're free."
"Thanks! I'd like that. Just text me the time and I'll be there."`,
  },
  {
    id: "the-package",
    level: "beginner",
    topic: "story",
    title: "The mystery package",
    targetWpm: 110,
    text: `When I came home from work, there was a small brown package by the door. It had no name on it, only my address.
I picked it up carefully. It was light, almost empty. I shook it gently and heard a soft sound, like paper moving.
Inside the apartment, I cut the tape with scissors. There was a card and a small wooden bird, painted in bright colors.
The card said: "From an old friend. I hope this makes you smile." I didn't know who sent it, but I smiled. It was a kind gift, and the bird is now on my shelf, near the window.`,
  },
  {
    id: "first-job",
    level: "beginner",
    topic: "story",
    title: "My first job",
    targetWpm: 115,
    text: `My first job was at a small bookstore on the corner of my street. I was sixteen years old, and I was very nervous on the first day.
The owner was a quiet woman named Mrs. Park. She showed me how to use the cash register, where to find each book, and how to talk to customers.
At first, I made many mistakes. I gave the wrong change once, and another time I couldn't find a book that was right in front of me.
But after a few weeks, I felt comfortable. I learned that being patient and asking questions was more important than being perfect.`,
  },

  // ─── INTERMEDIATE (~B1-B2) ──────────────────────────────────────────────
  {
    id: "remote-work",
    level: "intermediate",
    topic: "business",
    title: "The shift to remote work",
    targetWpm: 140,
    text: `Over the past few years, the way we work has changed dramatically. Many companies that once required everyone to be in the office have shifted, partly or fully, to remote arrangements.
For employees, this has brought clear benefits: shorter commutes, more flexibility, and the ability to design their day around their lives instead of the other way around.
But it has also introduced new challenges. Teams now need to communicate more deliberately. The casual hallway conversation that used to happen naturally has been replaced by scheduled video calls and chat threads.
The companies that handle this transition best are the ones that don't simply move office habits online — they rethink how work gets done.`,
  },
  {
    id: "deep-sleep",
    level: "intermediate",
    topic: "news",
    title: "Why deep sleep matters",
    targetWpm: 145,
    text: `Recent research has reinforced what doctors have suspected for decades: deep sleep isn't just about feeling rested.
During the deepest stages of sleep, the brain performs a kind of cleaning process. It clears out proteins that build up during the day — the same proteins linked to long-term cognitive decline.
This is why people who consistently get less than six hours of sleep show measurable drops in attention, memory, and decision-making within just a few days.
The fix is less complicated than most products suggest. Going to bed at roughly the same time each night, keeping the bedroom cool and dark, and avoiding screens for the last hour before sleep — these small habits do more than any supplement on the market.`,
  },
  {
    id: "interview-tip",
    level: "intermediate",
    topic: "business",
    title: "The best interview answer",
    targetWpm: 140,
    text: `When candidates are asked to describe a project they're proud of, most people make the same mistake. They list everything they did, in chronological order, without explaining why any of it mattered.
The strongest answers do something different. They start with the problem — what was actually broken or stuck. Then they describe the specific role the candidate played, not the team's role. Finally, they end with a measurable outcome.
This structure isn't a trick. It's how good engineering and business stories naturally work: situation, action, result. Practice telling one project's story this way, out loud, and time yourself. If you can't do it in ninety seconds, you're including details the interviewer doesn't need.`,
  },
  {
    id: "learning-language",
    level: "intermediate",
    topic: "motivational",
    title: "How adults actually learn languages",
    targetWpm: 140,
    text: `One of the most stubborn myths about language learning is that adults can't do it well. Children supposedly absorb languages effortlessly while adults struggle with grammar and accents.
The reality is more interesting. Adults actually pick up vocabulary and grammar faster than children — they have more cognitive tools and life context. What adults lose is the willingness to sound silly while they're learning.
A four-year-old who says "I goed to the park" doesn't feel embarrassed. A thirty-year-old who makes the same mistake often stops talking entirely.
The adults who become fluent fastest are the ones who give themselves permission to be wrong, out loud, every single day. The grammar takes care of itself once the mouth starts moving.`,
  },
  {
    id: "the-walk-home",
    level: "intermediate",
    topic: "story",
    title: "The walk home",
    targetWpm: 135,
    text: `It had been a long day at work, and I decided to walk home instead of taking the train. The streets were quieter than usual. A light rain had just stopped, and everything smelled clean.
I noticed things I usually missed when I was rushing — the warm light from a small bakery on the corner, an old man feeding pigeons in front of a bookstore, two children laughing at something only they could see.
By the time I reached my apartment, the tiredness from the morning had faded. Sometimes, slowing down is the most useful thing you can do at the end of a hard day. The walk took forty minutes, but it gave back something my schedule had been quietly stealing for weeks.`,
  },
  {
    id: "team-meeting",
    level: "intermediate",
    topic: "business",
    title: "Running a useful meeting",
    targetWpm: 145,
    text: `Most meetings fail before they start. There's no clear agenda, no decision being made, and no one assigned to follow up afterward.
The fix is almost embarrassingly simple. Before scheduling a meeting, write one sentence describing the decision you want to leave with. If you can't write that sentence, the meeting probably shouldn't happen — a written update would do the same job in five minutes.
If a meeting is the right format, share that one-sentence goal at the top. Spend the first two minutes confirming everyone agrees that's the question. Then keep redirecting back to it whenever the conversation drifts.
A thirty-minute meeting that ends with a clear decision is worth more than three hours of friendly discussion that resolves nothing.`,
  },
  {
    id: "first-trip",
    level: "intermediate",
    topic: "travel",
    title: "My first trip alone",
    targetWpm: 135,
    text: `The first time I traveled alone, I was twenty-two. I flew to a city where I didn't speak the language and didn't know anyone.
The first two days were genuinely hard. I got lost trying to find a small museum, ordered something I couldn't eat at a restaurant, and missed a bus because I didn't understand the announcement.
But by day three, something shifted. I stopped trying to do everything I had planned and just started walking. I had coffee in a place with no English menu. I asked a stranger for directions using mostly hand gestures, and he walked with me for ten minutes to make sure I got there.
That trip taught me something I couldn't have learned at home: most discomfort isn't dangerous, it's just unfamiliar.`,
  },
  {
    id: "habit-trick",
    level: "intermediate",
    topic: "motivational",
    title: "The habit trick",
    targetWpm: 145,
    text: `Most people try to build new habits by relying on motivation. They start strong, miss a few days, feel guilty, and quit.
The trick that actually works is much smaller. Pick the habit you want, then attach it to something you already do every day. Want to read more? Read for five minutes right after you brush your teeth at night. Want to exercise? Do ten push-ups before your morning coffee — not after, before.
The new habit borrows the reliability of the old one. You don't need willpower to brush your teeth, so the reading hitches a ride.
Within two months, you stop noticing the habit at all. It's just part of the day, like the existing routine it's attached to.`,
  },
  {
    id: "ai-and-work",
    level: "intermediate",
    topic: "tech",
    title: "AI and the workplace",
    targetWpm: 145,
    text: `The conversation about AI in the workplace tends to swing between two extremes. Some people insist it will replace most jobs within a decade. Others claim it's all hype and won't change much.
Both views miss the real shift. AI tools aren't replacing entire jobs — they're rearranging which parts of jobs are valuable. The work that involved drafting first versions, summarizing documents, or assembling data is becoming faster. The work that involves judgment, taste, and knowing which question to ask next is becoming more important.
The professionals who thrive will be the ones who treat AI as a fast, sometimes wrong, very capable assistant. They won't trust it blindly, and they won't refuse to use it. They'll learn what it's good at, and adjust.`,
  },

  // ─── ADVANCED (~B2-C1) ──────────────────────────────────────────────────
  {
    id: "the-paradox-of-choice",
    level: "advanced",
    topic: "news",
    title: "The paradox of choice",
    targetWpm: 165,
    text: `It seems intuitive that having more options should make us happier. After all, more choices mean a better chance of finding something that fits exactly what we want.
Yet decades of research suggest the opposite. Beyond a fairly small number of options, additional choice begins to feel like a burden. We become more anxious before deciding, less satisfied with whatever we end up with, and more likely to second-guess ourselves afterward.
This isn't merely a psychological curiosity. It has practical consequences for how products are designed, how restaurants build their menus, and how companies present benefits to employees. The most thoughtful designers don't try to maximize choice; they curate it. They understand that a well-chosen short list almost always serves people better than an exhaustive one.`,
  },
  {
    id: "honest-feedback",
    level: "advanced",
    topic: "business",
    title: "The art of honest feedback",
    targetWpm: 160,
    text: `Most professionals say they want honest feedback, but very few actually do. What they want is feedback that confirms their existing self-image while polishing a few rough edges.
Genuinely useful feedback often disrupts that self-image. It points out a pattern the person hasn't seen, or names a weakness they've been actively avoiding. Delivering this kind of feedback well is a real skill — and so is receiving it without becoming defensive.
The best feedback culture isn't built on bluntness. It's built on a shared assumption that growth requires accurate information about reality. When that assumption is established at the top, criticism stops feeling like a personal attack and starts feeling like a gift, even when it stings.
The teams that nail this consistently outperform teams whose members are simply more talented in isolation.`,
  },
  {
    id: "future-of-cities",
    level: "advanced",
    topic: "news",
    title: "The future of cities",
    targetWpm: 165,
    text: `Cities have always been engines of opportunity, but the version of the city we inherited from the twentieth century is showing strain. Housing costs in the most desirable metros have decoupled from local wages. Long commutes have become routine for people who can't afford to live near where they work.
Solutions exist, but they require political courage. Reducing zoning restrictions allows more homes to be built where people actually want to live. Investing in fast, frequent transit connects formerly isolated neighborhoods to the urban core. Taxing land rather than buildings discourages speculation and encourages productive use.
None of this is technically difficult. The difficulty is that incumbent homeowners benefit from current scarcity, and reform requires convincing them that abundance is in their long-term interest as well.`,
  },
  {
    id: "scientific-method",
    level: "advanced",
    topic: "tech",
    title: "What the scientific method actually requires",
    targetWpm: 170,
    text: `Outside of laboratories, "the scientific method" is often invoked as if it were a checklist: form a hypothesis, run an experiment, draw a conclusion. But working scientists describe something messier and more demanding.
The hard part isn't running an experiment. It's noticing when your favorite idea has been refuted by the data and updating accordingly. The instinct in every other domain — politics, business, personal life — is to interpret ambiguous results as confirmation of what you already believed. Science demands the opposite, and that demand is why progress is genuinely difficult.
What separates a working scientist from a smart amateur isn't access to equipment or knowledge of techniques. It's the trained habit of taking your own conclusions seriously enough to try to prove them wrong, and respecting the data when it succeeds.`,
  },
  {
    id: "boredom-creativity",
    level: "advanced",
    topic: "motivational",
    title: "On boredom and creativity",
    targetWpm: 160,
    text: `For most of human history, idle moments were simply part of the day. Waiting in a queue, sitting on a train, walking to work — these were periods when the mind drifted, made unexpected connections, and occasionally produced something useful.
Smartphones have nearly eliminated these moments. Every brief pause is now an opportunity to scroll, refresh, consume. The mental discomfort of having nothing to do has been engineered out of daily life, and we've barely noticed what we lost in exchange.
A growing body of research suggests that boredom isn't merely the absence of stimulation. It's a productive state that primes the brain for original thinking. Children who are forced to sit through dull moments invent stories. Adults who reclaim their walks to and from places find their best ideas arriving unannounced.
The question worth asking isn't whether to give up your phone — it's whether you've left any space at all for the thoughts that only show up when you're bored.`,
  },
  {
    id: "compounding-careers",
    level: "advanced",
    topic: "business",
    title: "Compounding in careers",
    targetWpm: 170,
    text: `Most career advice treats jobs as discrete events: take the higher salary, take the better title, take the bigger company. But the most successful careers, viewed in retrospect, look much less like a series of clever moves and much more like patient compounding in a single direction.
The compounding effect comes from depth, not breadth. Each year spent going deeper into a problem area, a skill, or a network produces returns that accelerate. The early years feel slow because the compounding base is small. The middle years are deceptive — your output looks similar to peers who are job-hopping, but you're building leverage they aren't.
By year ten or fifteen, the gap is striking and difficult to close. The colleague who chose breadth has seen a lot. The one who chose depth understands something almost no one else does. In a world that increasingly rewards expertise, the second outcome is almost always more valuable.`,
  },
  {
    id: "hard-conversations",
    level: "advanced",
    topic: "business",
    title: "Hard conversations at work",
    targetWpm: 165,
    text: `Most workplace problems aren't caused by malice or incompetence. They're caused by a hard conversation that should have happened months ago and didn't.
The longer that conversation is delayed, the more weight it accumulates. By the time it finally takes place, both sides have rehearsed their version of events, hardened their positions, and forgotten the small adjustments that would have resolved the original issue easily.
The professionals who navigate organizations well share a counterintuitive habit: they have the awkward conversation almost as soon as the discomfort arrives. They name the issue plainly, focus on specific behavior rather than character, and stay genuinely curious about the other person's perspective.
This skill is rarely taught, and it doesn't come naturally to anyone. But the cost of not developing it is paid in slow-motion: relationships erode, trust evaporates, and small problems become structural.`,
  },
  {
    id: "trust-design",
    level: "advanced",
    topic: "tech",
    title: "Designing for trust",
    targetWpm: 165,
    text: `Trust is the most expensive thing a product can buy and the cheapest thing it can lose. Users extend it slowly, on the basis of countless small signals: how a sign-up form is worded, whether a confirmation email arrives quickly, what happens when something goes wrong.
Most product teams optimize for the happy path — the experience when everything works. The teams that build durable trust spend disproportionate time on the unhappy path. They write the error messages a real human would write. They respond to support emails personally, especially when they don't have to. They tell users when they messed up, before users notice.
This work isn't measurable in a quarterly review. It shows up in retention curves a year later, and in word-of-mouth a decade later. The companies that grow into household names usually got the unglamorous parts right when nobody was watching.`,
  },
  {
    id: "the-train-window",
    level: "advanced",
    topic: "story",
    title: "The train window",
    targetWpm: 155,
    text: `The train pulled out of the station at exactly nine o'clock, and for the next four hours, the window beside her would be the only thing she'd really look at.
Outside, the landscape shifted in a way that always struck her as both predictable and surprising. Towns gave way to fields, fields to forest, forest back to towns. Rivers appeared and disappeared. Bridges crossed roads carrying cars that, briefly, were going somewhere too.
She had bought a paperback novel for the trip and had every intention of reading it. But she found, as she always did, that the window pulled her attention away. The book sat unopened in her lap, and she felt something close to contentment about it. There was nothing to do, nowhere to be, and for the next four hours, that was the entire point.`,
  },
  {
    id: "deciding-quickly",
    level: "advanced",
    topic: "motivational",
    title: "Deciding quickly",
    targetWpm: 170,
    text: `Decision-making advice almost always emphasizes the importance of careful thought. Take your time. Weigh the alternatives. Sleep on it. This advice is excellent for the small minority of decisions that are genuinely irreversible — but those are rarer than people think.
For the overwhelming majority of decisions, the cost of indecision is higher than the cost of choosing wrong. While you're still deciding which path to take, you're not gathering information from any of them. Once you commit, the world responds, and the world's response is almost always more useful than another week of internal deliberation.
The professionals who move fastest aren't the ones who think the least. They're the ones who've learned to recognize, quickly, which decisions deserve real thought and which can be resolved by simply picking a direction and starting to walk.`,
  },
];

// ─── Helpers ───────────────────────────────────────────────────────────────

export const READING_TOPICS: { id: ReadingTopic; label: string }[] = [
  { id: "story", label: "Story" },
  { id: "news", label: "News" },
  { id: "business", label: "Business" },
  { id: "casual", label: "Casual" },
  { id: "motivational", label: "Motivational" },
  { id: "dialogue", label: "Dialogue" },
  { id: "tech", label: "Tech" },
  { id: "travel", label: "Travel" },
];

export const READING_LEVELS: { id: ReadingLevel; label: string }[] = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export function getPassage(id: string): ReadingPassage | undefined {
  return READING_PASSAGES.find((p) => p.id === id);
}

export function pickPassages(filter: { level?: ReadingLevel; topic?: ReadingTopic }): ReadingPassage[] {
  return READING_PASSAGES.filter(
    (p) =>
      (!filter.level || p.level === filter.level) && (!filter.topic || p.topic === filter.topic),
  );
}

/** Deterministic word count from passage text, used for WPM math. */
export function countPassageWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}
