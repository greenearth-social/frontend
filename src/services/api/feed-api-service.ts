import type {
  AcceptedFeedPreview,
  FeedPreferences,
  FeedPreferencesByFeed,
  FeedPreset,
  FeedPresetsByFeed,
  FeedPreviewSession,
  IFeedApiService,
  LlmPrompt,
  LlmPromptStatus,
  PresetKey,
  SavedFeedPreferences,
} from "../types";
import { FeedApiError, isPresetKey } from "../types";
import { canonicalAlgorithmId, isAlgorithmId, type AlgorithmId } from "../../constants/algorithms";
import type {
  ApiFeedItem,
  FeedDetailResponse,
  FeedListResponse,
} from "../../models/feed-debug-snapshot";

interface ApiPreferences {
  source_weights?: {
    following: number;
    network_likes?: number;
    authors_topics: number;
    popular: number;
    llm?: number;
  };
  freshness?: number;
  politics?: number;
  purpose?: number;
  author_penalty?: number;
  topic_penalty?: number;
}

// Saved preferences as GET, PATCH and the prompt removal return them.
interface ApiSavedPreferences extends ApiPreferences {
  preset?: string | null;
}

interface ApiPresetsResponse {
  feeds: Record<string, Array<{ key: string; preferences: ApiPreferences }>>;
}

interface ApiLlmPrompt {
  prompt_key: string;
  prompt: string;
  created_at: string;
}

interface ApiPreferencesResponse {
  feeds: Record<string, ApiSavedPreferences>;
}

interface ApiFeedSummary {
  request_id: string;
  generated_at: string;
  feed_name: string;
  api_release_sha?: string | null;
  generator_diagnostics?: Array<{
    name: string;
    weight: number;
    requested_count: number;
    returned_count: number;
    contributed_count: number;
    status: string;
    reason: string | null;
    mode: string;
  }>;
}

interface ApiFeedListResponse {
  feeds: ApiFeedSummary[];
}

interface ApiFeedItemResponse {
  at_uri: string;
  rank: number | null;
  rank_score: number | null;
  after_rank_position: number | null;
  author: {
    handle: string | null;
    display_name: string | null;
    avatar_url: string | null;
  } | null;
  created_at: string | null;
  content: string | null;
  generators: Array<{ name: string; score: number | null }>;
  model_scores: Array<{ name: string; weight: number; score: number }>;
  politics_adjustment?: {
    setting: number;
    topic_score: number | null;
    score_multiplier: number;
    score_before: number;
    score_after: number;
  } | null;
  diversification: {
    relevance: number;
    score: number;
    author_penalty: number;
    content_penalty: number;
    author_penalty_setting?: number;
    topic_penalty_setting?: number;
    relevance_weight?: number;
    author_penalty_weight?: number;
    topic_penalty_weight?: number;
  } | null;
  media: {
    image_urls: string[];
    video_url: string | null;
    video_thumbnail_url?: string | null;
    link_card_url: string | null;
    link_card_title: string | null;
    link_card_description: string | null;
    labels: string[];
  } | null;
  engagement: {
    reply_count: number;
    repost_count: number;
    like_count: number;
  } | null;
  post_url: string | null;
  is_partial?: boolean;
}

interface ApiFeedDetailResponse {
  request_id: string;
  generated_at: string;
  api_release_sha?: string | null;
  items: ApiFeedItemResponse[];
  stored_item_count?: number;
  displayed_item_count?: number;
  publicly_filtered_count?: number;
  blocked_item_count?: number;
  block_check_unavailable_count?: number;
  unavailable_count?: number;
  partial_item_count?: number;
  generator_diagnostics?: ApiFeedSummary["generator_diagnostics"];
}

interface ApiFeedPreviewResponse {
  request_id: string;
  feed_name: string;
  generated_at: string;
  expires_at: string;
}

interface ApiAcceptedFeedPreviewResponse {
  request_id: string;
  preferences: ApiPreferences;
  accepted_until?: string | null;
}

function mapPreferences(prefs: ApiPreferences): FeedPreferences {
  const mapped: FeedPreferences = {};
  if (prefs.source_weights !== undefined) {
    mapped.sourceWeights = {
      following: prefs.source_weights.following,
      networkLikes: prefs.source_weights.network_likes ?? 0,
      authorsTopics: prefs.source_weights.authors_topics,
      popular: prefs.source_weights.popular,
      llm: prefs.source_weights.llm ?? 0,
    };
  }
  if (prefs.freshness !== undefined) mapped.freshness = prefs.freshness;
  if (prefs.politics !== undefined) mapped.politics = prefs.politics;
  if (prefs.purpose !== undefined) mapped.purpose = prefs.purpose;
  if (prefs.author_penalty !== undefined) mapped.authorPenalty = prefs.author_penalty;
  if (prefs.topic_penalty !== undefined) mapped.topicPenalty = prefs.topic_penalty;
  return mapped;
}

// Missing, null and keys this frontend doesn't know all mean no preset, which
// is left out, as the api's GET does.
function mapSavedPreferences(prefs: ApiSavedPreferences): SavedFeedPreferences {
  const mapped: SavedFeedPreferences = mapPreferences(prefs);
  if (isPresetKey(prefs.preset)) mapped.preset = prefs.preset;
  return mapped;
}

function serializePreferences(prefs: FeedPreferences): ApiPreferences {
  const serialized: ApiPreferences = {};
  if (prefs.sourceWeights !== undefined) {
    serialized.source_weights = {
      following: prefs.sourceWeights.following,
      network_likes: prefs.sourceWeights.networkLikes,
      authors_topics: prefs.sourceWeights.authorsTopics,
      popular: prefs.sourceWeights.popular,
      llm: prefs.sourceWeights.llm,
    };
  }
  if (prefs.freshness !== undefined) serialized.freshness = prefs.freshness;
  if (prefs.politics !== undefined) serialized.politics = prefs.politics;
  if (prefs.purpose !== undefined) serialized.purpose = prefs.purpose;
  if (prefs.authorPenalty !== undefined) serialized.author_penalty = prefs.authorPenalty;
  if (prefs.topicPenalty !== undefined) serialized.topic_penalty = prefs.topicPenalty;
  return serialized;
}

function mapFeedItem(item: ApiFeedItemResponse): ApiFeedItem {
  return {
    atUri: item.at_uri,
    rank: item.rank,
    rankScore: item.rank_score,
    afterRankPosition: item.after_rank_position,
    author: {
      handle: item.author?.handle ?? null,
      displayName: item.author?.display_name ?? null,
      avatarUrl: item.author?.avatar_url ?? null,
    },
    createdAt: item.created_at,
    content: item.content,
    generators: item.generators,
    modelScores: item.model_scores,
    politicsAdjustment: item.politics_adjustment
      ? {
          setting: item.politics_adjustment.setting,
          topicScore: item.politics_adjustment.topic_score,
          scoreMultiplier: item.politics_adjustment.score_multiplier,
          scoreBefore: item.politics_adjustment.score_before,
          scoreAfter: item.politics_adjustment.score_after,
        }
      : null,
    diversification: item.diversification
      ? {
          relevance: item.diversification.relevance,
          score: item.diversification.score,
          authorPenalty: item.diversification.author_penalty,
          contentPenalty: item.diversification.content_penalty,
          authorPenaltySetting: item.diversification.author_penalty_setting ?? 0.7,
          topicPenaltySetting: item.diversification.topic_penalty_setting ?? 0.7,
          relevanceWeight: item.diversification.relevance_weight ?? 0.3,
          authorPenaltyWeight: item.diversification.author_penalty_weight ?? 0.35,
          topicPenaltyWeight: item.diversification.topic_penalty_weight ?? 0.35,
        }
      : null,
    media: item.media
      ? {
          imageUrls: item.media.image_urls,
          videoUrl: item.media.video_url,
          videoThumbnailUrl: item.media.video_thumbnail_url ?? null,
          linkCardUrl: item.media.link_card_url,
          linkCardTitle: item.media.link_card_title,
          linkCardDescription: item.media.link_card_description,
          labels: item.media.labels,
        }
      : null,
    engagement: item.engagement
      ? {
          replyCount: item.engagement.reply_count,
          repostCount: item.engagement.repost_count,
          likeCount: item.engagement.like_count,
        }
      : null,
    postUrl: item.post_url,
    isPartial: item.is_partial ?? false,
  };
}

function mapFeedDetail(response: ApiFeedDetailResponse): FeedDetailResponse {
  return {
    requestId: response.request_id,
    generatedAt: response.generated_at,
    apiReleaseSha: response.api_release_sha ?? null,
    items: response.items.map(mapFeedItem),
    filteringCounts: {
      storedItemCount: response.stored_item_count ?? response.items.length,
      displayedItemCount: response.displayed_item_count ?? response.items.length,
      publiclyFilteredCount: response.publicly_filtered_count ?? 0,
      blockedItemCount: response.blocked_item_count ?? 0,
      blockCheckUnavailableCount: response.block_check_unavailable_count ?? 0,
      unavailableCount: response.unavailable_count ?? 0,
      partialItemCount: response.partial_item_count ?? 0,
    },
    generatorDiagnostics: (response.generator_diagnostics ?? []).map((diagnostic) => ({
      name: diagnostic.name,
      weight: diagnostic.weight,
      requestedCount: diagnostic.requested_count,
      returnedCount: diagnostic.returned_count,
      contributedCount: diagnostic.contributed_count,
      status: diagnostic.status,
      reason: diagnostic.reason,
      mode: diagnostic.mode,
    })),
  };
}

// Preview requests hold back every later run, so they are given up on.
const PREVIEW_TIME_LIMIT_MS = 60_000;

// Gives up on `task` after the limit, aborting its request. The limit is raced
// as well, because getting the auth token can't be aborted.
async function withTimeLimit<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Something went wrong. Please try again."));
    }, PREVIEW_TIME_LIMIT_MS);
  });
  try {
    return await Promise.race([task(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

export class FeedApiService implements IFeedApiService {
  constructor(
    private baseUrl: string,
    private getAuthToken: () => Promise<string>,
  ) {}

  async listFeeds(): Promise<FeedListResponse> {
    const response = await this._fetch<ApiFeedListResponse>("/api/feeds");
    return {
      feeds: response.feeds.flatMap((feed) => {
        const feedName = canonicalAlgorithmId(feed.feed_name);
        if (feedName === null) return [];
        return [
          {
            requestId: feed.request_id,
            generatedAt: feed.generated_at,
            feedName,
            apiReleaseSha: feed.api_release_sha ?? null,
            generatorDiagnostics: (feed.generator_diagnostics ?? []).map((diagnostic) => ({
              name: diagnostic.name,
              weight: diagnostic.weight,
              requestedCount: diagnostic.requested_count,
              returnedCount: diagnostic.returned_count,
              contributedCount: diagnostic.contributed_count,
              status: diagnostic.status,
              reason: diagnostic.reason,
              mode: diagnostic.mode,
            })),
          },
        ];
      }),
    };
  }

  async getFeedDetail(requestId: string): Promise<FeedDetailResponse> {
    const response = await this._fetch<ApiFeedDetailResponse>(`/api/feeds/${requestId}`);
    return mapFeedDetail(response);
  }

  async createFeedPreview(
    feedName: AlgorithmId,
    prefs: FeedPreferences,
  ): Promise<FeedPreviewSession> {
    const response = await withTimeLimit((signal) =>
      this._fetch<ApiFeedPreviewResponse>(`/api/feeds/${encodeURIComponent(feedName)}/preview`, {
        method: "POST",
        body: JSON.stringify(serializePreferences(prefs)),
        headers: { "Content-Type": "application/json" },
        signal,
      }),
    );
    const mappedFeedName = canonicalAlgorithmId(response.feed_name);
    if (mappedFeedName === null) throw new Error("Preview returned an unknown feed");
    return {
      requestId: response.request_id,
      feedName: mappedFeedName,
      generatedAt: response.generated_at,
      expiresAt: response.expires_at,
    };
  }

  async getFeedPreview(requestId: string): Promise<FeedDetailResponse> {
    const response = await withTimeLimit((signal) =>
      this._fetch<ApiFeedDetailResponse>(`/api/feeds/previews/${encodeURIComponent(requestId)}`, {
        signal,
      }),
    );
    return mapFeedDetail(response);
  }

  async acceptFeedPreview(
    feedName: AlgorithmId,
    requestId: string,
    prefs: FeedPreferences,
    displayedItemUris: string[],
  ): Promise<AcceptedFeedPreview> {
    const response = await withTimeLimit((signal) =>
      this._fetch<ApiAcceptedFeedPreviewResponse>(
        `/api/feeds/${encodeURIComponent(feedName)}/previews/${encodeURIComponent(requestId)}/accept`,
        {
          method: "POST",
          body: JSON.stringify({
            preferences: serializePreferences(prefs),
            displayed_item_uris: displayedItemUris,
          }),
          headers: { "Content-Type": "application/json" },
          signal,
        },
      ),
    );
    return {
      requestId: response.request_id,
      preferences: mapPreferences(response.preferences),
      acceptedUntil: response.accepted_until ?? null,
    };
  }

  async getPreferences(): Promise<FeedPreferencesByFeed> {
    const response = await this._fetch<ApiPreferencesResponse>("/api/feeds/preferences");
    const mapped: FeedPreferencesByFeed = {};
    for (const [feedName, preferences] of Object.entries(response.feeds)) {
      if (isAlgorithmId(feedName)) mapped[feedName] = mapSavedPreferences(preferences);
    }
    return mapped;
  }

  // Values pass through as the api sends them: no rounding or renormalizing,
  // so a tile saves exactly the definition the api matches against.
  async getPresets(): Promise<FeedPresetsByFeed> {
    const response = await this._fetch<ApiPresetsResponse>("/api/feeds/presets");
    const mapped: FeedPresetsByFeed = {};
    for (const [feedName, presets] of Object.entries(response.feeds)) {
      if (!isAlgorithmId(feedName)) continue;
      mapped[feedName] = presets.flatMap((preset): FeedPreset[] =>
        isPresetKey(preset.key)
          ? [{ key: preset.key, preferences: mapPreferences(preset.preferences) }]
          : [],
      );
    }
    return mapped;
  }

  async markSettingsVisited(): Promise<void> {
    await this._fetch<unknown>("/api/feeds/settings-visit", { method: "POST" });
  }

  async patchPreferences(
    feedName: AlgorithmId,
    prefs: FeedPreferences,
    preset?: PresetKey | null,
  ): Promise<SavedFeedPreferences> {
    const body: ApiSavedPreferences = serializePreferences(prefs);
    if (preset !== undefined) body.preset = preset;
    const response = await this._fetch<ApiSavedPreferences>(
      `/api/feeds/preferences/${encodeURIComponent(feedName)}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
        headers: { "Content-Type": "application/json" },
      },
    );
    return mapSavedPreferences(response);
  }

  async getLlmPrompt(): Promise<LlmPromptStatus> {
    let response: ApiLlmPrompt | null;
    try {
      response = await this._fetch<ApiLlmPrompt | null>("/api/feeds/llm-query-vectors/current");
    } catch (error) {
      // 403 is the api saying the llm-cg feature flag is off for this account.
      if (error instanceof FeedApiError && error.status === 403) return { enabled: false };
      throw error;
    }
    if (response == null) return { enabled: true, prompt: null };
    return {
      enabled: true,
      prompt: {
        promptKey: response.prompt_key,
        prompt: response.prompt,
        createdAt: response.created_at,
      },
    };
  }

  async fitLlmPrompt(prompt: string): Promise<LlmPrompt> {
    const response = await this._fetch<{ vector_id: string }>("/api/feeds/llm-query-vectors/fit", {
      method: "POST",
      body: JSON.stringify({ prompt }),
      headers: { "Content-Type": "application/json" },
    });
    return { promptKey: response.vector_id, prompt, createdAt: new Date().toISOString() };
  }

  async removeLlmPrompt(promptKey: string): Promise<SavedFeedPreferences> {
    const response = await this._fetch<ApiSavedPreferences>(
      `/api/feeds/llm-query-vectors/current?prompt_key=${encodeURIComponent(promptKey)}`,
      { method: "DELETE" },
    );
    return mapSavedPreferences(response);
  }

  private async _fetch<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await this.getAuthToken();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (init?.headers) {
      const extra = new Headers(init.headers);
      extra.forEach((value, key) => {
        headers[key] = value;
      });
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "unknown error");
      let detail: unknown;
      try {
        const parsed: unknown = JSON.parse(body);
        if (typeof parsed === "object" && parsed !== null && "detail" in parsed) {
          detail = parsed.detail;
        }
      } catch {
        // Proxies can return HTML or plain text instead of the API's JSON.
      }
      const retryAfter = res.headers.get("Retry-After");
      const seconds = retryAfter?.trim() ? Number(retryAfter) : NaN;
      const retryAt = retryAfter && !Number.isFinite(seconds) ? Date.parse(retryAfter) : NaN;
      const retryAfterSeconds =
        Number.isFinite(seconds) && seconds >= 0
          ? seconds
          : Number.isFinite(retryAt)
            ? Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
            : undefined;
      throw new FeedApiError(res.status, `API ${String(res.status)}: ${body}`, {
        detail,
        retryAfterSeconds,
        requestId: res.headers.get("x-request-id") ?? undefined,
      });
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }
}
