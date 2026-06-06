export type ModeId =
  | "casual"
  | "interview"
  | "workplace"
  | "travel"
  | "networking"
  | "debate"
  | "storytelling"
  | "reading"
  | "video";

export type Difficulty = "beginner" | "intermediate" | "advanced";

export interface ModeMeta {
  id: ModeId;
  label: string;
  oneLiner: string;
  iconKey: string;
  /** Soft accent class applied to the mode card. */
  accent: "coral" | "violet" | "sky" | "amber" | "emerald" | "rose" | "indigo" | "teal";
}

export const MODES: ModeMeta[] = [
  {
    id: "casual",
    label: "Casual chat",
    oneLiner: "Coffee-shop small talk with a friend",
    iconKey: "Coffee",
    accent: "coral",
  },
  {
    id: "interview",
    label: "Job interview",
    oneLiner: "Behavioral interview, STAR-format follow-ups",
    iconKey: "Briefcase",
    accent: "indigo",
  },
  {
    id: "workplace",
    label: "Workplace",
    oneLiner: "Standups, 1:1s, sprint planning",
    iconKey: "Users",
    accent: "violet",
  },
  {
    id: "travel",
    label: "Travel",
    oneLiner: "Hotels, taxis, asking for help abroad",
    iconKey: "Plane",
    accent: "sky",
  },
  {
    id: "networking",
    label: "Networking",
    oneLiner: "Meetups, conferences, intro chats",
    iconKey: "Sparkles",
    accent: "amber",
  },
  {
    id: "debate",
    label: "Debate",
    oneLiner: "Take a side, defend it, persuade",
    iconKey: "Swords",
    accent: "rose",
  },
  {
    id: "storytelling",
    label: "Storytelling",
    oneLiner: "Tell a story, hold an audience",
    iconKey: "BookOpen",
    accent: "emerald",
  },
  {
    id: "reading",
    label: "Reading aloud",
    oneLiner: "Read passages on a teleprompter and get scored",
    iconKey: "ScrollText",
    accent: "sky",
  },
  {
    id: "video",
    label: "Video",
    oneLiner: "Tap words, save meanings, build vocab from real videos",
    iconKey: "Youtube",
    accent: "teal",
  },
];

export const DIFFICULTIES: { id: Difficulty; label: string; blurb: string }[] = [
  { id: "beginner", label: "Beginner", blurb: "Simple words, slow pace, gentle prompts" },
  { id: "intermediate", label: "Intermediate", blurb: "Everyday English with idioms and follow-ups" },
  { id: "advanced", label: "Advanced", blurb: "Idiomatic, nuanced, fast - pushed harder" },
];

export function getMode(id: string): ModeMeta | undefined {
  return MODES.find((m) => m.id === id);
}

export const DEFAULT_DIFFICULTY: Difficulty = "intermediate";
