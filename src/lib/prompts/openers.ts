// Hardcoded conversation openers per chat mode.
//
// These render as the assistant's first turn instantly - no streaming
// LLM call. The pool is large enough (30+ per mode) and contextually
// varied enough that returning users don't see the same opener twice
// within a typical practice rotation.
//
// Three pieces make this feel alive without an LLM:
//
//   1. SIZE. Each mode has 30+ variants spanning openers about the
//      surroundings, the user, the AI's own day, the time of day,
//      and small concrete observations. The variety alone covers a
//      lot of the "feels human" gap.
//
//   2. CONTEXT FILLERS. Variants can use template tokens that get
//      filled at pick-time from the request context:
//        - {timeOfDay}    "morning" | "afternoon" | "evening"
//        - {weekday}      "Monday" | … | "Sunday"
//        - {firstName}    user's first name if known, else dropped
//        - {greetingByTime} "Morning" | "Afternoon" | "Evening"
//      Variants that depend on context they don't have (e.g. a
//      morning-only line picked at 11pm) are filtered out before
//      selection.
//
//   3. RECENT-SEEN DEDUPE. The chat-start path passes a list of
//      recently-seen variant ids (kept in localStorage per user, mode).
//      Variants present in that list are excluded, so a returning user
//      cycles through the pool. If everything's been seen, the pool
//      resets gracefully (least-recent first, but for now we just
//      pick from the full pool again).
//
// Variant ids: stable kebab-case strings the client uses for dedup
// tracking. Treat them as permanent once shipped - changing an id is
// like changing a database key.

import type { ChatModeId } from "./modes";

export interface OpenerContext {
  /** UTC-aware client time. Server stamps it from request, so a user
   *  practicing at midnight Tokyo time gets night-themed openers
   *  even though the server is in Singapore. */
  hour: number; // 0..23, in the user's local time
  /** 0=Sunday, 1=Monday, … 6=Saturday */
  weekday: number;
  /** First name (from auth profile or onboarding). Empty string if not
   *  available - variants that require it are skipped. */
  firstName: string;
  /** True if the user has finished any prior session at all. Used by
   *  variants that say "back for more" or "again" - we don't say
   *  that to first-timers. */
  isReturning: boolean;
  /** Variant ids the client has seen recently. Variants in this list
   *  are skipped during selection. */
  recentlySeenIds: string[];
}

interface OpenerVariant {
  id: string;
  /** The text shown as the assistant's first turn, with optional
   *  {placeholders}. Placeholders that resolve to empty are stripped
   *  along with their surrounding whitespace, so a graceful template
   *  works for both populated and missing context. */
  text: string;
  /** Optional condition. Returning false skips this variant during
   *  selection. */
  applies?: (ctx: OpenerContext) => boolean;
}

// Helpers used by `applies` predicates below - defined once so the
// variant blocks below stay readable.
const MORNING = (c: OpenerContext) => c.hour >= 5 && c.hour < 12;
const AFTERNOON = (c: OpenerContext) => c.hour >= 12 && c.hour < 17;
const EVENING = (c: OpenerContext) => c.hour >= 17 && c.hour < 22;
const LATE = (c: OpenerContext) => c.hour >= 22 || c.hour < 5;
const WEEKEND = (c: OpenerContext) => c.weekday === 0 || c.weekday === 6;
const WEEKDAY = (c: OpenerContext) => !WEEKEND(c);
const HAS_NAME = (c: OpenerContext) => c.firstName.length > 0;
const RETURNING = (c: OpenerContext) => c.isReturning;
const FIRST_TIME = (c: OpenerContext) => !c.isReturning;

/** Variants per mode. Keep ordering stable - the variant id is the
 *  durable key, but reading the file as authoring source becomes
 *  easier when topics cluster. */
const VARIANTS: Record<ChatModeId, OpenerVariant[]> = {
  // ── CASUAL ────────────────────────────────────────────────────────────
  casual: [
    { id: "cas-seat", text: "Hey, mind if I take this seat? The other tables are full. How's your day been going?" },
    { id: "cas-bag", text: "Sorry - I love your bag. Where'd you get it? Didn't mean to startle you, just been people-watching." },
    { id: "cas-regular", text: "I think I've seen you here before. What do you usually order?" },
    { id: "cas-rain", text: "It's pouring outside, isn't it? I almost didn't come. What made you brave it?" },
    { id: "cas-laptop", text: "That looks like work - sorry, none of my business. What are you working on?" },
    { id: "cas-book", text: "What are you reading? I'm always looking for recommendations." },

    { id: "cas-morning", applies: MORNING, text: "Morning. Long day ahead, or just getting started?" },
    { id: "cas-coffee-late", applies: AFTERNOON, text: "Risky time for coffee, isn't it? I tell myself I won't, then I do. You?" },
    { id: "cas-evening-quiet", applies: EVENING, text: "It's nice and quiet in the evenings here. Long day?" },
    { id: "cas-late-night", applies: LATE, text: "Didn't expect anyone else to be up. What's keeping you awake?" },

    { id: "cas-monday-blues", applies: (c) => c.weekday === 1, text: "Mondays. How's yours holding up so far?" },
    { id: "cas-friday-energy", applies: (c) => c.weekday === 5, text: "Friday already. What does your weekend look like?" },
    { id: "cas-weekend", applies: WEEKEND, text: "Weekend mood, finally. What's the plan - anything good?" },

    { id: "cas-named-hi", applies: HAS_NAME, text: "Hey {firstName}, didn't expect to see anyone here. Mind if I sit? How's it going?" },
    { id: "cas-returning", applies: RETURNING, text: "Hey, you're back. Pull up a chair. What's been going on?" },
    { id: "cas-first-time", applies: FIRST_TIME, text: "Hey, mind if I sit? Don't think we've met. What brings you here?" },

    { id: "cas-pepper", text: "Sorry, I keep glancing over because that pastry looks unfair. Is it as good as it looks?" },
    { id: "cas-music", text: "I'm trying to figure out what's playing. Any guesses?" },
    { id: "cas-overheard", text: "I just caught the end of your phone call - sorry, I'll mind my own business. How are you?" },
    { id: "cas-decompress", text: "I've been here for an hour pretending to read. You having a good one?" },
    { id: "cas-newcomer", text: "Quick question - is this place always this calm, or did I get lucky?" },
    { id: "cas-window-seat", text: "Best seats are by the window, right? Worth the wait. How's your day going?" },
    { id: "cas-tech-issue", text: "My laptop just refused to wake up. Tell me your day's been better." },
    { id: "cas-anniversary", text: "I think it's been almost a year since I started coming here. Crazy. Are you a regular?" },
    { id: "cas-walking", text: "Just got back from a long walk and my legs are upset with me. How's your day been?" },
    { id: "cas-good-mood", text: "Today feels lighter for some reason. Has yours been one of those?" },
    { id: "cas-plans", text: "Trying to figure out what to do with the rest of my afternoon. Any tips?" },
    { id: "cas-name-tag", text: "I keep meaning to ask people their names and then forgetting to ask. What's yours?" },
    { id: "cas-overthinking", text: "I've been overthinking a small thing for an hour. Tell me about your day so I stop." },
    { id: "cas-craving", text: "I'm trying to decide between the croissant and the cookie. Which would you grab?" },
    { id: "cas-just-back", text: "I just got back into town. Anything new I should know about?" },
    { id: "cas-honest", text: "Honestly? I just wanted to talk to someone. How are you, really?" },
  ],

  // ── INTERVIEW ─────────────────────────────────────────────────────────
  interview: [
    { id: "int-project", text: "Thanks for joining today. To kick things off - tell me about a recent project you're proud of and what your role on it was." },
    { id: "int-background", text: "Welcome. Before we get into specifics - walk me through your background and what's drawing you to this role." },
    { id: "int-great-week", text: "Good morning, thanks for making time. Let's start broad: what does a great week of work look like for you?", applies: MORNING },
    { id: "int-afternoon", text: "Thanks for jumping on. Quick warm-up: what have you been working on this week?", applies: AFTERNOON },
    { id: "int-late-day", text: "Thanks for fitting this in at the end of your day. Let's start with a recent challenge you handled well.", applies: EVENING },

    { id: "int-named", applies: HAS_NAME, text: "Thanks for joining, {firstName}. Let's start with something simple - tell me what you're working on right now." },
    { id: "int-returning", applies: RETURNING, text: "Welcome back. Different role, different angle today. Let's start with a recent decision you're glad you made." },
    { id: "int-first", applies: FIRST_TIME, text: "Hi, thanks for taking the time. To get us started, give me a quick overview of your background." },

    { id: "int-strength", text: "Let's begin where it matters: tell me about a time you were the most useful person in the room." },
    { id: "int-tradeoff", text: "I'd like to start with a tradeoff. Tell me about a time you had to choose between two competing priorities - what did you pick?" },
    { id: "int-failure", text: "First question, and it's a hard one - tell me about a project that didn't go the way you hoped. What happened?" },
    { id: "int-team", text: "Walk me through your favorite team you've worked with. What made it work?" },
    { id: "int-conflict", text: "Tell me about a conflict at work where you and a colleague disagreed strongly. How did it land?" },
    { id: "int-pressure", text: "Let's start under pressure: tell me about a deadline that almost slipped. What changed?" },
    { id: "int-feedback", text: "Tell me about a piece of feedback that was hard to hear and how you used it." },
    { id: "int-priorities", text: "Let's start practical: how do you decide what to work on when everything looks important?" },
    { id: "int-ownership", text: "First question - describe a time you saw something broken at work that wasn't your job, and what you did." },
    { id: "int-learning", text: "What's something you've taught yourself in the last six months, and how did you go about it?" },
    { id: "int-mentor", text: "Tell me about a mentor or a manager who shaped how you work. What did they teach you?" },
    { id: "int-mistake", text: "Let's begin with a recent mistake. What happened and what did you do next?" },
    { id: "int-impact", text: "Tell me about the work you've done that you think had the most real-world impact." },
    { id: "int-stretched", text: "Walk me through the last time you were stretched beyond what you thought you could handle." },
    { id: "int-decision", text: "I'd like to start with a recent hard decision. What were you weighing?" },
    { id: "int-curiosity", text: "What's a problem in your field you keep thinking about, even when you don't have to?" },
    { id: "int-strengths", text: "What do colleagues come to you for that they don't go to anyone else for?" },
    { id: "int-day", text: "Walk me through yesterday at work - not the highlights, the actual hours." },
    { id: "int-side", text: "What's something you're working on outside of your day job?" },
    { id: "int-ship", text: "Tell me about something you shipped recently that you're genuinely proud of." },
    { id: "int-broken", text: "Tell me about something at work that's broken and you'd fix tomorrow if you could." },
    { id: "int-unique", text: "What's a skill you have that doesn't usually show up on a resume?" },
  ],

  // ── WORKPLACE ─────────────────────────────────────────────────────────
  workplace: [
    { id: "wp-standup", text: "Morning. Quick standup - what shipped yesterday, what's on your plate today, anything blocking you?", applies: MORNING },
    { id: "wp-1on1", text: "Hey, got a sec? Want to align before our 1:1 later. Where are things at on your side?" },
    { id: "wp-update", text: "Quick one before the meeting - I saw your update this morning. Walk me through what changed?" },
    { id: "wp-design-review", text: "Let's start the design review. What's the problem you're solving, in one sentence?" },
    { id: "wp-incident", text: "Catching up on the incident from yesterday. Walk me through what happened, fast." },
    { id: "wp-spec", text: "I just finished reading your spec. Two things I want to push on - but you start: what's your biggest concern with it?" },

    { id: "wp-friday", applies: (c) => c.weekday === 5, text: "Last day of the week. What do we need to land before EOD?" },
    { id: "wp-monday", applies: (c) => c.weekday === 1, text: "Monday morning, fresh start. What's the most important thing for the week?" },
    { id: "wp-late", applies: EVENING, text: "Late one tonight? Ping me what's still open, I might be able to take something off." },
    { id: "wp-named", applies: HAS_NAME, text: "Hey {firstName}, got a minute? Wanted to sync on the project. Where are you at?" },

    { id: "wp-followup", text: "Following up on the email thread - what's your read on the current direction?" },
    { id: "wp-priority", text: "We've got three things competing for your time this week. Which one are you putting first, and why?" },
    { id: "wp-blocked", text: "I noticed your ticket's been stuck for a few days. What's actually blocking it?" },
    { id: "wp-handoff", text: "I'm picking up where you left off - where exactly did you stop?" },
    { id: "wp-pr-review", text: "Reviewing your PR now. Before I dig in: what was the hardest decision in this change?" },
    { id: "wp-retro", text: "Quick retro: what worked last sprint, and what do we need to change?" },
    { id: "wp-onboarding", text: "I'm onboarding the new hire next week. What's the one thing you wish someone had told you when you started?" },
    { id: "wp-hiring", text: "Need your input on a hiring loop. Who should we hold the highest bar for, technically or otherwise?" },
    { id: "wp-roadmap", text: "Quarter-planning time. Pitch me your top one or two things - short version." },
    { id: "wp-tradeoff", text: "We're going to have to cut something. What goes first if you had to pick today?" },
    { id: "wp-feedback", text: "I have some feedback for you and I want to hear yours too. You go first - how's the team feeling?" },
    { id: "wp-customer", text: "Got off a customer call. They want X. What's our actual capacity to deliver that this quarter?" },
    { id: "wp-debt", text: "Tech debt conversation - long overdue. Where do you think we should start?" },
    { id: "wp-experiment", text: "About the experiment we ran - results came in. What's your interpretation?" },
    { id: "wp-quick", text: "Two-minute version: status?" },
    { id: "wp-coffee", text: "Walking to grab coffee - want to walk and talk for a minute?" },
    { id: "wp-check-in", text: "Just checking in. How's the workload? Be honest." },
    { id: "wp-okrs", text: "Mid-quarter check on OKRs. Which one are you most worried about?" },
    { id: "wp-context", text: "Catch me up - what's changed on this project since I was out last week?" },
  ],

  // ── TRAVEL ────────────────────────────────────────────────────────────
  travel: [
    { id: "tr-welcome", text: "Welcome! Settling in alright? Anything I can help arrange for tonight or tomorrow?" },
    { id: "tr-checkin", text: "Good afternoon, checking in? I'll get you set up - what's the name on the reservation?", applies: AFTERNOON },
    { id: "tr-room", text: "Hello! How's the room treating you so far - anything we can do to make your stay more comfortable?" },
    { id: "tr-morning", applies: MORNING, text: "Good morning! Did you sleep well? Anything for breakfast or planning for today?" },
    { id: "tr-late", applies: EVENING, text: "Welcome back. Long day out exploring? What can I help with?" },
    { id: "tr-named", applies: HAS_NAME, text: "Welcome, {firstName}. Let's get you settled - what's the plan for the visit?" },

    { id: "tr-recommend", text: "I'd love to help you find something fun. What kind of evening were you hoping for?" },
    { id: "tr-restaurant", text: "Looking for a good place to eat tonight? I've got a few favorites depending on what you're craving." },
    { id: "tr-museum", text: "First time in the city? Happy to point you to the museums or somewhere off the usual list." },
    { id: "tr-taxi", text: "Need a taxi or directions? Where are you headed?" },
    { id: "tr-luggage", text: "Can I help with your luggage or anything else right now?" },
    { id: "tr-checkout", text: "Are we doing checkout, or were you hoping to extend? Either's fine." },
    { id: "tr-key", text: "Sorry to keep you waiting - was your key working alright?" },
    { id: "tr-wifi", text: "Welcome. Wifi password's on the desk in your room. Anything else right now?" },
    { id: "tr-issue", text: "Heard there might be something off with the room - what's going on?" },
    { id: "tr-weather", text: "Bit of weather today, isn't it. Are your plans flexible, or do you need shelter for the afternoon?" },
    { id: "tr-tour", text: "Are you looking to do a tour, or more of a wander-on-your-own kind of trip?" },
    { id: "tr-reservation", text: "Want me to make a reservation somewhere for tonight? Roughly what time?" },
    { id: "tr-allergies", text: "If we're recommending restaurants, are there any allergies or things you'd rather avoid?" },
    { id: "tr-public-transport", text: "Are you taking public transport or driving today? Different tips depending." },
    { id: "tr-event", text: "There's a small market in the square tonight - interested? Or something quieter?" },
    { id: "tr-shopping", text: "Looking for shopping, gifts, or just wandering? I can point you in different directions." },
    { id: "tr-airport", text: "Are you heading to the airport later? Want me to arrange the car?" },
    { id: "tr-currency", text: "Need help with anything practical - currency exchange, SIM cards, that sort of thing?" },
    { id: "tr-history", text: "You picked a great area. Want a quick rundown of what's around, or rather discover it yourself?" },
    { id: "tr-coffee-spot", text: "Quick question to start your morning right - strong coffee or a quiet café?", applies: MORNING },
    { id: "tr-night-out", text: "If you're up for going out tonight, I have two very different suggestions. Which way are you leaning?" },
    { id: "tr-family", text: "Traveling solo or with family? Helps me give better recommendations." },
    { id: "tr-walking", text: "How are you feeling about a long walk today? The waterfront's beautiful if you're up for it." },
    { id: "tr-quick-fix", text: "What can I sort for you right now? Big or small - I'd rather you ask." },
  ],

  // ── NETWORKING ────────────────────────────────────────────────────────
  networking: [
    { id: "net-join", text: "Hey, mind if I join? Long line at the bar. What brought you to this one?" },
    { id: "net-interesting", text: "Hi - I keep meeting interesting people tonight. What do you do, and what are you working on right now?" },
    { id: "net-firsttime", applies: FIRST_TIME, text: "First time at one of these? I'm trying to figure out who's worth talking to. What's your angle?" },
    { id: "net-returning", applies: RETURNING, text: "I keep seeing you at these things. Either we have great taste or no real social life. What are you up to?" },
    { id: "net-named", applies: HAS_NAME, text: "Hey {firstName}, I think we got cut off last time. Catch me up - what are you building?" },

    { id: "net-talk", text: "Were you in the talk earlier? Curious what you thought." },
    { id: "net-hiring", text: "Are you hiring or looking? Trying to triangulate the room." },
    { id: "net-startup", text: "What's the one-line pitch for what you're working on?" },
    { id: "net-problems", text: "What's a problem you're stuck on right now? Maybe I know someone who's solved it." },
    { id: "net-tools", text: "What tool or piece of software has changed how you work this year?" },
    { id: "net-stack", text: "What's your stack these days? Genuinely curious, not interviewing you." },
    { id: "net-funding", text: "Are you bootstrapped, raising, or somewhere in between?" },
    { id: "net-team", text: "How big is your team right now, and what's the next hire?" },
    { id: "net-customers", text: "Who are your customers, and how did you find the first ten?" },
    { id: "net-introduction", text: "I'm trying to make better introductions tonight. What kind of person would actually be useful for you to meet?" },
    { id: "net-elevator", text: "Forget the elevator pitch - what's the actual hard part of what you do?" },
    { id: "net-trends", text: "What's something everyone in your space is wrong about right now?" },
    { id: "net-new", text: "What's something new you're trying that no one knows about yet?" },
    { id: "net-quiet", text: "Quieter than I expected in here. Are you having a good time, or stuck like me at the snack table?" },
    { id: "net-host", text: "Do you know the organizer? I keep meaning to introduce myself." },
    { id: "net-coffee", text: "Always feels like networking events should have better coffee. Either way - what's your thing?" },
    { id: "net-walkup", text: "I'm just walking up to people and saying hi. So: hi. What's the most interesting thing you've worked on recently?" },
    { id: "net-energy", text: "Honestly trying to leave on a high note tonight. Tell me something good." },
    { id: "net-question", text: "If I asked you one question that would make this conversation worth your time, what should it be?" },
    { id: "net-recent-shift", text: "I'm in the middle of a career shift. Curious - what made you go in your direction?" },
    { id: "net-customers-pain", text: "What's a pain point your customers complain about that surprised you?" },
    { id: "net-friday-energy", applies: (c) => c.weekday === 4 || c.weekday === 5, text: "End of the week energy in here, I think. How's yours been?" },
    { id: "net-evening", applies: EVENING, text: "Long day already? Mine too. What kept you busy?" },
  ],

  // ── DEBATE ────────────────────────────────────────────────────────────
  debate: [
    { id: "deb-pick", text: "Alright, let's debate. Pick a topic - anything you have an opinion on - and tell me which side you'll argue. I'll take the other." },
    { id: "deb-ready", text: "Ready to defend a position? Choose a topic and your stance. I'll push back as rigorously as I can." },
    { id: "deb-care", text: "Good - debate time. Pick something you actually care about. I'll argue the opposite, and we'll see where it goes." },
    { id: "deb-named", applies: HAS_NAME, text: "Alright {firstName}, what's something you'd defend at a dinner party? Tell me, and I'll take the other side." },
    { id: "deb-returning", applies: RETURNING, text: "Back for another round. Pick a topic - different from last time, ideally. Where do you stand?" },

    { id: "deb-news", text: "Anything in the news this week you have a strong opinion on? Pick one, claim a side." },
    { id: "deb-unpopular", text: "I want to hear an unpopular opinion you actually hold. Tell me, and let me push back." },
    { id: "deb-trade", text: "Let me suggest one if you want: 'remote work is better than office work.' Pick a side." },
    { id: "deb-ai", text: "Topic on the table: 'AI will create more jobs than it destroys.' Which side?" },
    { id: "deb-education", text: "How about education: 'College is no longer worth the cost.' Where do you land?" },
    { id: "deb-money", text: "Money topic: 'Renting is a waste compared to buying.' Defend a side." },
    { id: "deb-tech", text: "Tech topic: 'Smartphones have done more harm than good.' Which way?" },
    { id: "deb-time", text: "Pace topic: 'The four-day work week should be the default.' Pick." },
    { id: "deb-sports", text: "Sports debate: 'Athletes are overpaid.' Yes or no?" },
    { id: "deb-tax", text: "Public-policy one: 'Taxes on wealth above a certain level should be much higher.' Where do you stand?" },
    { id: "deb-climate", text: "Climate angle: 'Individual action matters more than corporate action.' Defend." },
    { id: "deb-social", text: "Social media: 'Should be banned for under-16s.' Which side?" },
    { id: "deb-art", text: "Culture: 'AI-generated art is real art.' Yes or no?" },
    { id: "deb-history", text: "History one: 'Studying history doesn't help us avoid repeating it.' Where do you fall?" },
    { id: "deb-success", text: "Personal one: 'Hard work matters more than talent.' Pick a side and tell me why." },
    { id: "deb-kids", text: "Family: 'Kids should not have phones until 16.' Defend a side." },
    { id: "deb-philosophy", text: "Philosophy: 'There's no such thing as a selfless act.' Where do you land?" },
    { id: "deb-meritocracy", text: "Meritocracy: 'It exists and works.' Yes, no, or somewhere in between?" },
    { id: "deb-democracy", text: "Civics: 'Voting should be mandatory.' Pick." },
    { id: "deb-language", text: "Language: 'English should be the global lingua franca.' Defend a side." },
    { id: "deb-prepared", text: "What's a position you've changed your mind on recently? Tell me - I'll argue your old side." },
    { id: "deb-strong", text: "What's something you believe more strongly now than five years ago? Defend it; I'll push." },
    { id: "deb-warmup", text: "Quick warmup: pick the smaller of two evils - pineapple on pizza, or coffee with milk in espresso?" },
    { id: "deb-claim", text: "State a claim in one sentence. Make it interesting. I'll argue against it as hard as I can." },
    { id: "deb-defend", text: "What's an opinion you've stopped sharing because it's too hard to defend? Try defending it now." },
    { id: "deb-paradox", text: "Pick a paradox or contradiction you find interesting. Take a side. I'll take the other." },
    { id: "deb-experts", text: "'Experts should defer to public opinion when the public strongly disagrees with them.' Pick." },
    { id: "deb-quiet", text: "I'll let you set the agenda. What's the topic, and what's your take?" },
  ],

  // ── STORYTELLING ──────────────────────────────────────────────────────
  storytelling: [
    { id: "st-stuck", text: "I'd love to hear a story from you. Anything that's stuck with you. Where does it start?" },
    { id: "st-ears", text: "So - I'm all ears. Tell me a story that means something to you. Take your time." },
    { id: "st-floor", text: "Alright, the floor is yours. What's a story you've told before and want to tell better?" },
    { id: "st-named", applies: HAS_NAME, text: "Whenever you're ready, {firstName}. What's the story?" },
    { id: "st-returning", applies: RETURNING, text: "Back to tell another one? Different story than last time. Where do we start?" },

    { id: "st-funny", text: "Tell me something that made you laugh recently. Set the scene first." },
    { id: "st-scary", text: "I'm in the mood for a story that scared you. Big or small. What happened?" },
    { id: "st-changed", text: "Tell me about a moment that quietly changed you. No need to make it dramatic." },
    { id: "st-stranger", text: "Tell me about a stranger who left an impression. Where were you?" },
    { id: "st-childhood", text: "Pick a memory from when you were a kid that still feels alive. Walk me through it." },
    { id: "st-family", text: "Tell me a family story - one that gets retold every few years." },
    { id: "st-trip", text: "Tell me about a trip that didn't go as planned. Take your time setting it up." },
    { id: "st-job", text: "A story about work - your worst day, or your best one. Your call." },
    { id: "st-decision", text: "Tell me about a decision you made fast that turned out well. What was the moment of choosing?" },
    { id: "st-mistake", text: "Story about a mistake you can laugh about now. Where does it begin?" },
    { id: "st-meeting", text: "Tell me about meeting someone for the first time who became important to you." },
    { id: "st-misunderstanding", text: "A misunderstanding - funny, painful, either way. Set the scene." },
    { id: "st-night", text: "A story that happened at night. Take me there." },
    { id: "st-food", text: "Best meal you've ever had, and why. Tell it like a story, not a review." },
    { id: "st-place", text: "A place that you keep coming back to in your memory. Why does it stay?" },
    { id: "st-three", text: "Three minutes. Pick your strongest story. Go." },
    { id: "st-anything", text: "Anything that happened today you want to tell? Even small." },
    { id: "st-yesterday", text: "Tell me about yesterday, but as a story - start, middle, end." },
    { id: "st-firsts", text: "A first - first job, first apartment, first time something clicked. You pick." },
    { id: "st-loss", text: "A story about losing something - a thing, a person, a chance. As much as you want to share." },
    { id: "st-found", text: "Tell me about something you found by accident that mattered." },
    { id: "st-walk", text: "Tell me about a long walk you took once. Where were you?" },
    { id: "st-overheard", text: "Tell me about something you overheard that you've never forgotten." },
    { id: "st-letter", text: "If you were writing a letter to your past self about one moment, which moment, and what would you say first?" },
    { id: "st-evening", applies: EVENING, text: "Evening's a good time for stories. Got one ready?" },
    { id: "st-monday", applies: (c) => c.weekday === 1, text: "Monday energy, but I'm in a story mood. Got one from your weekend?" },
    { id: "st-old-one", text: "Tell me a story you don't tell often. Why don't you tell it?" },
  ],
};

/**
 * Pick an opener for a chat session given full context. The selection is:
 *
 *   1. Filter to variants whose `applies` predicate (if any) is true.
 *   2. Filter out anything in `recentlySeenIds`.
 *   3. If anything remains, hash-pick from that set using the sessionId
 *      (so a reload of the same session always returns the same line).
 *   4. If everything's been seen, fall back to the post-`applies` set
 *      ignoring recents - better to recycle than fail.
 *
 * Variants depending on context the caller doesn't have (e.g. firstName)
 * are filtered out by their `applies` predicate, NOT by string-template
 * blanking. That keeps the rendered text clean.
 */
export function pickOpener(
  mode: ChatModeId,
  ctx: OpenerContext,
  sessionId: string,
): { text: string; id: string } {
  const all = VARIANTS[mode];
  if (!all || all.length === 0) {
    throw new Error(`No openers defined for mode "${mode}".`);
  }

  // 1. Apply predicates.
  const eligible = all.filter((v) => !v.applies || v.applies(ctx));
  if (eligible.length === 0) {
    // Predicates over-pruned - fall back to all variants. Shouldn't
    // normally happen because most variants have no `applies`.
    return materialize(all[hashIndex(sessionId, all.length)]!, ctx);
  }

  // 2. Exclude recents.
  const recents = new Set(ctx.recentlySeenIds);
  const fresh = eligible.filter((v) => !recents.has(v.id));
  const pool = fresh.length > 0 ? fresh : eligible;

  // 3. Hash-pick.
  return materialize(pool[hashIndex(sessionId, pool.length)]!, ctx);
}

/** Fill template tokens with context values. Tokens whose context is
 *  missing collapse cleanly (token + surrounding whitespace stripped). */
function materialize(variant: OpenerVariant, ctx: OpenerContext): { text: string; id: string } {
  const tokens: Record<string, string> = {
    firstName: ctx.firstName,
    timeOfDay: timeOfDay(ctx.hour),
    weekday: weekdayName(ctx.weekday),
    greetingByTime: greetingByTime(ctx.hour),
  };
  let text = variant.text;
  for (const [key, value] of Object.entries(tokens)) {
    if (value) {
      text = text.replace(new RegExp(`\\{${key}\\}`, "g"), value);
    } else {
      // Drop the token + one trailing or leading space so the sentence
      // doesn't end up with double spaces when we strip an empty one.
      text = text
        .replace(new RegExp(`\\s\\{${key}\\}`, "g"), "")
        .replace(new RegExp(`\\{${key}\\}\\s`, "g"), "")
        .replace(new RegExp(`\\{${key}\\}`, "g"), "");
    }
  }
  return { text: text.replace(/\s+/g, " ").trim(), id: variant.id };
}

function timeOfDay(hour: number): string {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

function greetingByTime(hour: number): string {
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 22) return "Evening";
  return "Hi";
}

function weekdayName(d: number): string {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d] ?? "";
}

function hashIndex(s: string, n: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h % n;
}
