// Same limit as the api's fit route.
export const MAX_PROMPT_CHARS = 2000;

export type SettingsNodeType = "source" | "signal" | "penalty" | "config";

export interface SettingsNode {
  label: string;
  type: SettingsNodeType;
  description: string;
}

export const SETTINGS_NODES: Record<string, SettingsNode> = {
  source: {
    label: "Source",
    type: "source",
    description:
      "One dial that moves your sources from people you follow toward new voices. Tap the value to set each source yourself.",
  },
  where_posts_come_from: {
    label: "Where posts come from",
    type: "config",
    description:
      "Each source brings candidate posts into your feed. The sliders share your feed between them: raise one and the others make room. The bar on top shows the resulting mix.",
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
      "Every post gets two scores: how likely you are to engage with it, and how constructive it reads. Tone sets how the two are blended.",
  },
  repeated_author: {
    label: "Same person again",
    type: "penalty",
    description:
      "How often you see posts from the same person close together. Almost never spreads them out the most.",
  },
  repeated_topic: {
    label: "Same topic again",
    type: "penalty",
    description:
      "How often you see posts on the same topic close together. Almost never spreads them out the most.",
  },
  features_in_progress: {
    label: "Features in progress (visible to team only)",
    type: "config",
    description:
      "Experiments we are trying out with a small group before deciding whether they belong in everyone's feed. They may change or disappear.",
  },
  llm_filter: {
    label: "More or fewer",
    type: "config",
    description:
      "Describe a kind of post, then choose whether you want fewer or more of them. Posts that match move down or up in your feed, whichever source found them. No change leaves them where they are. Unlike the Prompt source, it cannot bring in posts the other sources did not already find.",
  },
  politics: {
    label: "Politics",
    type: "config",
    description:
      "Moves political posts down or up in your feed. No change leaves them where they are. Even at Far less politics, an important political post can still appear.",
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

const SOURCE_DIAL_WORDS = [
  "People you follow",
  "Mostly people you follow",
  "Balanced",
  "Mostly new voices",
  "New voices",
];

// The dial runs 0–4. A mix between two stops shows the nearer word; halfway
// takes the higher one.
export function formatSourceDial(position: number): string {
  return nearestWord(SOURCE_DIAL_WORDS, position);
}

// A source's share of the feed, 0–1, in words.
export function formatSourceShare(share: number): string {
  const percent = Math.round(share * 100);
  if (percent <= 0) return "None";
  if (percent < 10) return "Very few";
  if (percent < 20) return "A few";
  if (percent < 35) return "Some";
  if (percent < 50) return "A lot";
  if (percent < 100) return "Most";
  return "All";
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

const LLM_FILTER_WORDS = ["Far fewer", "Fewer", "No change", "More", "Far more"];

// Where the slider goes when a description is sent while it sits at No change.
export const LLM_FILTER_AFTER_FIT = 0.5;

// Same stops as Politics: 0, 0.5, 1, 1.5 and 2.
export function formatLlmFilter(value: number): string {
  return nearestWord(LLM_FILTER_WORDS, value * 2);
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
