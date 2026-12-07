export const UNLOCKED_ICON_PATH =
  "M416 160C416 124.7 444.7 96 480 96C515.3 96 544 124.7 544 160L544 192C544 209.7 558.3 224 576 224C593.7 224 608 209.7 608 192L608 160C608 89.3 550.7 32 480 32C409.3 32 352 89.3 352 160L352 224L192 224C156.7 224 128 252.7 128 288L128 512C128 547.3 156.7 576 192 576L448 576C483.3 576 512 547.3 512 512L512 288C512 252.7 483.3 224 448 224L416 224L416 160z";

export const LOCKED_ICON_PATH =
  "M256 160L256 224L384 224L384 160C384 124.7 355.3 96 320 96C284.7 96 256 124.7 256 160zM192 224L192 160C192 89.3 249.3 32 320 32C390.7 32 448 89.3 448 160L448 224C483.3 224 512 252.7 512 288L512 512C512 547.3 483.3 576 448 576L192 576C156.7 576 128 547.3 128 512L128 288C128 252.7 156.7 224 192 224z";

// Same limit as the api's fit route.
export const MAX_PROMPT_CHARS = 2000;

export type SettingsNodeType = "source" | "signal" | "penalty" | "config";

export interface SettingsNode {
  label: string;
  type: SettingsNodeType;
  description: string;
}

export const SETTINGS_NODES: Record<string, SettingsNode> = {
  sources: {
    label: "Sources",
    type: "config",
    description:
      "Percentages control how much each source contributes to your feed. Lock a source to keep its percentage fixed while adjusting the others.",
  },
  time_window: {
    label: "Show posts from",
    type: "config",
    description:
      "How far back MySky looks for posts. Only posts in this window can reach your feed.",
  },
  llm: {
    label: "Prompt",
    type: "source",
    description:
      'Posts that match a prompt you write, like "hopeful science news". Send a prompt to turn this source on, then give it a share of your feed.',
  },
  following: {
    label: "Following",
    type: "source",
    description: "Posts from accounts you follow. Weighted to balance familiarity with discovery.",
  },
  network_likes: {
    label: "Liked by Following",
    type: "source",
    description:
      "Posts liked by accounts you follow. Posts liked by more people in your network receive a stronger candidate score.",
  },
  authors_topics: {
    label: "Liked Authors/Topics",
    type: "source",
    description:
      "Posts from authors and topics you've expressed interest in, even if you don't follow them directly.",
  },
  popular: {
    label: "Popular",
    type: "source",
    description: "Trending posts across the network that are gaining rapid engagement.",
  },
  random: {
    label: "Random",
    type: "source",
    description: "A random selection of recent posts from across the community.",
  },
  tone: {
    label: "Tone",
    type: "signal",
    description:
      "An ML model predicts the probability you'll like a post based on your historical behavior. Google's Perspective Bridging API scores how constructive and healthy a post's content is.",
  },
  repeated_author: {
    label: "Same person again",
    type: "penalty",
    description:
      "How often you see posts from the same person close together. Higher values spread them further apart; 0 turns this off.",
  },
  repeated_topic: {
    label: "Same topic again",
    type: "penalty",
    description:
      "How often you see posts on the same topic close together. Higher values spread them further apart; 0 turns this off.",
  },
  features_in_progress: {
    label: "Features in progress (visible to team only)",
    type: "config",
    description:
      "Experiments we are trying out with a small group before deciding whether they belong in everyone's feed. They may change or disappear.",
  },
  politics: {
    label: "Politics",
    type: "config",
    description:
      "Adjusts the ranking score of political content. 1.00 is neutral; lower values reduce scores and higher values increase them. Political posts can still appear at 0.",
  },
};

export function formatWeight(value: number): string {
  return value.toFixed(2);
}

// The word for the stop nearest to `position`. Halfway takes the higher word.
function nearestWord(words: readonly string[], position: number): string {
  const index = Math.min(words.length - 1, Math.max(0, Math.round(position)));
  return words[index] ?? "";
}

const TONE_WORDS = [
  "Most engaging",
  "Leans engaging",
  "A mix",
  "Leans constructive",
  "Most constructive",
];

// `purpose` runs from 0 (engaging) to 1 (constructive), one word every 0.25.
export function formatTone(purpose: number): string {
  return nearestWord(TONE_WORDS, purpose * 4);
}

const POLITICS_WORDS = [
  "Far less politics",
  "Less politics",
  "No change",
  "More politics",
  "Far more politics",
];

// Politics stops are 0, 0.5, 1, 1.5 and 2.
export function formatPolitics(value: number): string {
  return nearestWord(POLITICS_WORDS, value * 2);
}

// Same order as FRESHNESS_PRESETS, whose short labels analytics still uses.
const FRESHNESS_WORDS = [
  "Past 6 hours",
  "Past 12 hours",
  "Past 24 hours",
  "Past 2 days",
  "Past 3 days",
  "Past 7 days",
];

export function formatFreshness(index: number): string {
  return FRESHNESS_WORDS[index] ?? "Past 7 days";
}

// A penalty of 0 leaves repeats alone; 1 spreads them out the most.
export function formatPenalty(value: number): string {
  const tenths = Math.round(value * 10);
  if (tenths <= 0) return "As often as they post";
  if (tenths <= 3) return "Often";
  if (tenths <= 6) return "Sometimes";
  if (tenths <= 9) return "Rarely";
  return "Almost never";
}

// Penalty sliders run the other way from the saved value, so right means
// "more often". The same function converts in both directions.
export function flipPenalty(value: number): number {
  return Math.round((1 - value) * 100) / 100;
}
