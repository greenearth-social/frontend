import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApiFeedItem,
  FeedDetailResponse,
  GeneratorDiagnostic,
} from "../models/feed-debug-snapshot";
import { FeedApiError, type FeedPreferences } from "../services/types";
import type { RootStore } from "../stores/root-store";
import {
  SettingsPreviewStore,
  type GeneratedSettingsPreview,
} from "../stores/settings-preview-store";

function apiItem(atUri: string): ApiFeedItem {
  return {
    atUri,
    rank: 1,
    rankScore: 0.8,
    afterRankPosition: 1,
    author: { handle: "author.test", displayName: "Author", avatarUrl: null },
    createdAt: "2026-08-23T12:00:00Z",
    content: atUri,
    generators: [{ name: "followed_users", score: 0.8 }],
    modelScores: [],
    diversification: null,
    media: null,
    engagement: null,
    postUrl: null,
  };
}

function detail(
  requestId: string,
  uris: string[],
  generatedAt = new Date().toISOString(),
): FeedDetailResponse {
  return {
    requestId,
    generatedAt,
    apiReleaseSha: null,
    items: uris.map(apiItem),
    filteringCounts: {
      storedItemCount: uris.length,
      displayedItemCount: uris.length,
      publiclyFilteredCount: 0,
      unavailableCount: 0,
      partialItemCount: 0,
    },
    generatorDiagnostics: [],
  };
}

function harness(generatedAt = new Date().toISOString()) {
  const createFeedPreview = vi.fn().mockResolvedValue({
    requestId: "preview-1",
    feedName: "your-feed",
    generatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
  });
  const getFeedPreview = vi.fn().mockResolvedValue(detail("preview-1", ["b", "a", "new"]));
  const acceptFeedPreview = vi.fn().mockResolvedValue({
    requestId: "preview-1",
    preferences: {},
    acceptedUntil: null,
  });
  const listFeeds = vi.fn().mockResolvedValue({
    feeds: [
      {
        requestId: "baseline-1",
        generatedAt,
        feedName: "your-feed",
        apiReleaseSha: null,
        generatorDiagnostics: [],
      },
    ],
  });
  const getFeedDetail = vi.fn().mockResolvedValue(detail("baseline-1", ["a", "b", "c"]));
  const preferencesStore = { llmPrompt: null as { promptKey: string } | null };
  const root = {
    preferencesStore,
    services: {
      feedApiService: {
        listFeeds,
        getFeedDetail,
        createFeedPreview,
        getFeedPreview,
        acceptFeedPreview,
      },
    },
  } as unknown as RootStore;
  return {
    root,
    preferencesStore,
    acceptFeedPreview,
    createFeedPreview,
    getFeedDetail,
    getFeedPreview,
    listFeeds,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

/** A detail whose posts named in `limited` came back without their details. */
function partialDetail(uris: string[], limited: string[] = []): FeedDetailResponse {
  const response = detail("preview-1", uris);
  response.items = uris.map((uri) => ({ ...apiItem(uri), isPartial: limited.includes(uri) }));
  response.filteringCounts.partialItemCount = limited.length;
  return response;
}

/** What the page does before it asks for details: preview, accept, display. */
async function showPreview(store: SettingsPreviewStore, patch: FeedPreferences): Promise<void> {
  const generated = await store.preview(patch);
  if (!generated) throw new Error("Expected a preview");
  const accepted = await store.acceptGeneratedPreview(generated, patch);
  if (!accepted) throw new Error("Expected an accepted preview");
  store.acceptPreview(accepted);
}

describe("SettingsPreviewStore", () => {
  it("loads a fresh served slate as the neutral baseline", async () => {
    const { root, getFeedDetail } = harness();
    const store = new SettingsPreviewStore(root);

    await store.activateFeed("your-feed");

    expect(getFeedDetail).toHaveBeenCalledWith("baseline-1");
    expect(store.baselineItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.isDisplayingBaseline).toBe(true);
  });

  it("accepts the exact hydrated Preview before making it displayable", async () => {
    const { root, acceptFeedPreview, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch: FeedPreferences = {
      sourceWeights: {
        following: 0.4,
        networkLikes: 0.2,
        authorsTopics: 0.2,
        popular: 0.2,
        llm: 0,
      },
      freshness: 2,
      purpose: 0.65,
      politics: 0,
    };

    const preview = await store.preview(patch);
    const accepted = preview ? await store.acceptGeneratedPreview(preview, patch) : null;

    expect(createFeedPreview).toHaveBeenCalledWith("your-feed", patch);
    expect(preview?.items.map((item) => item.atUri)).toEqual(["b", "a", "new"]);
    expect(acceptFeedPreview).toHaveBeenCalledWith("your-feed", "preview-1", patch, [
      "b",
      "a",
      "new",
    ]);
    if (accepted) store.acceptPreview(accepted);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["b", "a", "new"]);
    expect(store.baselineItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.isDisplayingBaseline).toBe(false);
  });

  it("rechecks and reuses matching slates when Preview is requested again", async () => {
    const { root, acceptFeedPreview, createFeedPreview, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const firstPatch = { freshness: 2, purpose: 0.4, politics: 0 };
    const secondPatch = { politics: 2, purpose: 0.4, freshness: 2 };
    createFeedPreview
      .mockResolvedValueOnce({
        requestId: "preview-a",
        feedName: "your-feed",
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      })
      .mockResolvedValueOnce({
        requestId: "preview-b",
        feedName: "your-feed",
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    getFeedPreview
      .mockResolvedValueOnce(detail("preview-a", ["a-1", "a-2"]))
      .mockResolvedValueOnce(detail("preview-b", ["b-1", "b-2"]))
      .mockResolvedValueOnce(detail("preview-a", ["a-1", "a-2"]))
      .mockResolvedValueOnce(detail("preview-b", ["b-1", "b-2"]));

    const first = await store.preview(firstPatch);
    if (first) await store.acceptGeneratedPreview(first, firstPatch);
    const second = await store.preview(secondPatch);
    if (second) await store.acceptGeneratedPreview(second, secondPatch);
    const firstAgain = await store.preview({ politics: 0, purpose: 0.4, freshness: 2 });
    if (firstAgain) await store.acceptGeneratedPreview(firstAgain, firstPatch);
    const secondAgain = await store.preview({ freshness: 2, purpose: 0.4, politics: 2 });
    if (secondAgain) await store.acceptGeneratedPreview(secondAgain, secondPatch);

    expect(createFeedPreview).toHaveBeenCalledTimes(2);
    expect(getFeedPreview.mock.calls).toEqual([
      ["preview-a"],
      ["preview-b"],
      ["preview-a"],
      ["preview-b"],
    ]);
    expect(firstAgain?.requestId).toBe("preview-a");
    expect(firstAgain?.items.map((item) => item.atUri)).toEqual(["a-1", "a-2"]);
    expect(secondAgain?.requestId).toBe("preview-b");
    expect(secondAgain?.items.map((item) => item.atUri)).toEqual(["b-1", "b-2"]);
    expect(acceptFeedPreview).toHaveBeenNthCalledWith(3, "your-feed", "preview-a", firstPatch, [
      "a-1",
      "a-2",
    ]);
    expect(acceptFeedPreview).toHaveBeenNthCalledWith(4, "your-feed", "preview-b", secondPatch, [
      "b-1",
      "b-2",
    ]);
  });

  it.each([
    ["authorPenalty", { authorPenalty: 0.2 }, { authorPenalty: 0.9 }],
    ["topicPenalty", { topicPenalty: 0.2 }, { topicPenalty: 0.9 }],
  ])("generates a new preview when %s changes", async (_control, before, after) => {
    const { root, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const base = { freshness: 2, purpose: 0.4, politics: 0 };

    await store.preview({ ...base, ...before });
    await store.preview({ ...base, ...before });
    expect(createFeedPreview).toHaveBeenCalledTimes(1);

    await store.preview({ ...base, ...after });
    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("generates again for the same settings once the prompt changes", async () => {
    const { root, preferencesStore, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2, purpose: 0.4, politics: 0 };
    preferencesStore.llmPrompt = { promptKey: "prompt-a" };

    await store.preview(patch);
    await store.preview(patch);
    expect(createFeedPreview).toHaveBeenCalledTimes(1);

    preferencesStore.llmPrompt = { promptKey: "prompt-b" };
    await store.preview(patch);
    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("does not reuse a preview that was still running when the prompt changed", async () => {
    const { root, preferencesStore, createFeedPreview, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2, purpose: 0.4, politics: 0 };
    preferencesStore.llmPrompt = { promptKey: "prompt-a" };
    const slowDetail = deferred<FeedDetailResponse>();
    getFeedPreview.mockReturnValueOnce(slowDetail.promise);

    const running = store.preview(patch);
    preferencesStore.llmPrompt = { promptKey: "prompt-b" };
    slowDetail.resolve(detail("preview-1", ["old-prompt"]));
    await running;
    await store.preview(patch);

    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("does not reuse a preview that was still running when the account changed", async () => {
    const { root, createFeedPreview, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    store.activateAccount("account-a");
    await store.activateFeed("your-feed");
    const patch = { freshness: 2, purpose: 0.4, politics: 0 };
    const slowDetail = deferred<FeedDetailResponse>();
    getFeedPreview.mockReturnValueOnce(slowDetail.promise);

    const running = store.preview(patch);
    store.activateAccount("account-b");
    await store.activateFeed("your-feed");
    slowDetail.resolve(detail("preview-1", ["other-account"]));
    await running;
    await store.preview(patch);

    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("keeps settings that differ only in the prompt weight distinct", async () => {
    const { root, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const weights = { following: 0.4, networkLikes: 0.2, authorsTopics: 0.2, popular: 0.2 };

    await store.preview({ sourceWeights: { ...weights, llm: 0 } });
    await store.preview({ sourceWeights: { ...weights, llm: 0.2 } });

    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("regenerates and accepts once when the Preview cache expires", async () => {
    const { root, acceptFeedPreview, createFeedPreview, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    createFeedPreview
      .mockResolvedValueOnce({
        requestId: "preview-1",
        feedName: "your-feed",
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      })
      .mockResolvedValueOnce({
        requestId: "preview-2",
        feedName: "your-feed",
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    getFeedPreview
      .mockResolvedValueOnce(detail("preview-1", ["old-preview"]))
      .mockResolvedValueOnce(detail("preview-2", ["replacement"]))
      .mockResolvedValueOnce(detail("preview-2", ["replacement"]));
    acceptFeedPreview
      .mockRejectedValueOnce(new FeedApiError(404, "Feed preview not found"))
      .mockResolvedValueOnce({ requestId: "preview-2", preferences: patch, acceptedUntil: null });

    const preview = await store.preview(patch);
    const accepted = preview ? await store.acceptGeneratedPreview(preview, patch) : null;

    expect(createFeedPreview).toHaveBeenCalledTimes(2);
    expect(acceptFeedPreview).toHaveBeenNthCalledWith(1, "your-feed", "preview-1", patch, [
      "old-preview",
    ]);
    expect(acceptFeedPreview).toHaveBeenNthCalledWith(2, "your-feed", "preview-2", patch, [
      "replacement",
    ]);
    expect(accepted?.requestId).toBe("preview-2");

    const reused = await store.preview(patch);
    expect(reused?.requestId).toBe("preview-2");
    expect(createFeedPreview).toHaveBeenCalledTimes(2);
  });

  it("refreshes the same partial preview and stages it only after verification", async () => {
    const { root, createFeedPreview, getFeedPreview, acceptFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    const partial = detail("preview-1", ["first", "last"]);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedPreview
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(detail("preview-1", ["first", "recovered", "last"]));

    const generated = await store.preview(patch);
    if (!generated) throw new Error("Expected a partial preview");
    const displayable = await store.acceptGeneratedPreview(generated, patch);
    if (!displayable) throw new Error("Expected verified cards");
    store.acceptPreview(displayable);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["first", "last"]);
    expect(acceptFeedPreview).not.toHaveBeenCalled();

    await store.retryBlockCheck(patch, () => true);

    expect(getFeedPreview.mock.calls).toEqual([["preview-1"], ["preview-1"]]);
    expect(createFeedPreview).toHaveBeenCalledTimes(1);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["first", "recovered", "last"]);
    expect(acceptFeedPreview).toHaveBeenCalledExactlyOnceWith("your-feed", "preview-1", patch, [
      "first",
      "recovered",
      "last",
    ]);
  });

  it("recovers verified cards without staging settings edited since Preview", async () => {
    const { root, createFeedPreview, getFeedPreview, acceptFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const partial = detail("preview-1", []);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedPreview
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(detail("preview-1", ["recovered"]));
    const generated = await store.preview({ freshness: 2 });
    if (!generated) throw new Error("Expected a partial preview");
    store.acceptPreview(generated);

    await store.retryBlockCheck({ freshness: 3 }, () => true);

    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["recovered"]);
    expect(createFeedPreview).toHaveBeenCalledTimes(1);
    expect(acceptFeedPreview).not.toHaveBeenCalled();
  });

  it("prompts for an explicit update when the partial preview expires", async () => {
    const { root, createFeedPreview, getFeedPreview, acceptFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    const partial = detail("preview-1", []);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedPreview
      .mockResolvedValueOnce(partial)
      .mockRejectedValueOnce(new FeedApiError(404, "Feed preview not found"));
    const generated = await store.preview(patch);
    if (!generated) throw new Error("Expected a partial preview");
    store.acceptPreview(generated);

    await store.retryBlockCheck(patch, () => true);

    expect(store.blockCheckExpired).toBe(true);
    expect(store.blockRetryError).toBe("This preview expired. Select Retry to generate it again.");
    expect(createFeedPreview).toHaveBeenCalledTimes(1);
    expect(acceptFeedPreview).not.toHaveBeenCalled();
  });

  it("asks for Retry when the opening feed snapshot expires", async () => {
    const { root, listFeeds, getFeedDetail } = harness();
    listFeeds.mockResolvedValue({
      feeds: [
        { feedName: "your-feed", requestId: "served-1", generatedAt: new Date().toISOString() },
      ],
    });
    const partial = detail("served-1", []);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedDetail
      .mockResolvedValueOnce(partial)
      .mockRejectedValueOnce(new FeedApiError(404, "Feed not found"));
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");

    await store.retryBlockCheck({ freshness: 2 }, () => true);

    expect(store.blockRetryError).toBe(
      "This feed snapshot has expired. Select Retry to load posts.",
    );
  });

  it("asks for Retry when a re-read preview can't reach MySky", async () => {
    const { root, getFeedPreview, acceptFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    const partial = detail("preview-1", []);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedPreview
      .mockResolvedValueOnce(partial)
      .mockResolvedValueOnce(detail("preview-1", ["recovered"]));
    acceptFeedPreview.mockRejectedValueOnce(new Error("offline"));
    const generated = await store.preview(patch);
    if (!generated) throw new Error("Expected a partial preview");
    store.acceptPreview(generated);

    await store.retryBlockCheck(patch, () => true);

    expect(store.blockRetryError).toBe(
      "Preview could not be synchronized with MySky. Select Retry to try again.",
    );
  });

  it("regenerates on an explicit Preview when blocks change the cached slate", async () => {
    const { root, createFeedPreview, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    getFeedPreview
      .mockResolvedValueOnce(detail("preview-1", ["first", "blocked"]))
      .mockResolvedValueOnce(detail("preview-1", ["first"]))
      .mockResolvedValueOnce(detail("preview-2", ["first", "replacement"]));
    createFeedPreview
      .mockResolvedValueOnce({
        requestId: "preview-1",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      })
      .mockResolvedValueOnce({
        requestId: "preview-2",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });

    await store.preview(patch);
    const preview = await store.preview(patch);

    expect(getFeedPreview.mock.calls).toEqual([["preview-1"], ["preview-1"], ["preview-2"]]);
    expect(preview?.items.map((item) => item.atUri)).toEqual(["first", "replacement"]);
  });

  it("exposes a stale-preference conflict only as an internal recovery signal", async () => {
    const { root, acceptFeedPreview, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    acceptFeedPreview.mockRejectedValueOnce(
      new FeedApiError(409, "Settings changed after this preview was generated"),
    );
    const patch = { freshness: 2 };

    const preview = await store.preview(patch);
    const accepted = preview ? await store.acceptGeneratedPreview(preview, patch) : null;

    expect(accepted).toBeNull();
    expect(createFeedPreview).toHaveBeenCalledTimes(1);
    expect(acceptFeedPreview).toHaveBeenCalledTimes(1);
    expect(store.acceptanceConflict).toBe(true);
    expect(store.error).toBeNull();
    expect(JSON.stringify(store)).not.toContain("Settings changed before Preview");

    store.markPreviewSyncFailure();
    expect(store.acceptanceConflict).toBe(false);
    expect(store.error).toBe("Preview could not be synchronized with MySky. Try again.");
    expect(store.error).not.toContain("Settings changed");
  });

  it("keeps the current posts visible when preview generation fails", async () => {
    const { root, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    createFeedPreview.mockRejectedValueOnce(new Error("preview unavailable"));

    await expect(store.preview({ freshness: 2 })).resolves.toBeNull();

    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.error).toBe("Something went wrong. Please try again.");
  });

  it.each([
    ["a server error", new FeedApiError(500, 'API 500: {"detail":"test"}')],
    ["a network failure", new TypeError("Failed to fetch")],
  ])("shows its own message, not the raw text, after %s", async (_name, failure) => {
    const { root, createFeedPreview, acceptFeedPreview, listFeeds } = harness();
    const shown = "Something went wrong. Please try again.";
    const store = new SettingsPreviewStore(root);
    listFeeds.mockRejectedValueOnce(failure);
    await store.activateFeed("your-feed");
    expect(store.error).toBe(shown);

    await store.activateFeed("best-of-friends");
    createFeedPreview.mockRejectedValueOnce(failure);
    await store.preview({ freshness: 2 });
    expect(store.error).toBe(shown);

    const preview = await store.preview({ freshness: 2 });
    if (!preview) throw new Error("Expected a preview");
    acceptFeedPreview.mockRejectedValueOnce(failure);
    await store.acceptGeneratedPreview(preview, { freshness: 2 });
    expect(store.error).toBe(shown);
  });

  it("retries the same preview snapshot when hydration is partial", async () => {
    vi.useFakeTimers();
    try {
      const { root, getFeedPreview } = harness();
      const store = new SettingsPreviewStore(root);
      await store.activateFeed("your-feed");
      getFeedPreview
        .mockReset()
        .mockResolvedValueOnce(partialDetail(["ranked"], ["ranked"]))
        .mockResolvedValueOnce(partialDetail(["ranked"]));

      await showPreview(store, { freshness: 2 });
      const filling = store.fillInDetails();
      await vi.advanceTimersByTimeAsync(300);
      await filling;

      expect(getFeedPreview.mock.calls).toEqual([["preview-1"], ["preview-1"]]);
      expect(store.displayedItems[0]?.isPartial).toBe(false);
      expect(store.displayedFilteringCounts.partialItemCount).toBe(0);
      expect(store.warning).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("settles Preview hydration across multiple improving responses", async () => {
    vi.useFakeTimers();
    try {
      const { root, acceptFeedPreview, getFeedPreview } = harness();
      const store = new SettingsPreviewStore(root);
      await store.activateFeed("your-feed");
      getFeedPreview
        .mockReset()
        .mockResolvedValueOnce(partialDetail(["one", "two"], ["one", "two"]))
        .mockResolvedValueOnce(partialDetail(["one", "two"], ["two"]))
        .mockResolvedValueOnce(partialDetail(["one", "two"]));
      const patch = { freshness: 2 };

      await showPreview(store, patch);
      const filling = store.fillInDetails();
      await vi.advanceTimersByTimeAsync(300);
      expect(store.displayedItems.map((item) => item.isPartial)).toEqual([false, true]);
      expect(store.warning).toContain("1 ranked post is shown");
      await vi.advanceTimersByTimeAsync(700);
      await filling;

      expect(getFeedPreview).toHaveBeenCalledTimes(3);
      expect(store.displayedItems.map((item) => item.atUri)).toEqual(["one", "two"]);
      expect(store.displayedItems.every((item) => !item.isPartial)).toBe(true);
      expect(acceptFeedPreview).toHaveBeenCalledExactlyOnceWith("your-feed", "preview-1", patch, [
        "one",
        "two",
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows ranked fallback cards after the hydration retry remains partial", async () => {
    vi.useFakeTimers();
    try {
      const { root, getFeedPreview } = harness();
      const store = new SettingsPreviewStore(root);
      await store.activateFeed("your-feed");
      getFeedPreview.mockReset().mockResolvedValue(partialDetail(["ranked"], ["ranked"]));

      await showPreview(store, { freshness: 2 });
      const filling = store.fillInDetails();
      await vi.advanceTimersByTimeAsync(2_500);
      await filling;

      expect(getFeedPreview).toHaveBeenCalledTimes(4);
      expect(store.displayedItems[0]?.isPartial).toBe(true);
      expect(store.warning).toContain("1 ranked post is shown with limited details");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the current slate when every active generator fails", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const failed = detail("preview-1", []);
    failed.generatorDiagnostics = [
      {
        name: "network_likes",
        weight: 1,
        requestedCount: 100,
        returnedCount: 0,
        contributedCount: 0,
        status: "timeout",
        reason: "generator_timeout",
        mode: "primary",
      },
    ];
    getFeedPreview.mockReset().mockResolvedValue(failed);

    await expect(store.preview({ freshness: 2 })).resolves.toBeNull();

    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    // The store's own message is shown as written.
    expect(store.error).toBe(
      "Preview could not load Liked by Following posts. Your current preview was kept; try again.",
    );
  });

  it("accepts a truthful empty source and explains it", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const empty = detail("preview-1", []);
    empty.generatorDiagnostics = [
      {
        name: "followed_users",
        weight: 1,
        requestedCount: 100,
        returnedCount: 0,
        contributedCount: 0,
        status: "empty",
        reason: "no_candidates",
        mode: "primary",
      },
    ];
    getFeedPreview.mockReset().mockResolvedValue(empty);

    const preview = await store.preview({ freshness: 2 });
    expect(preview).not.toBeNull();
    if (preview) store.acceptPreview(preview);

    expect(store.displayedItems).toEqual([]);
    expect(store.warning).toContain("Following returned no candidates");
  });

  it("explains when feed history exhausted the selected source", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const empty = detail("preview-1", []);
    empty.generatorDiagnostics = [
      {
        name: "followed_users",
        weight: 1,
        requestedCount: 100,
        returnedCount: 0,
        contributedCount: 0,
        status: "empty",
        reason: "history_exclusions",
        mode: "primary",
      },
    ];
    getFeedPreview.mockReset().mockResolvedValue(empty);

    const preview = await store.preview({ freshness: 2 });
    expect(preview).not.toBeNull();
    if (preview) store.acceptPreview(preview);

    expect(store.warning).toContain("Following only found posts already excluded by feed history");
  });

  it("uses an empty hypothetical request to replace an old baseline", async () => {
    const { root, createFeedPreview, getFeedPreview } = harness(
      new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    );
    const store = new SettingsPreviewStore(root);

    await store.activateFeed("your-feed");

    expect(createFeedPreview).toHaveBeenCalledWith("your-feed", {});
    expect(getFeedPreview).toHaveBeenCalledWith("preview-1");
    expect(store.baselineItems.map((item) => item.atUri)).toEqual(["b", "a", "new"]);
  });

  it("adopts a newer served slate and resets the displayed comparison", async () => {
    const baselineGeneratedAt = new Date(Date.now() - 60_000).toISOString();
    const newerGeneratedAt = new Date().toISOString();
    const { root, listFeeds, getFeedDetail } = harness(baselineGeneratedAt);
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    listFeeds.mockResolvedValueOnce({
      feeds: [
        {
          requestId: "served-2",
          generatedAt: newerGeneratedAt,
          feedName: "your-feed",
          apiReleaseSha: null,
          generatorDiagnostics: [],
        },
      ],
    });
    getFeedDetail.mockResolvedValueOnce(detail("served-2", ["new-a", "new-b"], newerGeneratedAt));

    await expect(store.refreshBaselineIfNew("your-feed")).resolves.toEqual({
      status: "updated",
    });
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["new-a", "new-b"]);
    expect(store.isDisplayingBaseline).toBe(true);
  });

  it("retains the current baseline and exposes refresh errors for retry", async () => {
    const { root, listFeeds } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    listFeeds.mockRejectedValueOnce(new Error("history unavailable"));

    await expect(store.refreshBaselineIfNew("your-feed")).resolves.toEqual({ status: "error" });
    expect(store.baselineItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.baselineRefreshError).toBe("history unavailable");
  });

  it("shares duplicate activation work for the same feed", async () => {
    const { root, listFeeds } = harness();
    const pendingList = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pendingList.promise);
    const store = new SettingsPreviewStore(root);

    const first = store.activateFeed("your-feed");
    const second = store.activateFeed("your-feed");

    expect(listFeeds).toHaveBeenCalledTimes(1);
    pendingList.resolve({
      feeds: [
        {
          requestId: "baseline-1",
          generatedAt: new Date().toISOString(),
          feedName: "your-feed",
          apiReleaseSha: null,
          generatorDiagnostics: [],
        },
      ],
    });
    await Promise.all([first, second]);
    expect(store.isLoadingBaseline).toBe(false);
  });

  it("shares duplicate baseline synchronization for the same feed", async () => {
    const { root, listFeeds } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    listFeeds.mockClear();
    const pendingList = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pendingList.promise);

    const first = store.refreshBaselineIfNew("your-feed");
    const second = store.refreshBaselineIfNew("your-feed");

    expect(listFeeds).toHaveBeenCalledTimes(1);
    pendingList.resolve({ feeds: [] });
    await expect(Promise.all([first, second])).resolves.toEqual([
      { status: "unchanged" },
      { status: "unchanged" },
    ]);
    expect(store.isRefreshingBaseline).toBe(false);
  });

  it("clears stale preview state immediately when switching feeds", async () => {
    const { root, createFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const pendingPreview = deferred<Awaited<ReturnType<typeof createFeedPreview>>>();
    createFeedPreview.mockReturnValueOnce(pendingPreview.promise);

    const preview = store.preview({ freshness: 2 });
    expect(store.isGenerating).toBe(true);
    await store.activateFeed("random");

    expect(store.activeFeed).toBe("random");
    expect(store.isGenerating).toBe(false);
    expect(store.isLoadingBaseline).toBe(false);
    pendingPreview.resolve({
      requestId: "stale-preview",
      feedName: "your-feed",
      generatedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    await expect(preview).resolves.toBeNull();
    expect(store.isGenerating).toBe(false);
  });

  it("clears stale refresh state immediately when switching feeds", async () => {
    const { root, listFeeds } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const pendingRefresh = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pendingRefresh.promise);

    const refresh = store.refreshBaselineIfNew("your-feed");
    expect(store.isRefreshingBaseline).toBe(true);
    await store.activateFeed("best-of-friends");

    expect(store.activeFeed).toBe("best-of-friends");
    expect(store.isRefreshingBaseline).toBe(false);
    expect(store.isLoadingBaseline).toBe(false);
    pendingRefresh.resolve({ feeds: [] });
    await expect(refresh).resolves.toEqual({ status: "deferred" });
    expect(store.isRefreshingBaseline).toBe(false);
  });

  it("allows preview during baseline loading and ignores a late baseline display", async () => {
    const { root, listFeeds } = harness();
    const pendingBaseline = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pendingBaseline.promise);
    const store = new SettingsPreviewStore(root);

    const activation = store.activateFeed("your-feed");
    expect(store.isLoadingBaseline).toBe(true);
    const preview = await store.preview({ freshness: 2 });
    expect(preview).not.toBeNull();
    if (preview) store.acceptPreview(preview);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["b", "a", "new"]);

    pendingBaseline.resolve({
      feeds: [
        {
          requestId: "baseline-1",
          generatedAt: new Date().toISOString(),
          feedName: "your-feed",
          apiReleaseSha: null,
          generatorDiagnostics: [],
        },
      ],
    });
    await activation;

    expect(store.baselineItems.map((item) => item.atUri)).toEqual(["a", "b", "c"]);
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["b", "a", "new"]);
    expect(store.isLoadingBaseline).toBe(false);
  });

  it("does not accept a generated slate after its feed generation changes", async () => {
    const { root, acceptFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    const preview = await store.preview(patch);
    expect(preview).not.toBeNull();

    await store.activateFeed("random");
    const randomItems = store.displayedItems.map((item) => item.atUri);
    const accepted = preview ? await store.acceptGeneratedPreview(preview, patch) : null;
    if (accepted) store.acceptPreview(accepted);

    expect(accepted).toBeNull();
    expect(acceptFeedPreview).not.toHaveBeenCalled();
    expect(store.activeFeed).toBe("random");
    expect(store.displayedItems.map((item) => item.atUri)).toEqual(randomItems);
  });
});

describe("SettingsPreviewStore abandoned runs", () => {
  const patch: FeedPreferences = { freshness: 2 };

  async function ready() {
    const mocks = harness();
    const store = new SettingsPreviewStore(mocks.root);
    await store.activateFeed("your-feed");
    return { ...mocks, store };
  }

  async function generated(store: SettingsPreviewStore): Promise<GeneratedSettingsPreview> {
    const preview = await store.preview(patch);
    if (!preview) throw new Error("Expected a preview");
    return preview;
  }

  it("shows no error for a preview that fails", async () => {
    const { store, createFeedPreview } = await ready();
    createFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.reject(new Error("preview unavailable"));
    });

    await expect(store.preview(patch)).resolves.toBeNull();

    expect(store.error).toBeNull();
    expect(store.isGenerating).toBe(false);
  });

  it.each([
    ["conflicts", new FeedApiError(409, "conflict")],
    ["fails", new Error("accept failed")],
  ])("shows no error and no conflict when an accept %s", async (_name, failure) => {
    const { store, acceptFeedPreview } = await ready();
    const preview = await generated(store);
    acceptFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.reject(failure);
    });

    await expect(store.acceptGeneratedPreview(preview, patch)).resolves.toBeNull();

    expect(store.error).toBeNull();
    expect(store.acceptanceConflict).toBe(false);
  });

  it("gives back a preview whose accept succeeds", async () => {
    const { store, acceptFeedPreview } = await ready();
    const preview = await generated(store);
    acceptFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.resolve({});
    });

    await expect(store.acceptGeneratedPreview(preview, patch)).resolves.toEqual(preview);
  });

  it("generates no new preview for an accept of an expired one", async () => {
    const { store, acceptFeedPreview, createFeedPreview } = await ready();
    const preview = await generated(store);
    createFeedPreview.mockClear();
    acceptFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.reject(new FeedApiError(404, "expired"));
    });

    await expect(store.acceptGeneratedPreview(preview, patch)).resolves.toBeNull();

    expect(createFeedPreview).not.toHaveBeenCalled();
  });

  it("does not accept a preview regenerated for an expired one", async () => {
    const { store, acceptFeedPreview, createFeedPreview } = await ready();
    const preview = await generated(store);
    acceptFeedPreview.mockClear();
    acceptFeedPreview.mockRejectedValueOnce(new FeedApiError(404, "expired"));
    createFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.resolve({ requestId: "preview-1" });
    });

    await expect(store.acceptGeneratedPreview(preview, patch)).resolves.toBeNull();

    expect(acceptFeedPreview).toHaveBeenCalledOnce();
  });

  it("generates no new preview when a cached one is gone", async () => {
    const { store, createFeedPreview, getFeedPreview } = await ready();
    await generated(store);
    createFeedPreview.mockClear();
    getFeedPreview.mockImplementationOnce(() => {
      store.abandonRun();
      return Promise.reject(new FeedApiError(404, "gone"));
    });

    await expect(store.preview(patch)).resolves.toBeNull();

    expect(createFeedPreview).not.toHaveBeenCalled();
  });

  it("keeps a newer run's error when a list is committed", async () => {
    const { store } = await ready();
    const preview = await generated(store);
    store.error = "newer failure";

    store.acceptPreview(preview, { keepError: true });

    expect(store.error).toBe("newer failure");
    expect(store.displayedItems).toEqual(preview.items);
  });
});

describe("SettingsPreviewStore fill-in of limited posts", () => {
  const patch: FeedPreferences = { freshness: 2 };
  type Store = SettingsPreviewStore;
  const uris = (store: Store): string[] => store.displayedItems.map((item) => item.atUri);
  const limited = (store: Store): boolean[] =>
    store.displayedItems.map((item) => Boolean(item.isPartial));
  const cachedItems = (store: Store) =>
    [...(store as unknown as { previewCache: Map<string, GeneratedSettingsPreview> }).previewCache]
      .map(([, preview]) => preview)
      .find((preview) => preview.requestId === "preview-1");

  async function shown(first: FeedDetailResponse) {
    const mocks = harness();
    const store = new SettingsPreviewStore(mocks.root);
    store.activateAccount("account-a");
    await store.activateFeed("your-feed");
    mocks.getFeedPreview.mockReset().mockResolvedValue(first);
    await showPreview(store, patch);
    mocks.getFeedPreview.mockClear();
    return { ...mocks, store };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a preview after one GET, limited posts and all", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    getFeedPreview.mockReset().mockResolvedValue(partialDetail(["one"], ["one"]));

    const preview = await store.preview(patch);

    expect(preview?.items[0]?.isPartial).toBe(true);
    expect(getFeedPreview).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["has an extra post", ["a", "extra", "b", "c"]],
    ["has the posts in another order", ["c", "b", "a"]],
    ["is missing a post", ["c", "a"]],
  ])("keeps the same posts in the same order when an answer %s", async (_name, answer) => {
    const { store, getFeedPreview, acceptFeedPreview } = await shown(
      partialDetail(["a", "b", "c"], ["a", "b"]),
    );
    getFeedPreview.mockResolvedValue(partialDetail(answer));
    acceptFeedPreview.mockClear();

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(2_500);
    await filling;

    expect(uris(store)).toEqual(["a", "b", "c"]);
    // A limited post the answer lacks keeps its card.
    expect(limited(store)).toEqual([false, !answer.includes("b"), false]);
    expect(acceptFeedPreview).not.toHaveBeenCalled();
  });

  it("never replaces a post that is already full", async () => {
    const { store, getFeedPreview } = await shown(partialDetail(["a", "b"], ["b"]));
    const full = store.displayedItems[0];
    const answer = partialDetail(["a", "b"]);
    answer.items = [{ ...apiItem("a"), content: "changed" }, apiItem("b")];
    getFeedPreview.mockResolvedValue(answer);

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(300);
    await filling;

    expect(store.displayedItems[0]).toEqual(full);
    expect(limited(store)).toEqual([false, false]);
  });

  it("updates the warning count and the cached preview", async () => {
    const { store, getFeedPreview } = await shown(partialDetail(["a", "b"], ["a", "b"]));
    expect(store.warning).toContain("2 ranked posts are shown");
    getFeedPreview.mockResolvedValue(partialDetail(["b", "a"], ["b"]));

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(300);

    expect(store.warning).toContain("1 ranked post is shown");
    expect(store.displayedFilteringCounts.partialItemCount).toBe(1);
    expect(cachedItems(store)?.items.map((item) => item.atUri)).toEqual(["a", "b"]);
    expect(cachedItems(store)?.items.map((item) => item.isPartial)).toEqual([false, true]);
    expect(cachedItems(store)?.filteringCounts.partialItemCount).toBe(1);
    await vi.advanceTimersByTimeAsync(2_200);
    await filling;
  });

  const changes: [string, (store: Store) => Promise<unknown>][] = [
    ["the feed", (store) => store.activateFeed("random")],
    [
      "the account",
      async (store) => {
        store.activateAccount("account-b");
        await store.activateFeed("your-feed");
      },
    ],
    [
      "the displayed list",
      (store) => {
        const current = cachedItems(store);
        if (current) store.acceptPreview(current);
        return Promise.resolve();
      },
    ],
    ["the preview run", (store) => store.preview({ freshness: 3 })],
  ];

  it.each(changes)("stops before the next GET when %s changes", async (_name, change) => {
    const { store, getFeedPreview } = await shown(partialDetail(["a"], ["a"]));

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(100);
    await change(store);
    const calls = getFeedPreview.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2_500);
    await filling;

    expect(getFeedPreview).toHaveBeenCalledTimes(calls);
  });

  it.each(changes)("drops an answer when %s changes during the GET", async (_name, change) => {
    const { store, getFeedPreview } = await shown(partialDetail(["a"], ["a"]));
    const inFlight = deferred<FeedDetailResponse>();
    getFeedPreview.mockReturnValueOnce(inFlight.promise);

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(300);
    await change(store);
    const before = store.displayedItems;
    const calls = getFeedPreview.mock.calls.length;
    inFlight.resolve(partialDetail(["a"]));
    await vi.advanceTimersByTimeAsync(2_500);
    await filling;

    expect(store.displayedItems).toEqual(before);
    expect(getFeedPreview).toHaveBeenCalledTimes(calls);
  });

  it("stops silently after a failed GET", async () => {
    const { store, getFeedPreview } = await shown(partialDetail(["a"], ["a"]));
    getFeedPreview.mockRejectedValueOnce(new Error("offline"));

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(2_500);

    await expect(filling).resolves.toBeUndefined();
    expect(getFeedPreview).toHaveBeenCalledTimes(1);
    expect(store.error).toBeNull();
    expect(limited(store)).toEqual([true]);
  });

  it("reads nothing when no post is limited", async () => {
    const { store, getFeedPreview } = await shown(partialDetail(["a"]));

    await store.fillInDetails();

    expect(getFeedPreview).not.toHaveBeenCalled();
  });

  it("does not accept or read again while the block check is unavailable", async () => {
    const first = partialDetail(["a"], ["a"]);
    first.filteringCounts.blockCheckUnavailableCount = 1;
    const { store, getFeedPreview, acceptFeedPreview } = await shown(first);

    await store.fillInDetails();

    expect(getFeedPreview).not.toHaveBeenCalled();
    expect(acceptFeedPreview).not.toHaveBeenCalled();
  });

  it("applies nothing from an answer whose block check is unavailable", async () => {
    const { store, getFeedPreview } = await shown(partialDetail(["a"], ["a"]));
    const answer = partialDetail(["a"]);
    answer.filteringCounts.blockCheckUnavailableCount = 1;
    getFeedPreview.mockResolvedValue(answer);

    const filling = store.fillInDetails();
    await vi.advanceTimersByTimeAsync(2_500);
    await filling;

    expect(limited(store)).toEqual([true]);
    expect(getFeedPreview).toHaveBeenCalledTimes(1);
  });
});

describe("SettingsPreviewStore displayed generator diagnostics", () => {
  function diagnostic(name: string): GeneratorDiagnostic {
    return {
      name,
      weight: 0.5,
      requestedCount: 10,
      returnedCount: 8,
      contributedCount: 5,
      status: "success",
      reason: null,
      mode: "primary",
    };
  }
  const names = (store: SettingsPreviewStore): string[] =>
    store.displayedGeneratorDiagnostics.map((item) => item.name);

  function listedFeed(requestId: string, generatedAt: string, diagnostics: GeneratorDiagnostic[]) {
    return {
      feeds: [
        {
          requestId,
          generatedAt,
          feedName: "your-feed",
          apiReleaseSha: null,
          generatorDiagnostics: diagnostics,
        },
      ],
    };
  }

  it("belongs to the opening feed: the detail's own, else the feed list entry's", async () => {
    const { root, listFeeds, getFeedDetail } = harness();
    listFeeds.mockResolvedValue(
      listedFeed("baseline-1", new Date().toISOString(), [diagnostic("listed")]),
    );
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    expect(names(store)).toEqual(["listed"]);

    const own = detail("baseline-1", ["a", "b"]);
    own.generatorDiagnostics = [diagnostic("own")];
    getFeedDetail.mockResolvedValue(own);
    await store.activateFeed("random");
    await store.activateFeed("your-feed");
    expect(names(store)).toEqual(["own"]);
  });

  it("follows an accepted preview", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const next = detail("preview-1", ["b", "a", "new"]);
    next.generatorDiagnostics = [diagnostic("preview")];
    getFeedPreview.mockResolvedValue(next);

    const preview = await store.preview({ freshness: 2 });
    if (!preview) throw new Error("Expected a preview");
    store.acceptPreview(preview);

    expect(names(store)).toEqual(["preview"]);
  });

  it("follows a newer feed load", async () => {
    const baselineGeneratedAt = new Date(Date.now() - 60_000).toISOString();
    const newerGeneratedAt = new Date().toISOString();
    const { root, listFeeds, getFeedDetail } = harness(baselineGeneratedAt);
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    listFeeds.mockResolvedValueOnce(
      listedFeed("served-2", newerGeneratedAt, [diagnostic("served-2")]),
    );
    getFeedDetail.mockResolvedValueOnce(detail("served-2", ["x"], newerGeneratedAt));

    await store.refreshBaselineIfNew("your-feed");

    expect(names(store)).toEqual(["served-2"]);
  });

  it("follows a block-check retry", async () => {
    const { root, getFeedPreview } = harness();
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    const patch = { freshness: 2 };
    const partial = detail("preview-1", ["first", "last"]);
    partial.filteringCounts.blockCheckUnavailableCount = 1;
    partial.generatorDiagnostics = [diagnostic("partial")];
    const recovered = detail("preview-1", ["first", "recovered", "last"]);
    recovered.generatorDiagnostics = [diagnostic("recovered")];
    getFeedPreview.mockResolvedValueOnce(partial).mockResolvedValueOnce(recovered);

    const generated = await store.preview(patch);
    if (!generated) throw new Error("Expected a partial preview");
    const displayable = await store.acceptGeneratedPreview(generated, patch);
    if (!displayable) throw new Error("Expected verified cards");
    store.acceptPreview(displayable);
    expect(names(store)).toEqual(["partial"]);

    await store.retryBlockCheck(patch, () => true);

    expect(names(store)).toEqual(["recovered"]);
  });

  it("is left alone by a baseline that does not replace the displayed items", async () => {
    const { root, listFeeds, getFeedPreview } = harness();
    const pendingBaseline = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pendingBaseline.promise);
    const next = detail("preview-1", ["b", "a", "new"]);
    next.generatorDiagnostics = [diagnostic("preview")];
    getFeedPreview.mockResolvedValue(next);
    const store = new SettingsPreviewStore(root);

    const activation = store.activateFeed("your-feed");
    const preview = await store.preview({ freshness: 2 });
    if (preview) store.acceptPreview(preview);
    pendingBaseline.resolve(
      listedFeed("baseline-1", new Date().toISOString(), [diagnostic("late-baseline")]),
    );
    await activation;

    expect(store.displayedItems.map((item) => item.atUri)).toEqual(["b", "a", "new"]);
    expect(names(store)).toEqual(["preview"]);
  });

  it("is cleared when the feed is switched and on reset", async () => {
    const { root, listFeeds } = harness();
    listFeeds.mockResolvedValue(
      listedFeed("baseline-1", new Date().toISOString(), [diagnostic("listed")]),
    );
    const store = new SettingsPreviewStore(root);
    await store.activateFeed("your-feed");
    expect(names(store)).toEqual(["listed"]);

    const pending = deferred<Awaited<ReturnType<typeof listFeeds>>>();
    listFeeds.mockReturnValueOnce(pending.promise);
    const switching = store.activateFeed("random");
    expect(names(store)).toEqual([]);
    pending.resolve(
      listedFeed("baseline-1", new Date().toISOString(), [diagnostic("random-listed")]),
    );
    await switching;

    store.reset();
    expect(names(store)).toEqual([]);
  });
});
