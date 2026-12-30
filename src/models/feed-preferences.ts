import type { AlgorithmId } from "../constants/algorithms";
import type { FeedControlName } from "../services/analytics/types";
import type { Preferences, PresetKey, SourceWeights } from "../services/types";

export type SourceWeightChangeOrigin =
  | "following"
  | "network_likes"
  | "authors_topics"
  | "popular"
  | "llm"
  | "source_mix_master"
  | "reset_defaults"
  | "undo"
  | "redo"
  | "preset"
  | "preset_link";

export const DEFAULT_SOURCE_WEIGHTS: SourceWeights = {
  following: 0.3,
  networkLikes: 0.2,
  authorsTopics: 0.25,
  popular: 0.25,
  llm: 0,
};

export const DEFAULT_PREFERENCES: Preferences = {
  sourceWeights: DEFAULT_SOURCE_WEIGHTS,
  freshness: 5,
  politics: 0.5,
  purpose: 0.5,
  authorPenalty: 0.7,
  topicPenalty: 0.7,
};

// The prompt source only exists on Your Feed.
export const LLM_PROMPT_FEED: AlgorithmId = "your-feed";

export const CONTROL_PROPERTIES: Record<FeedControlName, keyof Preferences> = {
  source_weights: "sourceWeights",
  freshness: "freshness",
  politics: "politics",
  purpose: "purpose",
  author_penalty: "authorPenalty",
  topic_penalty: "topicPenalty",
};

export const PROPERTY_CONTROLS: Partial<Record<keyof Preferences, FeedControlName>> = {
  sourceWeights: "source_weights",
  freshness: "freshness",
  politics: "politics",
  purpose: "purpose",
  authorPenalty: "author_penalty",
  topicPenalty: "topic_penalty",
};

export function clonePreferences(values: Preferences): Preferences {
  return {
    ...values,
    sourceWeights: { ...values.sourceWeights },
  };
}

// The preset the reset reports: Your Feed's defaults are the Balanced preset.
export function resetPresetFor(feedName: AlgorithmId): PresetKey | null {
  return feedName === LLM_PROMPT_FEED ? "balanced" : null;
}

export function sourceWeightsEqual(a: SourceWeights, b: SourceWeights): boolean {
  return (
    a.following === b.following &&
    a.networkLikes === b.networkLikes &&
    a.authorsTopics === b.authorsTopics &&
    a.popular === b.popular &&
    a.llm === b.llm
  );
}

export function controlChanged(
  control: FeedControlName,
  previous: Preferences,
  next: Preferences,
): boolean {
  if (control === "source_weights") {
    return !sourceWeightsEqual(previous.sourceWeights, next.sourceWeights);
  }
  return previous[CONTROL_PROPERTIES[control]] !== next[CONTROL_PROPERTIES[control]];
}
