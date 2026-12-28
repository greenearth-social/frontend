export interface IAuthService {
  readonly currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  signInWithCustomToken(token: string): Promise<void>;
  signOut(): Promise<void>;
  onAuthStateChanged(
    callback: (
      user: { uid: string; email: string | null; displayName: string | null } | null,
    ) => void,
  ): () => void;
  getIdToken(): Promise<string>;
}

export interface SourceWeights {
  following: number;
  networkLikes: number;
  authorsTopics: number;
  popular: number;
  llm: number;
}

export interface Preferences {
  sourceWeights: SourceWeights;
  freshness: number; // 0-5; default 5 (7 days)
  politics: number; // 0-2; default 0.5, neutral 1
  purpose: number; // 0-1
  authorPenalty: number; // 0-1; default 0.7
  topicPenalty: number; // 0-1; default 0.7
  // Multiplier for posts matching the second prompt (api#566), 0 to 2 like politics; 1 is no change.
  llmFilter: number;
}

export type FeedPreferences = Partial<Preferences>;

/** The preset bundles the api serves, in display order. */
export const PRESET_KEYS = ["calmer", "people", "ideas", "balanced"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];

export function isPresetKey(value: unknown): value is PresetKey {
  return PRESET_KEYS.some((key) => key === value);
}

/** One preset definition from `GET /api/feeds/presets`. */
export interface FeedPreset {
  key: PresetKey;
  preferences: FeedPreferences;
}

export type FeedPresetsByFeed = Partial<
  Record<import("../constants/algorithms").AlgorithmId, FeedPreset[]>
>;

/**
 * Saved controls as the api returns them, plus the preset it reports. The
 * api reports a preset only while the saved controls still match it; missing
 * and null both mean none.
 */
export type SavedFeedPreferences = FeedPreferences & { preset?: PresetKey | null };

// The two fitted prompts (api#566): the candidate generator's ("cg", the Prompt
// source) and the ranking filter's. Each is fitted, read and removed on its own.
export type LlmPromptRole = "cg" | "filter";

export interface LlmPrompt {
  promptKey: string;
  prompt: string;
  createdAt: string;
}

// What the api says about the prompt feature for this account: off (the llm-cg
// feature flag is not on for them), or on with the fitted prompt if any.
export type LlmPromptStatus = { enabled: false } | { enabled: true; prompt: LlmPrompt | null };

export interface FeedPreviewSession {
  requestId: string;
  feedName: import("../constants/algorithms").AlgorithmId;
  generatedAt: string;
  expiresAt: string;
}

export interface AcceptedFeedPreview {
  requestId: string;
  preferences: FeedPreferences;
  acceptedUntil: string | null;
}

export interface FeedApiErrorMetadata {
  detail?: unknown;
  retryAfterSeconds?: number;
  requestId?: string;
}

export class FeedApiError extends Error {
  readonly detail: unknown;
  readonly retryAfterSeconds: number | undefined;
  readonly requestId: string | undefined;

  constructor(
    readonly status: number,
    message: string,
    metadata: FeedApiErrorMetadata = {},
  ) {
    super(message);
    this.name = "FeedApiError";
    this.detail = metadata.detail;
    this.retryAfterSeconds = metadata.retryAfterSeconds;
    this.requestId = metadata.requestId;
  }
}

export type FeedPreferencesByFeed = Partial<
  Record<import("../constants/algorithms").AlgorithmId, SavedFeedPreferences>
>;

export interface IFeedApiService {
  listFeeds(): Promise<import("../models/feed-debug-snapshot").FeedListResponse>;
  getFeedDetail(
    requestId: string,
  ): Promise<import("../models/feed-debug-snapshot").FeedDetailResponse>;
  createFeedPreview(
    feedName: import("../constants/algorithms").AlgorithmId,
    prefs: FeedPreferences,
  ): Promise<FeedPreviewSession>;
  getFeedPreview(
    requestId: string,
  ): Promise<import("../models/feed-debug-snapshot").FeedDetailResponse>;
  acceptFeedPreview(
    feedName: import("../constants/algorithms").AlgorithmId,
    requestId: string,
    prefs: FeedPreferences,
    displayedItemUris: string[],
  ): Promise<AcceptedFeedPreview>;
  markSettingsVisited(): Promise<void>;
  getPreferences(): Promise<FeedPreferencesByFeed>;
  getPresets(): Promise<FeedPresetsByFeed>;
  /** `preset` goes in the body when given; the api clears the stored preset without it. */
  patchPreferences(
    feedName: import("../constants/algorithms").AlgorithmId,
    prefs: FeedPreferences,
    preset?: PresetKey | null,
  ): Promise<SavedFeedPreferences>;
  getLlmPrompt(role?: LlmPromptRole): Promise<LlmPromptStatus>;
  fitLlmPrompt(prompt: string, role?: LlmPromptRole): Promise<LlmPrompt>;
  removeLlmPrompt(promptKey: string, role?: LlmPromptRole): Promise<SavedFeedPreferences>;
}
