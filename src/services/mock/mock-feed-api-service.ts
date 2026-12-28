import type {
  FeedPreferences,
  FeedPreferencesByFeed,
  FeedPresetsByFeed,
  IFeedApiService,
  LlmPrompt,
  LlmPromptRole,
  LlmPromptStatus,
  PresetKey,
  SavedFeedPreferences,
  SourceWeights,
} from "../types";
import type { AlgorithmId } from "../../constants/algorithms";
import type {
  FeedListResponse,
  FeedDetailResponse,
  GeneratorDiagnostic,
} from "../../models/feed-debug-snapshot";
import { FeedApiError } from "../types";
import { redistributeSourceWeights } from "../../utils/source-weight-math";

function mockDiagnostic(name: string, weight: number): GeneratorDiagnostic {
  return {
    name,
    weight,
    requestedCount: 50,
    returnedCount: 24,
    contributedCount: 10,
    status: "success",
    reason: null,
    mode: "primary",
  };
}

// Weights for the "Why am I seeing this post?" screen, against the default
// source weights (following 0.3, network likes 0.2, authors and topics 0.25,
// popular 0.25, prompt 0). Shares of the keyed total (1.12):
//   followed_users    0.357 vs 0.300  → Raised
//   two_tower         0.134 vs 0.250  → Lowered
//   popularity        0.241 vs 0.250  → No effect
//   llm_query_vector  0.089 vs 0      → Raised (off by default)
// post_similarity has no source weight, so it is left out of the shares.
const MOCK_GENERATOR_DIAGNOSTICS: GeneratorDiagnostic[] = [
  mockDiagnostic("followed_users", 0.4),
  mockDiagnostic("network_likes", 0.2),
  mockDiagnostic("two_tower", 0.15),
  mockDiagnostic("popularity", 0.27),
  mockDiagnostic("llm_query_vector", 0.1),
  mockDiagnostic("post_similarity", 0.1),
];

// What the Why screen shows for each post (model weights 0.6 / 0.4):
//   post1  Source Raised (followed_users first) · Tone none · Politics none (null) · Variety none
//   post3  Source Lowered (two_tower)          · Tone none · Politics Raised      · Variety Lowered (same topic)
//   post6  Source Raised (followed_users)      · Tone none · Politics Lowered     · Variety Lowered (person and topic)
//   post2  Source none (popularity)            · Tone Lowered · Politics none     · Variety none (under 0.005)
//   post4  Source Raised (prompt, off by default) · Tone Raised · Politics null   · Variety none
//   post5  Source none (post_similarity, no key)  · Tone none · Politics null     · Variety Lowered (same person)
const MOCK_FEED_DETAIL: FeedDetailResponse = {
  requestId: "abc123-def456-ghi789",
  generatedAt: "2026-07-07T12:00:00Z",
  apiReleaseSha: "preview-api-sha",
  items: [
    {
      atUri: "at://did:plc:author1/app.bsky.feed.post/post1",
      rank: 1,
      rankScore: 0.91,
      afterRankPosition: 1,
      author: { handle: "alice.bsky.social", displayName: "Alice Chen", avatarUrl: null },
      createdAt: "2026-07-07T11:55:00Z",
      content: "Post one from two_tower",
      generators: [
        { name: "two_tower", score: 0.85 },
        { name: "followed_users", score: 0.9 },
      ],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.85 },
        { name: "perspective", weight: 0.4, score: 0.95 },
      ],
      diversification: {
        relevance: 0.91,
        score: 0.273,
        authorPenalty: 0.0,
        contentPenalty: 0.0,
      },
      media: {
        imageUrls: [
          "https://picsum.photos/seed/post1a/600/400",
          "https://picsum.photos/seed/post1b/600/400",
        ],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCardUrl: null,
        linkCardTitle: null,
        linkCardDescription: null,
        labels: ["2 images"],
      },
      engagement: { replyCount: 5, repostCount: 12, likeCount: 47 },
      postUrl: "https://bsky.app/profile/did:plc:author1/post/post1",
    },
    {
      atUri: "at://did:plc:author3/app.bsky.feed.post/post3",
      rank: 3,
      rankScore: 0.65,
      afterRankPosition: 3,
      author: { handle: "carol.bsky.social", displayName: "Carol Zhang", avatarUrl: null },
      createdAt: "2026-07-07T11:45:00Z",
      content: "Post three from two_tower",
      generators: [{ name: "two_tower", score: 0.64 }],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.64 },
        { name: "perspective", weight: 0.4, score: 0.6 },
      ],
      politicsAdjustment: {
        setting: 0.5,
        topicScore: 0.15,
        scoreMultiplier: 1.2,
        scoreBefore: 0.59,
        scoreAfter: 0.71,
      },
      diversification: {
        relevance: 0.65,
        score: 0.075,
        authorPenalty: 0.0,
        contentPenalty: 0.12,
      },
      media: {
        imageUrls: [],
        videoUrl: "https://example.com/video.mp4",
        videoThumbnailUrl: null,
        linkCardUrl: null,
        linkCardTitle: null,
        linkCardDescription: null,
        labels: ["video"],
      },
      engagement: { replyCount: 2, repostCount: 5, likeCount: 23 },
      postUrl: "https://bsky.app/profile/did:plc:author3/post/post3",
    },
    {
      atUri: "at://did:plc:author5/app.bsky.feed.post/post6",
      rank: 2,
      rankScore: 0.78,
      afterRankPosition: 2,
      author: { handle: "eve.bsky.social", displayName: "Eve Johnson", avatarUrl: null },
      createdAt: "2026-07-07T11:40:00Z",
      content: "Post six from followed user",
      generators: [{ name: "followed_users", score: 0.88 }],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.72 },
        { name: "perspective", weight: 0.4, score: 0.82 },
      ],
      politicsAdjustment: {
        setting: 0.5,
        topicScore: 0.85,
        scoreMultiplier: 0.8,
        scoreBefore: 0.975,
        scoreAfter: 0.78,
      },
      diversification: {
        relevance: 0.78,
        score: 0.054,
        authorPenalty: 0.1,
        contentPenalty: 0.08,
      },
      media: {
        imageUrls: [],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCardUrl: null,
        linkCardTitle: null,
        linkCardDescription: null,
        labels: [],
      },
      engagement: { replyCount: 0, repostCount: 2, likeCount: 15 },
      postUrl: "https://bsky.app/profile/did:plc:author5/post/post6",
    },
    {
      atUri: "at://did:plc:author2/app.bsky.feed.post/post2",
      rank: 4,
      rankScore: 0.52,
      afterRankPosition: 4,
      author: { handle: "bob.bsky.social", displayName: "Bob Rivera", avatarUrl: null },
      createdAt: "2026-07-07T11:35:00Z",
      content: "Post two from two_tower",
      generators: [{ name: "popularity", score: 0.72 }],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.3 },
        { name: "perspective", weight: 0.4, score: 0.7 },
      ],
      politicsAdjustment: {
        setting: 0.5,
        topicScore: 0.3,
        scoreMultiplier: 1.0,
        scoreBefore: 0.52,
        scoreAfter: 0.52,
      },
      diversification: {
        relevance: 0.52,
        score: 0.156,
        authorPenalty: 0.002,
        contentPenalty: 0.001,
      },
      media: {
        imageUrls: ["https://picsum.photos/seed/post2link/600/314"],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCardUrl: "https://example.com/article",
        linkCardTitle: "Algorithmic Transparency Report",
        linkCardDescription:
          "New research reveals how social media algorithms rank content in users feeds.",
        labels: ["link"],
      },
      engagement: { replyCount: 8, repostCount: 20, likeCount: 91 },
      postUrl: "https://bsky.app/profile/did:plc:author2/post/post2",
    },
    {
      atUri: "at://did:plc:author4/app.bsky.feed.post/post4",
      rank: 5,
      rankScore: 0.48,
      afterRankPosition: 5,
      author: { handle: "dave.bsky.social", displayName: "Dave Kim", avatarUrl: null },
      createdAt: "2026-07-07T11:30:00Z",
      content: "Post four from two_tower",
      generators: [{ name: "llm_query_vector", score: 0.55 }],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.75 },
        { name: "perspective", weight: 0.4, score: 0.3 },
      ],
      diversification: {
        relevance: 0.48,
        score: 0.144,
        authorPenalty: 0.0,
        contentPenalty: 0.0,
      },
      media: {
        imageUrls: [],
        videoUrl: "https://example.com/video-with-thumbnail.m3u8",
        videoThumbnailUrl: "https://picsum.photos/seed/post4video/640/360",
        linkCardUrl: null,
        linkCardTitle: null,
        linkCardDescription: null,
        labels: ["video"],
      },
      engagement: { replyCount: 1, repostCount: 0, likeCount: 7 },
      postUrl: "https://bsky.app/profile/did:plc:author4/post/post4",
    },
    {
      atUri: "at://did:plc:author1/app.bsky.feed.post/post5",
      rank: 6,
      rankScore: 0.35,
      afterRankPosition: 6,
      author: { handle: "alice.bsky.social", displayName: "Alice Chen", avatarUrl: null },
      createdAt: "2026-07-07T11:25:00Z",
      content: "Post five (same author as post1)",
      generators: [{ name: "post_similarity", score: 0.5 }],
      modelScores: [
        { name: "heavy_ranker", weight: 0.6, score: 0.4 },
        { name: "perspective", weight: 0.4, score: 0.25 },
      ],
      diversification: {
        relevance: 0.35,
        score: -0.045,
        authorPenalty: 0.15,
        contentPenalty: 0.0,
      },
      media: {
        imageUrls: [],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCardUrl: null,
        linkCardTitle: null,
        linkCardDescription: null,
        labels: [],
      },
      engagement: { replyCount: 3, repostCount: 1, likeCount: 12 },
      postUrl: "https://bsky.app/profile/did:plc:author1/post/post5",
    },
  ],
  filteringCounts: {
    storedItemCount: 6,
    displayedItemCount: 6,
    publiclyFilteredCount: 0,
    unavailableCount: 0,
  },
};

// Dev data standing in for `GET /api/feeds/presets` (values from the api's
// definitions); the real app reads them from the api.
const MOCK_PRESETS: FeedPresetsByFeed = {
  "your-feed": [
    {
      key: "calmer",
      preferences: {
        sourceWeights: { following: 0.39, networkLikes: 0.29, authorsTopics: 0.26, popular: 0.06, llm: 0 },
        freshness: 2,
        purpose: 0.85,
        politics: 0,
        authorPenalty: 0.9,
        topicPenalty: 0.9,
        llmFilter: 1,
      },
    },
    {
      key: "people",
      preferences: {
        sourceWeights: { following: 0.52, networkLikes: 0.34, authorsTopics: 0.11, popular: 0.03, llm: 0 },
        freshness: 5,
        purpose: 0.5,
        politics: 0.5,
        authorPenalty: 0.5,
        topicPenalty: 0.1,
        llmFilter: 1,
      },
    },
    {
      key: "ideas",
      preferences: {
        sourceWeights: { following: 0.13, networkLikes: 0.18, authorsTopics: 0.4, popular: 0.29, llm: 0 },
        freshness: 2,
        purpose: 0.7,
        politics: 0.5,
        authorPenalty: 0.9,
        topicPenalty: 0.5,
        llmFilter: 1,
      },
    },
    {
      key: "balanced",
      preferences: {
        sourceWeights: { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
        freshness: 5,
        purpose: 0.5,
        politics: 0.5,
        authorPenalty: 0.7,
        topicPenalty: 0.7,
        llmFilter: 1,
      },
    },
  ],
};

const MOCK_PRESET_TOLERANCE = 1e-6;

// Same rule as the api: the stored key counts only while every value still
// matches its definition (freshness exactly).
function mockPresetMatches(saved: FeedPreferences, definition: FeedPreferences): boolean {
  const close = (a: number | undefined, b: number | undefined): boolean =>
    a !== undefined && b !== undefined && Math.abs(a - b) <= MOCK_PRESET_TOLERANCE;
  const savedWeights = saved.sourceWeights;
  const definedWeights = definition.sourceWeights;
  if (definedWeights) {
    if (!savedWeights) return false;
    for (const key of Object.keys(definedWeights) as Array<keyof SourceWeights>) {
      if (!close(savedWeights[key], definedWeights[key])) return false;
    }
  }
  if (definition.freshness !== saved.freshness) return false;
  return (["purpose", "politics", "authorPenalty", "topicPenalty"] as const).every(
    (key) => definition[key] === undefined || close(saved[key], definition[key]),
  );
}

export class MockFeedApiService implements IFeedApiService {
  private previewPreferences = new Map<string, FeedPreferences>();
  private previewSequence = 0;
  private llmPrompt: LlmPrompt | null = null;
  private storedPresetByFeed: Partial<Record<AlgorithmId, PresetKey | null>> = {};
  private llmFilterPrompt: LlmPrompt | null = null;
  private preferencesByFeed: FeedPreferencesByFeed = {
    "your-feed": {
      sourceWeights: {
        following: 0.3,
        networkLikes: 0.2,
        authorsTopics: 0.25,
        popular: 0.25,
        llm: 0,
      },
      freshness: 5,
      purpose: 0.5,
      politics: 0.5,
      authorPenalty: 0.7,
      topicPenalty: 0.7,
      llmFilter: 1,
    },
    "best-of-friends": {
      freshness: 5,
      purpose: 0.5,
      politics: 0.5,
      authorPenalty: 0.7,
      topicPenalty: 0.7,
    },
    random: { freshness: 5 },
  };

  listFeeds(): Promise<FeedListResponse> {
    return Promise.resolve({
      feeds: [
        {
          requestId: "abc123-def456-ghi789",
          generatedAt: new Date().toISOString(),
          feedName: "your-feed",
          apiReleaseSha: "preview-api-sha",
          generatorDiagnostics: structuredClone(MOCK_GENERATOR_DIAGNOSTICS),
        },
      ],
    });
  }

  getFeedDetail(_requestId: string): Promise<FeedDetailResponse> {
    return Promise.resolve(MOCK_FEED_DETAIL);
  }

  createFeedPreview(
    feedName: import("../../constants/algorithms").AlgorithmId,
    prefs: FeedPreferences,
  ): Promise<import("../types").FeedPreviewSession> {
    const generatedAt = new Date().toISOString();
    const requestId = `preview-${String(Date.now())}-${String(++this.previewSequence)}`;
    this.previewPreferences.set(requestId, prefs);
    return Promise.resolve({
      requestId,
      feedName,
      generatedAt,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  }

  async getFeedPreview(_requestId: string): Promise<FeedDetailResponse> {
    await new Promise((resolve) => setTimeout(resolve, 120));
    const preferences = this.previewPreferences.get(_requestId);
    if (preferences?.freshness === 5) {
      return {
        ...MOCK_FEED_DETAIL,
        requestId: _requestId,
        generatedAt: new Date().toISOString(),
      };
    }
    const items = [...(MOCK_FEED_DETAIL.items ?? [])];
    const newItem = items[3]
      ? {
          ...items[3],
          atUri: "at://did:plc:new-author/app.bsky.feed.post/preview-new",
          rank: 3,
          author: {
            handle: "new-author.bsky.social",
            displayName: "New for this preview",
            avatarUrl: null,
          },
          content: "A newly eligible post appears after applying this draft.",
          generators: [{ name: "popularity", score: 0.74 }],
        }
      : undefined;
    const reordered = [items[2], items[0], newItem, items[4], items[1], items[5]].filter(
      (item): item is NonNullable<typeof item> => item !== undefined,
    );
    const additionalItems = Array.from({ length: 39 }, (_, index) => {
      const template = items[index % items.length];
      if (!template) throw new Error("Mock preview requires at least one template post");
      return {
        ...template,
        atUri: `at://did:plc:preview-${String(index)}/app.bsky.feed.post/extra-${String(index)}`,
        author: {
          ...template.author,
          handle: `preview-${String(index)}.test`,
          displayName: `Preview author ${String(index + 1)}`,
        },
        content: `Additional full-slate preview post ${String(index + 1)}`,
      };
    });
    const previewItems = [...reordered, ...additionalItems].map((item, index) => ({
      ...item,
      rank: index + 1,
      afterRankPosition: index + 1,
    }));
    return {
      ...MOCK_FEED_DETAIL,
      requestId: _requestId,
      generatedAt: new Date().toISOString(),
      items: previewItems,
      filteringCounts: {
        storedItemCount: 48,
        displayedItemCount: previewItems.length,
        publiclyFilteredCount: 1,
        unavailableCount: 2,
      },
    };
  }

  acceptFeedPreview(
    _feedName: import("../../constants/algorithms").AlgorithmId,
    requestId: string,
    prefs: FeedPreferences,
    _displayedItemUris: string[],
  ): Promise<import("../types").AcceptedFeedPreview> {
    if (!this.previewPreferences.has(requestId)) {
      return Promise.reject(new Error("Mock preview expired"));
    }
    return Promise.resolve({
      requestId,
      preferences: prefs,
      acceptedUntil: null,
    });
  }

  getPreferences(): Promise<FeedPreferencesByFeed> {
    const response: FeedPreferencesByFeed = {};
    for (const [feedName, saved] of Object.entries(structuredClone(this.preferencesByFeed))) {
      const feed = feedName as AlgorithmId;
      response[feed] = this.withReportedPreset(feed, saved);
    }
    return Promise.resolve(response);
  }

  getPresets(): Promise<FeedPresetsByFeed> {
    return Promise.resolve(structuredClone(MOCK_PRESETS));
  }

  private reportedPreset(feedName: AlgorithmId): PresetKey | null {
    const key = this.storedPresetByFeed[feedName];
    const definition = MOCK_PRESETS[feedName]?.find((preset) => preset.key === key);
    const saved = this.preferencesByFeed[feedName];
    return key && definition && saved && mockPresetMatches(saved, definition.preferences)
      ? key
      : null;
  }

  markSettingsVisited(): Promise<void> {
    return Promise.resolve();
  }

  patchPreferences(
    feedName: import("../../constants/algorithms").AlgorithmId,
    prefs: FeedPreferences,
    preset?: PresetKey | null,
  ): Promise<SavedFeedPreferences> {
    if (Object.keys(prefs).length === 0) {
      return Promise.reject(new FeedApiError(422, "At least one control is required"));
    }
    this.preferencesByFeed[feedName] = {
      ...this.preferencesByFeed[feedName],
      ...structuredClone(prefs),
    };
    // A save without a preset clears the stored one, as on the api.
    this.storedPresetByFeed[feedName] = preset ?? null;
    return Promise.resolve(this.withReportedPreset(feedName, structuredClone(prefs)));
  }

  // The field is left out when no preset is reported.
  private withReportedPreset(
    feedName: AlgorithmId,
    saved: SavedFeedPreferences,
  ): SavedFeedPreferences {
    const preset = this.reportedPreset(feedName);
    return preset ? { ...saved, preset } : saved;
  }

  getLlmPrompt(role: LlmPromptRole = "cg"): Promise<LlmPromptStatus> {
    return Promise.resolve({
      enabled: true,
      prompt: role === "filter" ? this.llmFilterPrompt : this.llmPrompt,
    });
  }

  fitLlmPrompt(prompt: string, role: LlmPromptRole = "cg"): Promise<LlmPrompt> {
    const fitted = {
      promptKey: `mock-${role}-${String(Date.now())}`,
      prompt,
      createdAt: new Date().toISOString(),
    };
    if (role === "filter") this.llmFilterPrompt = fitted;
    else this.llmPrompt = fitted;
    return Promise.resolve(fitted);
  }

  removeLlmPrompt(promptKey: string, role: LlmPromptRole = "cg"): Promise<SavedFeedPreferences> {
    if (role === "filter") {
      this.llmFilterPrompt = null;
      return Promise.resolve(structuredClone(this.preferencesByFeed["your-feed"] ?? {}));
    }
    if (this.llmPrompt && this.llmPrompt.promptKey !== promptKey) {
      return Promise.reject(
        new FeedApiError(409, "Prompt changed", {
          detail: { code: "llm_query_vector_prompt_changed" },
        }),
      );
    }
    const defaults = {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    };
    const current = this.preferencesByFeed["your-feed"] ?? {};
    const weights = current.sourceWeights ?? defaults;
    const sourceWeights =
      weights.llm === 1
        ? defaults
        : weights.llm === 0
          ? weights
          : redistributeSourceWeights(weights, "llm", 0);
    this.preferencesByFeed["your-feed"] = { ...current, sourceWeights };
    this.llmPrompt = null;
    return Promise.resolve(
      this.withReportedPreset("your-feed", structuredClone(this.preferencesByFeed["your-feed"])),
    );
  }
}
