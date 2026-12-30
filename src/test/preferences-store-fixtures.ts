import { vi } from "vitest";
import type {
  FeedPreferences,
  FeedPreferencesByFeed,
  FeedPresetsByFeed,
  PresetKey,
  SavedFeedPreferences,
} from "../services/types";
import type { RootStore } from "../stores/root-store";
import { PreferencesStore } from "../stores/preferences-store";
import type { AlgorithmId } from "../constants/algorithms";

export const loaded: FeedPreferencesByFeed = {
  "your-feed": {
    sourceWeights: {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    },
    freshness: 5,
    politics: 1,
    purpose: 0.5,
    authorPenalty: 0.2,
    topicPenalty: 0.8,
  },
  "best-of-friends": {
    freshness: 3,
    purpose: 0.65,
    politics: 1,
    authorPenalty: 0.9,
    topicPenalty: 0.1,
  },
  random: { freshness: 1 },
};

export function makeStore(
  patchPreferences: (
    feedName: AlgorithmId,
    values: FeedPreferences,
    preset?: PresetKey | null,
  ) => Promise<SavedFeedPreferences>,
  preferences: FeedPreferencesByFeed = loaded,
  presets: FeedPresetsByFeed = {},
) {
  const capture = vi.fn();
  const root = {
    services: {
      feedApiService: {
        patchPreferences,
        getPreferences: vi.fn().mockResolvedValue(preferences),
        getPresets: vi.fn().mockResolvedValue(presets),
        getLlmPrompt: vi.fn().mockResolvedValue({ enabled: true, prompt: null }),
      },
      analyticsService: { capture },
    },
  } as unknown as RootStore;
  return { store: new PreferencesStore(root), capture };
}
