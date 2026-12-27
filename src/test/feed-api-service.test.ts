import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";
import { FeedApiError } from "../services/types";
import { API_PRESETS_RESPONSE } from "./fixtures/feed-presets";

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("FeedApiService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("removes the current prompt with its encoded key and maps the resulting preferences", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        source_weights: {
          following: 0.3,
          network_likes: 0.2,
          authors_topics: 0.25,
          popular: 0.25,
          llm: 0,
        },
        freshness: 3,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));
    await expect(service.removeLlmPrompt("a key/+?")).resolves.toEqual({
      sourceWeights: {
        following: 0.3,
        networkLikes: 0.2,
        authorsTopics: 0.25,
        popular: 0.25,
        llm: 0,
      },
      freshness: 3,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/feeds/llm-query-vectors/current?prompt_key=a%20key%2F%2B%3F",
      {
        method: "DELETE",
        headers: { Authorization: "Bearer token" },
      },
    );
  });

  it("preserves structured errors, retry metadata and the server request ID", async () => {
    const detail = {
      code: "llm_query_vector_rate_limited",
      scopes: ["user"],
      retry_at: "2026-10-26T15:30:00Z",
      retry_after_seconds: 120,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail }), {
          status: 429,
          headers: { "Retry-After": "120", "x-request-id": "request-123" },
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));
    await expect(service.fitLlmPrompt("science")).rejects.toMatchObject({
      name: "FeedApiError",
      status: 429,
      detail,
      retryAfterSeconds: 120,
      requestId: "request-123",
    });
  });

  it.each(["not JSON", "{broken", "null", "[]"])("tolerates error body %s", async (body) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 502 })));
    const service = new FeedApiService("", () => Promise.resolve("token"));
    await expect(service.fitLlmPrompt("science")).rejects.toBeInstanceOf(FeedApiError);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 502 })));
    await expect(service.fitLlmPrompt("science")).rejects.toMatchObject({
      status: 502,
      detail: undefined,
      retryAfterSeconds: undefined,
    });
  });

  it("accepts an HTTP date in Retry-After and ignores invalid retry headers", async () => {
    const service = new FeedApiService("", () => Promise.resolve("token"));
    const retry = new Date(Date.now() + 120_000).toUTCString();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("limited", {
          status: 429,
          headers: { "Retry-After": retry },
        }),
      ),
    );
    await expect(service.fitLlmPrompt("science")).rejects.toMatchObject({
      retryAfterSeconds: expect.any(Number) as unknown,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("limited", {
          status: 429,
          headers: { "Retry-After": "invalid" },
        }),
      ),
    );
    await expect(service.fitLlmPrompt("science")).rejects.toMatchObject({
      retryAfterSeconds: undefined,
    });
  });

  it("records a Settings visit through the authenticated API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.markSettingsVisited()).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/feeds/settings-visit",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer token" },
      }),
    );
  });

  it("maps feed summaries from snake_case", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          feeds: [
            {
              request_id: "req-1",
              generated_at: "2026-07-15T12:00:00Z",
              feed_name: "your-feed",
              api_release_sha: "api-sha-summary",
              generator_diagnostics: [
                {
                  name: "followed_users",
                  weight: 0.7,
                  requested_count: 70,
                  returned_count: 20,
                  contributed_count: 8,
                  status: "success",
                  reason: null,
                  mode: "primary",
                },
              ],
            },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.listFeeds()).resolves.toEqual({
      feeds: [
        {
          requestId: "req-1",
          generatedAt: "2026-07-15T12:00:00Z",
          feedName: "your-feed",
          apiReleaseSha: "api-sha-summary",
          generatorDiagnostics: [
            {
              name: "followed_users",
              weight: 0.7,
              requestedCount: 70,
              returnedCount: 20,
              contributedCount: 8,
              status: "success",
              reason: null,
              mode: "primary",
            },
          ],
        },
      ],
    });
  });

  it("maps published Bluesky rkeys to their canonical feed pages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          feeds: [
            { request_id: "green", generated_at: "2026-08-07T10:00:00Z", feed_name: "a0-yf" },
            { request_id: "friends", generated_at: "2026-08-07T09:00:00Z", feed_name: "fd-bof" },
            { request_id: "random", generated_at: "2026-08-07T08:00:00Z", feed_name: "67-r" },
            { request_id: "internal", generated_at: "2026-08-07T07:00:00Z", feed_name: "op-tt" },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const response = await service.listFeeds();

    expect(response.feeds?.map((feed) => [feed.requestId, feed.feedName])).toEqual([
      ["green", "your-feed"],
      ["friends", "best-of-friends"],
      ["random", "random"],
    ]);
  });

  it("maps nested feed details from snake_case", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          request_id: "req-1",
          generated_at: "2026-07-15T12:00:00Z",
          api_release_sha: "api-sha-detail",
          stored_item_count: 4,
          displayed_item_count: 1,
          publicly_filtered_count: 2,
          unavailable_count: 1,
          items: [
            {
              at_uri: "at://post/1",
              rank: 1,
              rank_score: 0.9,
              after_rank_position: 2,
              author: { handle: "alice.test", display_name: "Alice", avatar_url: null },
              created_at: null,
              content: "hello",
              generators: [{ name: "two_tower", score: 0.8 }],
              model_scores: [{ name: "ranker", weight: 1, score: 0.9 }],
              politics_adjustment: {
                setting: 2,
                topic_score: 0.5,
                score_multiplier: 1.5,
                score_before: 0.6,
                score_after: 0.9,
              },
              diversification: {
                relevance: 0.9,
                score: 0.8,
                author_penalty: 0.1,
                content_penalty: 0.2,
                author_penalty_setting: 0.2,
                topic_penalty_setting: 0.8,
                relevance_weight: 0.5,
                author_penalty_weight: 0.1,
                topic_penalty_weight: 0.4,
              },
              media: {
                image_urls: ["https://example.com/image.jpg"],
                video_url: null,
                link_card_url: null,
                link_card_title: null,
                link_card_description: null,
                labels: ["image"],
              },
              engagement: { reply_count: 1, repost_count: 2, like_count: 3 },
              post_url: "https://bsky.app/post/1",
            },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const response = await service.getFeedDetail("req-1");

    expect(response.requestId).toBe("req-1");
    expect(response.apiReleaseSha).toBe("api-sha-detail");
    expect(response.filteringCounts).toEqual({
      storedItemCount: 4,
      displayedItemCount: 1,
      publiclyFilteredCount: 2,
      blockedItemCount: 0,
      blockCheckUnavailableCount: 0,
      unavailableCount: 1,
      partialItemCount: 0,
    });
    expect(response.items?.[0]).toMatchObject({
      atUri: "at://post/1",
      rankScore: 0.9,
      afterRankPosition: 2,
      author: { displayName: "Alice", avatarUrl: null },
      modelScores: [{ name: "ranker", weight: 1, score: 0.9 }],
      politicsAdjustment: {
        setting: 2,
        topicScore: 0.5,
        scoreMultiplier: 1.5,
        scoreBefore: 0.6,
        scoreAfter: 0.9,
      },
      diversification: {
        authorPenalty: 0.1,
        contentPenalty: 0.2,
        authorPenaltySetting: 0.2,
        topicPenaltySetting: 0.8,
        relevanceWeight: 0.5,
        authorPenaltyWeight: 0.1,
        topicPenaltyWeight: 0.4,
      },
      media: { imageUrls: ["https://example.com/image.jpg"], videoThumbnailUrl: null },
      engagement: { replyCount: 1, repostCount: 2, likeCount: 3 },
      postUrl: "https://bsky.app/post/1",
    });
  });

  it.each([
    ["https://video.bsky.app/thumbnail.jpg", "https://video.bsky.app/thumbnail.jpg"],
    [null, null],
    [undefined, null],
  ])("maps the video thumbnail URL: %s", async (thumbnail, expected) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          request_id: "video",
          generated_at: "2026-07-15T12:00:00Z",
          items: [
            {
              at_uri: "at://post/video",
              generators: [],
              model_scores: [],
              media: {
                image_urls: [],
                video_url: "https://video.bsky.app/playlist.m3u8",
                video_thumbnail_url: thumbnail,
                link_card_url: null,
                link_card_title: null,
                link_card_description: null,
                labels: ["video"],
              },
            },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const response = await service.getFeedDetail("video");

    expect(response.items?.[0]?.media?.videoThumbnailUrl).toBe(expected);
  });

  it.each([undefined, null])("accepts legacy politics metadata: %s", async (adjustment) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          request_id: "legacy",
          generated_at: "2026-07-15T12:00:00Z",
          items: [
            {
              at_uri: "at://post/legacy",
              politics_adjustment: adjustment,
              generators: [],
              model_scores: [],
            },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const response = await service.getFeedDetail("legacy");

    expect(response.items?.[0]?.politicsAdjustment).toBeNull();
  });

  it("preserves zero and missing topic values in a preview's politics adjustment", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          request_id: "preview",
          generated_at: "2026-07-15T12:00:00Z",
          items: [
            {
              at_uri: "at://post/preview",
              generators: [],
              model_scores: [],
              politics_adjustment: {
                setting: 0,
                topic_score: null,
                score_multiplier: 1,
                score_before: 0,
                score_after: 0,
              },
            },
          ],
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const response = await service.getFeedPreview("preview");

    expect(response.items?.[0]?.politicsAdjustment).toEqual({
      setting: 0,
      topicScore: null,
      scoreMultiplier: 1,
      scoreBefore: 0,
      scoreAfter: 0,
    });
  });

  it("maps preference responses from snake_case", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          feeds: {
            "your-feed": {
              source_weights: {
                following: 0.3,
                network_likes: 0.2,
                authors_topics: 0.25,
                popular: 0.25,
                llm: 0,
              },
              freshness: 4,
              purpose: 0.65,
              politics: 0,
              author_penalty: 0.2,
              topic_penalty: 0.8,
            },
            "best-of-friends": {
              freshness: 2,
              purpose: 0.35,
              politics: 2,
              author_penalty: 0.9,
              topic_penalty: 0.1,
            },
            random: { freshness: 1 },
          },
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getPreferences()).resolves.toEqual({
      "your-feed": {
        sourceWeights: {
          following: 0.3,
          networkLikes: 0.2,
          authorsTopics: 0.25,
          popular: 0.25,
          llm: 0,
        },
        freshness: 4,
        purpose: 0.65,
        politics: 0,
        authorPenalty: 0.2,
        topicPenalty: 0.8,
      },
      "best-of-friends": {
        freshness: 2,
        purpose: 0.35,
        politics: 2,
        authorPenalty: 0.9,
        topicPenalty: 0.1,
      },
      random: { freshness: 1 },
    });
  });

  it("maps legacy three-source preferences with no network likes weight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          feeds: {
            "your-feed": {
              source_weights: {
                following: 0.4,
                authors_topics: 0.3,
                popular: 0.3,
                llm: 0,
              },
            },
          },
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getPreferences()).resolves.toMatchObject({
      "your-feed": {
        sourceWeights: {
          following: 0.4,
          networkLikes: 0,
          authorsTopics: 0.3,
          popular: 0.3,
          llm: 0,
        },
      },
    });
  });

  it("serializes preference updates as snake_case", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ freshness: 2, author_penalty: 0.2, topic_penalty: 0.8 }));
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await service.patchPreferences("best-of-friends", {
      freshness: 2,
      authorPenalty: 0.2,
      topicPenalty: 0.8,
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/feeds/preferences/best-of-friends");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      freshness: 2,
      author_penalty: 0.2,
      topic_penalty: 0.8,
    });
  });

  it("reads preset definitions in API order without rounding, dropping unknown feeds and keys", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        feeds: {
          "your-feed": [
            ...API_PRESETS_RESPONSE.feeds["your-feed"],
            { key: "unknown", preferences: { freshness: 1 } },
          ],
          "not-a-feed": API_PRESETS_RESPONSE.feeds["your-feed"],
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const presets = await service.getPresets();

    expect(fetchMock).toHaveBeenCalledWith("/api/feeds/presets", {
      headers: { Authorization: "Bearer token" },
    });
    expect(Object.keys(presets)).toEqual(["your-feed"]);
    expect(presets["your-feed"]?.map((preset) => preset.key)).toEqual([
      "calmer",
      "people",
      "ideas",
      "balanced",
    ]);
    expect(presets["your-feed"]?.[0]?.preferences).toEqual({
      sourceWeights: {
        following: 0.39,
        networkLikes: 0.29,
        authorsTopics: 0.26,
        popular: 0.06,
        llm: 0,
      },
      freshness: 2,
      purpose: 0.85,
      politics: 0,
      authorPenalty: 0.9,
      topicPenalty: 0.9,
    });
  });

  it.each([
    ["a known key", { preset: "people" }, "people"],
    ["no field", {}, undefined],
    ["null", { preset: null }, undefined],
    ["an unknown key", { preset: "retired" }, undefined],
  ] as const)("maps a saved preset given as %s", async (_label, extra, expected) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ feeds: { "your-feed": { freshness: 5, ...extra } } })),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const saved = await service.getPreferences();

    expect(saved["your-feed"]?.preset).toBe(expected);
    expect(saved["your-feed"]?.freshness).toBe(5);
  });

  it("reads the prompt removal's null preset as no preset", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ freshness: 3, preset: null })),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.removeLlmPrompt("key")).resolves.toEqual({ freshness: 3 });
  });

  it.each([
    ["a key", "calmer" as const, { freshness: 2, preset: "calmer" }],
    ["null", null, { freshness: 2, preset: null }],
    ["nothing", undefined, { freshness: 2 }],
  ])("sends %s as the PATCH preset and reads the reported one", async (_label, preset, body) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ freshness: 2, preset: "calmer" }));
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const saved = await service.patchPreferences("your-feed", { freshness: 2 }, preset);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect(saved.preset).toBe("calmer");
  });

  it("maps the current llm prompt from snake_case", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          prompt_key: "v2",
          prompt: "hopeful science",
          created_at: "2026-09-17T10:00:00Z",
        }),
      ),
    );
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getLlmPrompt()).resolves.toEqual({
      enabled: true,
      prompt: {
        promptKey: "v2",
        prompt: "hopeful science",
        createdAt: "2026-09-17T10:00:00Z",
      },
    });
  });

  it("reads an empty 204 as no llm prompt", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getLlmPrompt()).resolves.toEqual({ enabled: true, prompt: null });
  });

  it("reads a 403 as the llm-cg flag being off for this account", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 })));
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getLlmPrompt()).resolves.toEqual({ enabled: false });
  });

  it("still surfaces other llm prompt failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("down", { status: 503 })));
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(service.getLlmPrompt()).rejects.toThrow("API 503");
  });

  it("posts the prompt to the fit route and keeps the stored vector id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ vector_id: "v3", keywords: ["x"] }));
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const fitted = await service.fitLlmPrompt("less complaining");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/feeds/llm-query-vectors/fit");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ prompt: "less complaining" });
    expect(fitted).toMatchObject({ promptKey: "v3", prompt: "less complaining" });
  });

  it.each(
    (["your-feed", "best-of-friends"] as const).flatMap((feedName) =>
      [0, 1.75, 2].map((politics) => ({ feedName, politics })),
    ),
  )(
    "round-trips a sparse politics patch of $politics for $feedName",
    async ({ feedName, politics }) => {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ politics }));
      vi.stubGlobal("fetch", fetchMock);
      const service = new FeedApiService("", () => Promise.resolve("token"));

      await expect(service.patchPreferences(feedName, { politics })).resolves.toEqual({
        politics,
      });

      expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/feeds/preferences/${feedName}`);
      const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(init.method).toBe("PATCH");
      expect(JSON.parse(init.body as string)).toEqual({ politics });
    },
  );

  it("serializes atomic source weights as snake_case", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        source_weights: {
          following: 0.4,
          network_likes: 0.2,
          authors_topics: 0.15,
          popular: 0.25,
          llm: 0,
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await service.patchPreferences("your-feed", {
      sourceWeights: {
        following: 0.4,
        networkLikes: 0.2,
        authorsTopics: 0.15,
        popular: 0.25,
        llm: 0,
      },
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({
      source_weights: {
        following: 0.4,
        network_likes: 0.2,
        authors_topics: 0.15,
        popular: 0.25,
        llm: 0,
      },
    });
  });

  it.each([
    {
      label: "Following",
      weights: { following: 1, networkLikes: 0, authorsTopics: 0, popular: 0, llm: 0 },
      wire: { following: 1, network_likes: 0, authors_topics: 0, popular: 0, llm: 0 },
    },
    {
      label: "Liked by Following",
      weights: { following: 0, networkLikes: 1, authorsTopics: 0, popular: 0, llm: 0 },
      wire: { following: 0, network_likes: 1, authors_topics: 0, popular: 0, llm: 0 },
    },
  ])("preserves every zero in a 100% $label preview payload", async ({ weights, wire }) => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        request_id: "preview-100",
        feed_name: "your-feed",
        generated_at: "2026-08-23T12:00:00Z",
        expires_at: "2026-08-23T12:10:00Z",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await service.createFeedPreview("your-feed", { sourceWeights: weights });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ source_weights: wire });
  });

  it("creates a preview from a sparse draft without persisting it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        request_id: "preview-1",
        feed_name: "your-feed",
        generated_at: "2026-08-23T12:00:00Z",
        expires_at: "2026-08-23T12:10:00Z",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(
      service.createFeedPreview("your-feed", { freshness: 2, purpose: 0.65, politics: 0 }),
    ).resolves.toEqual({
      requestId: "preview-1",
      feedName: "your-feed",
      generatedAt: "2026-08-23T12:00:00Z",
      expiresAt: "2026-08-23T12:10:00Z",
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/feeds/your-feed/preview");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ freshness: 2, purpose: 0.65, politics: 0 });
  });

  it("sends an empty object when refreshing a saved-settings baseline", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        request_id: "preview-baseline",
        feed_name: "random",
        generated_at: "2026-08-23T12:00:00Z",
        expires_at: "2026-08-23T12:10:00Z",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await service.createFeedPreview("random", {});

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({});
  });

  it("fetches preview details from the ownership-checked preview route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        request_id: "preview-1",
        generated_at: "2026-08-23T12:00:00Z",
        items: [],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    const detail = await service.getFeedPreview("preview-1");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/feeds/previews/preview-1");
    expect(detail.requestId).toBe("preview-1");
    expect(detail.items).toEqual([]);
  });

  it("accepts a preview with its sparse draft and exact displayed URI order", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        request_id: "preview-1",
        preferences: { freshness: 2, purpose: 0.65, politics: 0 },
        accepted_until: null,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const service = new FeedApiService("", () => Promise.resolve("token"));

    await expect(
      service.acceptFeedPreview(
        "your-feed",
        "preview-1",
        { freshness: 2, purpose: 0.65, politics: 0 },
        ["at://post/2", "at://post/1"],
      ),
    ).resolves.toEqual({
      requestId: "preview-1",
      preferences: { freshness: 2, purpose: 0.65, politics: 0 },
      acceptedUntil: null,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/feeds/your-feed/previews/preview-1/accept");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      preferences: { freshness: 2, purpose: 0.65, politics: 0 },
      displayed_item_uris: ["at://post/2", "at://post/1"],
    });
  });

  describe("preview time limit", () => {
    const TOO_LONG = "Something went wrong. Please try again.";
    const never = (): Promise<never> => new Promise(() => undefined);
    const token = (): Promise<string> => Promise.resolve("token");
    const CALLS: [string, (service: FeedApiService) => Promise<unknown>][] = [
      ["create", (service) => service.createFeedPreview("your-feed", {})],
      ["read", (service) => service.getFeedPreview("preview-1")],
      ["accept", (service) => service.acceptFeedPreview("your-feed", "preview-1", {}, [])],
    ];

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // Holds once 60 s have passed, and not before.
    async function expectGivenUp(call: Promise<unknown>): Promise<void> {
      let settled = false;
      const outcome = expect(call).rejects.toThrow(TOO_LONG);
      void call.catch(() => undefined).finally(() => (settled = true));
      await vi.advanceTimersByTimeAsync(59_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await outcome;
      expect(vi.getTimerCount()).toBe(0);
    }

    it.each(CALLS)("gives up on a %s request that never answers", async (_name, call) => {
      const fetchMock = vi.fn(never);
      vi.stubGlobal("fetch", fetchMock);

      await expectGivenUp(call(new FeedApiService("", token)));

      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect(init.signal?.aborted).toBe(true);
    });

    it.each(CALLS)("counts the auth token in the limit for %s", async (_name, call) => {
      const fetchMock = vi.fn(never);
      vi.stubGlobal("fetch", fetchMock);

      await expectGivenUp(call(new FeedApiService("", never)));

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(CALLS)("counts reading the body in the limit for %s", async (_name, call) => {
      vi.stubGlobal("fetch", () => Promise.resolve({ ok: true, status: 200, json: never }));

      await expectGivenUp(call(new FeedApiService("", token)));
    });

    it.each([
      ["success", 200],
      ["failure", 500],
    ])("leaves no timer running after a %s", async (_name, status) => {
      vi.stubGlobal("fetch", () =>
        Promise.resolve(new Response(JSON.stringify({ items: [] }), { status })),
      );

      await new FeedApiService("", token).getFeedPreview("preview-1").catch(() => undefined);

      expect(vi.getTimerCount()).toBe(0);
    });

    it("puts no limit on a settings save", async () => {
      const fetchMock = vi.fn(never);
      vi.stubGlobal("fetch", fetchMock);

      void new FeedApiService("", token).patchPreferences("your-feed", { freshness: 2 });
      await vi.advanceTimersByTimeAsync(0);

      expect(vi.getTimerCount()).toBe(0);
      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect(init.signal).toBeUndefined();
    });
  });
});
