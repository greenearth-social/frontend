import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";
import { API_PRESET_KEYS, API_PRESETS_RESPONSE } from "./fixtures/feed-presets";
import type {
  FeedPreferences,
  FeedPreferencesByFeed,
  FeedPresetsByFeed,
  LlmPrompt,
  PresetKey,
  SavedFeedPreferences,
} from "../services/types";
import type { RootStore } from "../stores/root-store";
import { PreferencesStore } from "../stores/preferences-store";
import { FeedApiError } from "../services/types";
import type { AlgorithmId } from "../constants/algorithms";

const loaded: FeedPreferencesByFeed = {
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

const activePrompt = { promptKey: "active", prompt: "saved", createdAt: "2026-10-25T10:00:00Z" };

function makeStore(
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

describe("PreferencesStore.removeLlmPrompt", () => {
  it("waits for pending writes and blocks new Your Feed mutations during removal", async () => {
    let finishSave!: (saved: FeedPreferences) => void;
    const patch = vi.fn().mockReturnValue(
      new Promise<FeedPreferences>((resolve) => {
        finishSave = resolve;
      }),
    );
    const { store } = makeStore(patch);
    await store.load();
    store.llmPrompt = activePrompt;
    const remove = vi.fn().mockResolvedValue(loaded["your-feed"]);
    store.root.services.feedApiService.removeLlmPrompt = remove;
    const save = store.savePatch("your-feed", { freshness: 2 });
    const removal = store.removeLlmPrompt("active");
    expect(store.isRemovingLlmPrompt).toBe(true);
    expect(remove).not.toHaveBeenCalled();
    await expect(store.savePatch("your-feed", { freshness: 4 })).resolves.toBe(false);
    await expect(store.syncSnapshot("your-feed", { freshness: 4 })).resolves.toBe(false);
    await expect(store.restoreDefaults("your-feed")).resolves.toBe(false);
    await expect(store.fitLlmPrompt("replacement")).resolves.toBeNull();
    finishSave({ freshness: 2 });
    await save;
    await expect(removal).resolves.toBe(true);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("active");
    expect(store.llmPrompt).toBeNull();
    expect(store.llmPromptResetFresh).toBe(true);
    expect(store.isRemovingLlmPrompt).toBe(false);
    expect(store.valuesFor("your-feed").sourceWeights.llm).toBe(0);
  });

  it("waits for a standalone queued save before sending removal", async () => {
    let finishSave!: (saved: FeedPreferences) => void;
    const { store } = makeStore(
      vi.fn().mockReturnValue(
        new Promise<FeedPreferences>((resolve) => {
          finishSave = resolve;
        }),
      ),
    );
    await store.load();
    const remove = vi.fn().mockResolvedValue(loaded["your-feed"]);
    store.root.services.feedApiService.removeLlmPrompt = remove;
    const save = store.save("your-feed", "freshness", 2);
    const removal = store.removeLlmPrompt("active");
    await Promise.resolve();
    await Promise.resolve();
    expect(remove).not.toHaveBeenCalled();
    finishSave({ freshness: 2 });
    await save;
    await expect(removal).resolves.toBe(true);
  });

  it("does not send removal after the account changes while it is queued", async () => {
    const { store } = makeStore(vi.fn());
    const remove = vi.fn();
    store.root.services.feedApiService.removeLlmPrompt = remove;
    const removal = store.removeLlmPrompt("active");
    store.reset();
    await expect(removal).resolves.toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "ignores a removal completing for a previous account (success=%s)",
    async (succeed) => {
      const { store } = makeStore(vi.fn());
      await store.load();
      let finish!: (value: FeedPreferences) => void;
      let fail!: (error: Error) => void;
      const remove = vi.fn().mockReturnValue(
        new Promise<FeedPreferences>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
      );
      store.root.services.feedApiService.removeLlmPrompt = remove;
      const removal = store.removeLlmPrompt("active");
      await vi.waitFor(() => {
        expect(remove).toHaveBeenCalled();
      });
      store.reset();
      store.llmPrompt = { ...activePrompt, promptKey: "new-account" };
      if (succeed) finish({ sourceWeights: loaded["your-feed"]?.sourceWeights });
      else fail(new Error("old account failure"));
      await expect(removal).resolves.toBe(false);
      expect(store.llmPrompt.promptKey).toBe("new-account");
      expect(store.llmPromptFailure).toBeNull();
      expect(store.llmPromptResetFresh).toBe(false);
    },
  );

  it("refreshes the active prompt and preferences after a removal conflict", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store } = makeStore(vi.fn());
    await store.load();
    store.llmPrompt = activePrompt;
    const newer = { ...activePrompt, promptKey: "newer", prompt: "other session" };
    store.root.services.feedApiService.getLlmPrompt = vi
      .fn()
      .mockResolvedValue({ enabled: true, prompt: newer });
    store.root.services.feedApiService.removeLlmPrompt = vi.fn().mockRejectedValue(
      new FeedApiError(409, "conflict", {
        detail: { code: "llm_query_vector_prompt_changed" },
      }),
    );
    await expect(store.removeLlmPrompt("active")).resolves.toBe(false);
    expect(store.llmPrompt.promptKey).toBe("newer");
    expect(store.llmPromptResetFresh).toBe(true);
    expect(store.llmPromptFailure?.message).toContain("Settings have been refreshed");
    log.mockRestore();
  });

  it("requests a reload if conflict recovery fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store } = makeStore(vi.fn());
    await store.load();
    store.llmPrompt = activePrompt;
    store.root.services.feedApiService.getLlmPrompt = vi
      .fn()
      .mockRejectedValue(new Error("offline"));
    store.root.services.feedApiService.removeLlmPrompt = vi.fn().mockRejectedValue(
      new FeedApiError(409, "conflict", {
        detail: { code: "llm_query_vector_prompt_changed" },
      }),
    );
    await store.removeLlmPrompt("active");
    expect(store.llmPromptFailure?.message).toContain("Reload Settings");
    expect(store.llmPrompt.promptKey).toBe("active");
    log.mockRestore();
  });

  it("blocks new preference writes while refreshing a fit conflict", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const patch = vi.fn();
    const { store } = makeStore(patch);
    await store.load();
    let finishStatus!: (value: { enabled: true; prompt: LlmPrompt | null }) => void;
    store.root.services.feedApiService.getLlmPrompt = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        finishStatus = resolve;
      }),
    );
    const error = new FeedApiError(409, "conflict", {
      detail: { code: "llm_query_vector_prompt_changed" },
    });
    store.root.services.feedApiService.fitLlmPrompt = vi.fn().mockRejectedValue(error);
    const fit = store.fitLlmPrompt("new query").catch((failure: unknown) => failure);
    await vi.waitFor(() => {
      expect(store.isRefreshingLlmPrompt).toBe(true);
    });
    await expect(store.savePatch("your-feed", { freshness: 2 })).resolves.toBe(false);
    expect(patch).not.toHaveBeenCalled();
    finishStatus({ enabled: true, prompt: null });
    await expect(fit).resolves.toBe(error);
    expect(store.isRefreshingLlmPrompt).toBe(false);
    expect(store.llmPromptFailure?.category).toBe("prompt_changed");
    expect(store.llmPromptResetFresh).toBe(true);
    log.mockRestore();
  });
});

describe("PreferencesStore.load", () => {
  it("loads independent values and API-configured controls for every feed", async () => {
    const { store } = makeStore(vi.fn());

    await store.load();

    expect(store.valuesFor("your-feed")).toMatchObject({
      freshness: 5,
      purpose: 0.5,
      authorPenalty: 0.2,
      topicPenalty: 0.8,
    });
    expect(store.valuesFor("best-of-friends")).toMatchObject({
      freshness: 3,
      purpose: 0.65,
      authorPenalty: 0.9,
      topicPenalty: 0.1,
    });
    expect(store.valuesFor("random").freshness).toBe(1);
    expect(store.controlsByFeed["best-of-friends"]).toEqual([
      "freshness",
      "purpose",
      "politics",
      "author_penalty",
      "topic_penalty",
    ]);
    expect(store.supportsControl("random", "purpose")).toBe(false);
    expect(store.supportsControl("your-feed", "politics")).toBe(true);
    expect(store.supportsControl("best-of-friends", "politics")).toBe(true);
    expect(store.supportsControl("random", "politics")).toBe(false);
  });

  it("keeps the prompt source off when the api says the llm-cg flag is off", async () => {
    const { store } = makeStore(vi.fn());
    store.root.services.feedApiService.getLlmPrompt = vi.fn().mockResolvedValue({ enabled: false });

    await store.load();

    expect(store.llmCgEnabled).toBe(false);
    expect(store.llmPrompt).toBeNull();
  });

  it("still loads preferences when the prompt call fails", async () => {
    const { store } = makeStore(vi.fn());
    store.root.services.feedApiService.getLlmPrompt = vi.fn().mockRejectedValue(new Error("404"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await store.load();

    expect(store.hasLoaded).toBe(true);
    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 5, purpose: 0.5 });
    expect(store.llmCgEnabled).toBe(false);
    warn.mockRestore();
  });

  it("remembers the fitted prompt when the flag is on", async () => {
    const { store } = makeStore(vi.fn());
    const prompt = {
      promptKey: "v1",
      prompt: "hopeful science",
      createdAt: "2026-09-17T10:00:00Z",
    };
    store.root.services.feedApiService.getLlmPrompt = vi
      .fn()
      .mockResolvedValue({ enabled: true, prompt });

    await store.load();

    expect(store.llmCgEnabled).toBe(true);
    expect(store.llmPrompt).toEqual(prompt);
    store.reset();
    expect(store.llmCgEnabled).toBe(false);
  });

  it("finishes loading settings without waiting for the prompt status", async () => {
    const { store } = makeStore(vi.fn());
    let finishStatus: ((value: { enabled: true; prompt: null }) => void) | undefined;
    store.root.services.feedApiService.getLlmPrompt = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        finishStatus = resolve;
      }),
    );

    await store.load();

    expect(store.hasLoaded).toBe(true);
    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 5, purpose: 0.5 });
    expect(store.llmCgEnabled).toBe(false);

    finishStatus?.({ enabled: true, prompt: null });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.llmCgEnabled).toBe(true);
  });

  it("tracks a running fit and flags the new prompt until the page applies it", async () => {
    const { store, capture } = makeStore(vi.fn());
    let finishFit: ((value: LlmPrompt) => void) | undefined;
    store.root.services.feedApiService.fitLlmPrompt = vi.fn().mockReturnValue(
      new Promise<LlmPrompt>((resolve) => {
        finishFit = resolve;
      }),
    );
    const prompt = {
      promptKey: "v1",
      prompt: "hopeful science",
      createdAt: "2026-09-30T10:00:00Z",
    };

    const fit = store.fitLlmPrompt("hopeful science");
    expect(store.isFittingLlmPrompt).toBe(true);
    expect(store.llmPromptFresh).toBe(false);

    finishFit?.(prompt);
    expect(await fit).toEqual(prompt);
    expect(store.isFittingLlmPrompt).toBe(false);
    expect(store.llmPrompt).toEqual(prompt);
    expect(store.llmPromptFitted).toBe(true);
    expect(store.llmPromptFresh).toBe(true);
    expect(capture).toHaveBeenCalledWith(
      "promptFitted",
      expect.objectContaining({ feed_name: "your-feed" }),
    );

    store.markLlmPromptApplied();
    expect(store.llmPromptFresh).toBe(false);
  });

  it("stops showing a fit as running when it fails", async () => {
    const { store } = makeStore(vi.fn());
    store.root.services.feedApiService.fitLlmPrompt = vi.fn().mockRejectedValue(new Error("boom"));

    await expect(store.fitLlmPrompt("anything")).rejects.toThrow("boom");

    expect(store.isFittingLlmPrompt).toBe(false);
    expect(store.llmPromptFresh).toBe(false);
  });

  it("drops a fit that finishes after the account changed", async () => {
    const { store, capture } = makeStore(vi.fn());
    let finishFit: ((value: LlmPrompt) => void) | undefined;
    store.root.services.feedApiService.fitLlmPrompt = vi.fn().mockReturnValue(
      new Promise<LlmPrompt>((resolve) => {
        finishFit = resolve;
      }),
    );
    store.activateAccount("account-a");
    const fit = store.fitLlmPrompt("hopeful science");

    store.activateAccount("account-b");
    finishFit?.({ promptKey: "v1", prompt: "hopeful science", createdAt: "2026-09-29T10:00:00Z" });

    expect(await fit).toBeNull();
    expect(store.llmPrompt).toBeNull();
    expect(store.isFittingLlmPrompt).toBe(false);
    expect(store.llmPromptFresh).toBe(false);
    expect(capture).not.toHaveBeenCalledWith("promptFitted", expect.anything());
  });

  it("retains typed failures, logs safe diagnostics, and clears them on retry and account reset", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store } = makeStore(vi.fn());
    const error = new FeedApiError(422, "sensitive provider details", {
      detail: { code: "llm_query_vector_prompt_not_accepted" },
      requestId: "req-123",
    });
    const serviceFit = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockReturnValueOnce(new Promise(() => {}));
    store.root.services.feedApiService.fitLlmPrompt = serviceFit;
    await expect(store.fitLlmPrompt("private prompt")).rejects.toBe(error);
    expect(store.llmPromptFailure?.category).toBe("prompt_not_accepted");
    expect(log).toHaveBeenCalledWith("Prompt generation failed", {
      category: "prompt_not_accepted",
      errorType: "FeedApiError",
      status: 422,
      requestId: "req-123",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("private prompt");
    expect(JSON.stringify(log.mock.calls)).not.toContain("sensitive provider details");
    void store.fitLlmPrompt("retry");
    expect(store.llmPromptFailure).toBeNull();
    await expect(store.fitLlmPrompt("duplicate")).resolves.toBeNull();
    expect(serviceFit).toHaveBeenCalledTimes(2);
    store.reset();
    expect(store.llmPromptFailure).toBeNull();
    log.mockRestore();
  });

  it("ignores a failed request from a previous account without disturbing its new request", async () => {
    const { store } = makeStore(vi.fn());
    let failOld!: (error: Error) => void;
    const oldRequest = new Promise<LlmPrompt>((_resolve, reject) => {
      failOld = reject;
    });
    const serviceFit = vi
      .fn()
      .mockReturnValueOnce(oldRequest)
      .mockReturnValueOnce(new Promise(() => {}));
    store.root.services.feedApiService.fitLlmPrompt = serviceFit;
    store.activateAccount("account-a");
    const fit = store.fitLlmPrompt("old prompt");
    store.activateAccount("account-b");
    void store.fitLlmPrompt("new account prompt");
    failOld(new Error("old account failure"));
    expect(await fit).toBeNull();
    expect(store.llmPromptFailure).toBeNull();
    expect(store.isFittingLlmPrompt).toBe(true);
  });

  it("keeps a fresh fit when an older prompt status arrives after it", async () => {
    const { store } = makeStore(vi.fn());
    let finishStatus: ((value: { enabled: true; prompt: LlmPrompt }) => void) | undefined;
    store.root.services.feedApiService.getLlmPrompt = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        finishStatus = resolve;
      }),
    );
    const fitted = { promptKey: "v2", prompt: "new", createdAt: "2026-09-30T10:00:00Z" };
    store.root.services.feedApiService.fitLlmPrompt = vi.fn().mockResolvedValue(fitted);
    await store.load();

    await store.fitLlmPrompt("new");
    finishStatus?.({
      enabled: true,
      prompt: { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" },
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(store.llmPrompt).toEqual(fitted);
  });

  it("preserves a zero politics preference and leaves omitted controls unavailable", async () => {
    const { store } = makeStore(vi.fn(), {
      ...loaded,
      "your-feed": { ...loaded["your-feed"], politics: 0 },
      "best-of-friends": { freshness: 3, purpose: 0.65 },
    });

    await store.load();

    expect(store.valuesFor("your-feed").politics).toBe(0);
    expect(store.supportsControl("your-feed", "politics")).toBe(true);
    expect(store.valuesFor("best-of-friends").politics).toBe(0.5);
    expect(store.supportsControl("best-of-friends", "politics")).toBe(false);
  });

  it("shares one in-flight load", async () => {
    let resolveLoad: ((value: FeedPreferencesByFeed) => void) | undefined;
    const getPreferences = vi.fn().mockReturnValue(
      new Promise<FeedPreferencesByFeed>((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const root = {
      services: {
        feedApiService: {
          getPreferences,
          patchPreferences: vi.fn(),
          getLlmPrompt: vi.fn().mockResolvedValue({ enabled: true, prompt: null }),
        },
      },
    } as unknown as RootStore;
    const store = new PreferencesStore(root);

    const first = store.load();
    const second = store.load();
    resolveLoad?.(loaded);
    await Promise.all([first, second]);

    expect(getPreferences).toHaveBeenCalledTimes(1);
    expect(store.hasLoaded).toBe(true);
  });

  it("ignores a load that finishes after the account changes", async () => {
    let resolveFirst: ((value: FeedPreferencesByFeed) => void) | undefined;
    const firstRequest = new Promise<FeedPreferencesByFeed>((resolve) => {
      resolveFirst = resolve;
    });
    const getPreferences = vi
      .fn()
      .mockReturnValueOnce(firstRequest)
      .mockResolvedValueOnce({ ...loaded, random: { freshness: 4 } });
    const root = {
      services: {
        feedApiService: {
          getPreferences,
          patchPreferences: vi.fn(),
          getLlmPrompt: vi.fn().mockResolvedValue({ enabled: true, prompt: null }),
        },
      },
    } as unknown as RootStore;
    const store = new PreferencesStore(root);

    store.activateAccount("account-a");
    store.activateAccount("account-b");
    await store.load();
    resolveFirst?.(loaded);
    await firstRequest;
    await Promise.resolve();

    expect(store.valuesFor("random").freshness).toBe(4);
  });

  it("retries preference loading after a failed request", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const getPreferences = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(loaded);
    const root = {
      services: {
        feedApiService: {
          getPreferences,
          patchPreferences: vi.fn(),
          getLlmPrompt: vi.fn().mockResolvedValue({ enabled: true, prompt: null }),
        },
      },
    } as unknown as RootStore;
    const store = new PreferencesStore(root);

    await store.load();
    expect(store.hasLoaded).toBe(false);
    await store.load();

    expect(getPreferences).toHaveBeenCalledTimes(2);
    expect(store.hasLoaded).toBe(true);
    expect(store.valuesFor("best-of-friends").purpose).toBe(0.65);
    consoleError.mockRestore();
  });
});

describe("PreferencesStore.save", () => {
  it.each([
    { feedName: "your-feed", otherFeed: "best-of-friends", feedLabel: "GreenEarth" },
    { feedName: "best-of-friends", otherFeed: "your-feed", feedLabel: "Best of Friends" },
  ] as const)(
    "saves zero politics only for $feedName and attributes its analytics",
    async ({ feedName, otherFeed, feedLabel }) => {
      const patch = vi.fn().mockResolvedValue({ politics: 0 });
      const { store, capture } = makeStore(patch);
      await store.load();

      const originalPurpose = store.valuesFor(feedName).purpose;
      const save = store.save(feedName, "politics", 0);
      expect(store.valuesFor(feedName).politics).toBe(0);
      await save;

      expect(patch).toHaveBeenCalledWith(feedName, { politics: 0 }, null);
      expect(store.valuesFor(feedName).purpose).toBe(originalPurpose);
      expect(store.valuesFor(otherFeed).politics).toBe(1);
      expect(store.valuesFor("random").politics).toBe(0.5);
      expect(capture).toHaveBeenCalledWith("feedControlChanged", {
        previous_preset: null,
        preset: null,
        control_name: "politics",
        previous_value: 1,
        new_value: 0,
        previous_label: "1.00",
        new_label: "0.00",
        feed_name: feedName,
        feed_label: feedLabel,
      });
    },
  );

  it("rolls back a failed politics edit without reverting another feed", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const patch = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ politics: 0 });
    const { store, capture } = makeStore(patch);
    await store.load();

    await Promise.all([
      store.save("best-of-friends", "politics", 2),
      store.save("your-feed", "politics", 0),
    ]);

    expect(store.valuesFor("best-of-friends").politics).toBe(1);
    expect(store.valuesFor("best-of-friends").freshness).toBe(3);
    expect(store.valuesFor("your-feed").politics).toBe(0);
    expect(capture).toHaveBeenCalledWith(
      "feedControlChangeFailed",
      expect.objectContaining({
        feed_name: "best-of-friends",
        control_name: "politics",
        previous_value: 1,
        new_value: 2,
      }),
    );
    consoleError.mockRestore();
  });

  it("updates only the selected feed", async () => {
    const patch = vi.fn().mockResolvedValue({ freshness: 2 });
    const { store } = makeStore(patch);
    await store.load();

    await store.save("best-of-friends", "freshness", 2);

    expect(patch).toHaveBeenCalledWith("best-of-friends", { freshness: 2 }, null);
    expect(store.valuesFor("best-of-friends").freshness).toBe(2);
    expect(store.valuesFor("your-feed").freshness).toBe(5);
    expect(store.valuesFor("random").freshness).toBe(1);
  });

  it("rolls back only the failed feed and control", async () => {
    const { store, capture } = makeStore(vi.fn().mockRejectedValue(new Error("offline")));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await store.load();

    await store.save("best-of-friends", "purpose", 0.8);

    expect(store.valuesFor("best-of-friends").purpose).toBe(0.65);
    expect(store.valuesFor("best-of-friends").freshness).toBe(3);
    expect(capture).toHaveBeenCalledWith(
      "feedControlChangeFailed",
      expect.objectContaining({ feed_name: "best-of-friends", control_name: "purpose" }),
    );
    consoleError.mockRestore();
  });

  it("does not let an older failed politics request roll back a newer save", async () => {
    let rejectFirst: ((reason: Error) => void) | undefined;
    const firstRequest = new Promise<FeedPreferences>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const patch = vi.fn().mockReturnValueOnce(firstRequest).mockResolvedValueOnce({ politics: 2 });
    const { store } = makeStore(patch);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await store.load();

    const firstSave = store.save("your-feed", "politics", 0);
    const secondSave = store.save("your-feed", "politics", 2);
    await vi.waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });
    rejectFirst?.(new Error("late failure"));
    await Promise.all([firstSave, secondSave]);

    expect(store.valuesFor("your-feed").politics).toBe(2);
    consoleError.mockRestore();
  });

  it("does not roll back a successful sibling control when another save fails", async () => {
    let rejectSourceWeights: ((reason: Error) => void) | undefined;
    const sourceRequest = new Promise<FeedPreferences>((_resolve, reject) => {
      rejectSourceWeights = reject;
    });
    const patch = vi
      .fn()
      .mockReturnValueOnce(sourceRequest)
      .mockResolvedValueOnce({ purpose: 0.8 });
    const { store } = makeStore(patch);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await store.load();
    const requestedWeights = {
      following: 0.5,
      networkLikes: 0.2,
      authorsTopics: 0.15,
      popular: 0.15,
      llm: 0,
    };

    const sourceSave = store.save("your-feed", "source_weights", requestedWeights);
    const purposeSave = store.save("your-feed", "purpose", 0.8);
    await vi.waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });
    rejectSourceWeights?.(new Error("offline"));
    await Promise.all([sourceSave, purposeSave]);

    expect(store.valuesFor("your-feed").sourceWeights).toEqual(loaded["your-feed"]?.sourceWeights);
    expect(store.valuesFor("your-feed").purpose).toBe(0.8);
    consoleError.mockRestore();
  });

  it("does not apply a save response after sign-out", async () => {
    let resolveSave: ((value: FeedPreferences) => void) | undefined;
    const request = new Promise<FeedPreferences>((resolve) => {
      resolveSave = resolve;
    });
    const { store, capture } = makeStore(vi.fn().mockReturnValue(request));
    await store.load();

    const save = store.save("your-feed", "purpose", 0.8);
    store.reset();
    resolveSave?.({ purpose: 0.8 });
    await save;

    expect(store.valuesFor("your-feed").purpose).toBe(0.5);
    expect(capture).not.toHaveBeenCalled();
  });

  it("does not dispatch a queued save after the account changes", async () => {
    let resolveFirst: ((value: FeedPreferences) => void) | undefined;
    const firstRequest = new Promise<FeedPreferences>((resolve) => {
      resolveFirst = resolve;
    });
    const patch = vi.fn().mockReturnValueOnce(firstRequest);
    const { store } = makeStore(patch);
    await store.load();

    const firstSave = store.save("your-feed", "freshness", 2);
    const queuedSave = store.save("your-feed", "freshness", 4);
    await vi.waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });

    store.reset();
    resolveFirst?.({ freshness: 2 });
    await Promise.all([firstSave, queuedSave]);

    expect(patch).toHaveBeenCalledTimes(1);
    expect(store.valuesFor("your-feed").freshness).toBe(5);
  });

  it("captures freshness semantics for the initiating feed", async () => {
    const { store, capture } = makeStore(vi.fn().mockResolvedValue({ freshness: 2 }));
    await store.load();

    await store.save("best-of-friends", "freshness", 2);

    expect(capture).toHaveBeenCalledWith("feedControlChanged", {
      previous_preset: null,
      preset: null,
      control_name: "freshness",
      previous_value: 3,
      new_value: 2,
      previous_label: "48h",
      new_label: "24h",
      previous_hours: 48,
      new_hours: 24,
      feed_name: "best-of-friends",
      feed_label: "Best of Friends",
    });
  });

  it("captures Purpose weights for the selected feed", async () => {
    const { store, capture } = makeStore(vi.fn().mockResolvedValue({ purpose: 0.8 }));
    await store.load();

    await store.save("your-feed", "purpose", 0.8);

    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({
        control_name: "purpose",
        previous_engaging_weight: 0.5,
        new_engaging_weight: 1 - 0.8,
        previous_constructive_weight: 0.5,
        new_constructive_weight: 0.8,
        feed_name: "your-feed",
      }),
    );
  });

  it("persists source weights atomically with their interaction origin", async () => {
    const next = {
      following: 0.5,
      networkLikes: 0.2,
      authorsTopics: 0.15,
      popular: 0.15,
      llm: 0,
    };
    const { store, capture } = makeStore(vi.fn().mockResolvedValue({ sourceWeights: next }));
    await store.load();

    await store.save("your-feed", "source_weights", next, "source_mix_master");

    expect(store.root.services.feedApiService.patchPreferences).toHaveBeenCalledWith(
      "your-feed",
      { sourceWeights: next },
      null,
    );
    expect(store.valuesFor("your-feed").sourceWeights).toEqual(next);
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({
        control_name: "source_weights",
        previous_following_weight: 0.3,
        new_following_weight: 0.5,
        previous_network_likes_weight: 0.2,
        new_network_likes_weight: 0.2,
        previous_authors_topics_weight: 0.25,
        new_authors_topics_weight: 0.15,
        previous_popular_weight: 0.25,
        new_popular_weight: 0.15,
        change_origin: "source_mix_master",
        feed_name: "your-feed",
      }),
    );
  });
});

describe("PreferencesStore.savePatch", () => {
  it("saves every dirty control through one request and emits analytics after success", async () => {
    const next = { freshness: 2, purpose: 0.8, politics: 0 };
    const patch = vi.fn().mockResolvedValue(next);
    const { store, capture } = makeStore(patch);
    await store.load();

    await expect(store.savePatch("your-feed", next)).resolves.toBe(true);

    expect(patch).toHaveBeenCalledOnce();
    expect(patch).toHaveBeenCalledWith("your-feed", next, null);
    expect(store.valuesFor("your-feed")).toMatchObject(next);
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({ control_name: "freshness", feed_name: "your-feed" }),
    );
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({ control_name: "purpose", feed_name: "your-feed" }),
    );
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({ control_name: "politics", new_value: 0, feed_name: "your-feed" }),
    );
  });

  it("applies an already-accepted patch and emits analytics without another request", async () => {
    const patch = vi.fn();
    const { store, capture } = makeStore(patch);
    await store.load();

    store.applyAcceptedPatch(
      "your-feed",
      { freshness: 2, purpose: 0.8, politics: 0 },
      { freshness: 2, purpose: 0.8, politics: 0 },
    );

    expect(patch).not.toHaveBeenCalled();
    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 2, purpose: 0.8, politics: 0 });
    expect(capture).toHaveBeenCalledTimes(3);
  });

  it("rolls the whole optimistic patch back while leaving the caller's draft intact", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store, capture } = makeStore(vi.fn().mockRejectedValue(new Error("offline")));
    await store.load();

    await expect(
      store.savePatch("your-feed", { freshness: 2, purpose: 0.8, politics: 2 }),
    ).resolves.toBe(false);

    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 5, purpose: 0.5, politics: 1 });
    expect(capture).not.toHaveBeenCalledWith("feedControlChanged", expect.anything());
    consoleError.mockRestore();
  });

  it("lets Preview wait for the active feed's in-flight persistence", async () => {
    let resolvePatch: ((value: FeedPreferences) => void) | undefined;
    const patch = vi.fn().mockReturnValue(
      new Promise<FeedPreferences>((resolve) => {
        resolvePatch = resolve;
      }),
    );
    const { store } = makeStore(patch);
    await store.load();

    const saving = store.savePatch("your-feed", { freshness: 2 });
    const waiting = store.waitForPendingSaves("your-feed");
    let settled = false;
    void waiting.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    resolvePatch?.({ freshness: 2 });
    await expect(saving).resolves.toBe(true);
    await expect(waiting).resolves.toBe(true);
  });

  it("serializes overlapping saves per feed and persists the newest value last", async () => {
    let resolveFirst: ((value: FeedPreferences) => void) | undefined;
    const firstRequest = new Promise<FeedPreferences>((resolve) => {
      resolveFirst = resolve;
    });
    const patch = vi.fn().mockReturnValueOnce(firstRequest).mockResolvedValueOnce({ freshness: 4 });
    const { store } = makeStore(patch);
    await store.load();

    const first = store.savePatch("your-feed", { freshness: 2 });
    const second = store.savePatch("your-feed", { freshness: 4 });
    expect(store.valuesFor("your-feed").freshness).toBe(4);
    await vi.waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });

    resolveFirst?.({ freshness: 2 });
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);

    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch).toHaveBeenNthCalledWith(1, "your-feed", { freshness: 2 }, null);
    expect(patch).toHaveBeenNthCalledWith(2, "your-feed", { freshness: 4 }, null);
    expect(store.valuesFor("your-feed").freshness).toBe(4);
  });

  it("re-persists an unchanged snapshot without emitting duplicate analytics", async () => {
    const patch = vi.fn().mockResolvedValue({ freshness: 5 });
    const { store, capture } = makeStore(patch);
    await store.load();

    await expect(store.syncSnapshot("your-feed", { freshness: 5 })).resolves.toBe(true);

    expect(patch).toHaveBeenCalledWith("your-feed", { freshness: 5 }, null);
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("PreferencesStore.restoreDefaults", () => {
  it("persists all changed GreenEarth controls in one atomic patch", async () => {
    const defaults = {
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
    };
    const patch = vi.fn().mockResolvedValue(defaults);
    const { store, capture } = makeStore(patch);
    await store.load();
    store.valuesByFeed["your-feed"] = {
      ...store.valuesFor("your-feed"),
      sourceWeights: {
        following: 0.6,
        networkLikes: 0.1,
        authorsTopics: 0.2,
        popular: 0.1,
        llm: 0,
      },
      freshness: 2,
      purpose: 0.65,
      politics: 0,
    };

    await expect(store.restoreDefaults("your-feed")).resolves.toBe(true);

    expect(patch).toHaveBeenCalledOnce();
    expect(patch).toHaveBeenCalledWith("your-feed", defaults, "balanced");
    expect(store.valuesFor("your-feed")).toMatchObject(defaults);
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({ feed_name: "your-feed", control_name: "politics", new_value: 0.5 }),
    );
    expect(capture).toHaveBeenCalledWith(
      "feedControlChanged",
      expect.objectContaining({
        feed_name: "your-feed",
        control_name: "source_weights",
        change_origin: "reset_defaults",
      }),
    );
  });

  it("includes Sources when loaded control metadata is incomplete", async () => {
    const patch = vi.fn().mockResolvedValue({
      sourceWeights: {
        following: 0.3,
        networkLikes: 0.2,
        authorsTopics: 0.25,
        popular: 0.25,
        llm: 0,
      },
    });
    const { store } = makeStore(patch);
    await store.load();
    store.controlsByFeed["your-feed"] = ["freshness", "purpose"];
    store.valuesByFeed["your-feed"] = {
      ...store.valuesFor("your-feed"),
      sourceWeights: {
        following: 0.6,
        networkLikes: 0.1,
        authorsTopics: 0.2,
        popular: 0.1,
        llm: 0,
      },
    };

    await store.restoreDefaults("your-feed");

    expect(patch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: {
          following: 0.3,
          networkLikes: 0.2,
          authorsTopics: 0.25,
          popular: 0.25,
          llm: 0,
        },
      },
      "balanced",
    );
  });

  it("omits politics from resets when the API has not enabled it", async () => {
    const patch = vi.fn().mockResolvedValue({ freshness: 5 });
    const { store } = makeStore(patch, {
      ...loaded,
      "your-feed": { freshness: 2, purpose: 0.5 },
    });
    await store.load();
    store.valuesByFeed["your-feed"].politics = 0;

    await expect(store.restoreDefaults("your-feed")).resolves.toBe(true);

    expect(patch).toHaveBeenCalledWith("your-feed", { freshness: 5 }, "balanced");
    expect(store.valuesFor("your-feed").politics).toBe(0);
  });

  it("does not rebound to stale response values after a successful reset", async () => {
    const staleResponse = {
      sourceWeights: {
        following: 0.6,
        networkLikes: 0.1,
        authorsTopics: 0.2,
        popular: 0.1,
        llm: 0,
      },
      freshness: 2,
      purpose: 0.65,
    };
    const { store } = makeStore(vi.fn().mockResolvedValue(staleResponse));
    await store.load();
    store.valuesByFeed["your-feed"] = {
      ...store.valuesFor("your-feed"),
      ...staleResponse,
    };

    await expect(store.restoreDefaults("your-feed")).resolves.toBe(true);

    expect(store.valuesFor("your-feed")).toMatchObject({
      sourceWeights: {
        following: 0.3,
        networkLikes: 0.2,
        authorsTopics: 0.25,
        popular: 0.25,
        llm: 0,
      },
      freshness: 5,
      purpose: 0.5,
    });
  });

  it("resets only controls supported by the selected feed", async () => {
    const patch = vi.fn().mockResolvedValue({ freshness: 5, purpose: 0.5, politics: 0.5 });
    const { store } = makeStore(patch);
    await store.load();
    store.valuesByFeed["best-of-friends"].politics = 0;
    store.valuesByFeed["your-feed"].politics = 2;

    await store.restoreDefaults("best-of-friends");

    expect(patch).toHaveBeenCalledWith(
      "best-of-friends",
      {
        freshness: 5,
        purpose: 0.5,
        politics: 0.5,
        authorPenalty: 0.7,
        topicPenalty: 0.7,
      },
      null,
    );
    expect(store.valuesFor("best-of-friends")).toMatchObject({
      freshness: 5,
      purpose: 0.5,
      politics: 0.5,
      authorPenalty: 0.7,
      topicPenalty: 0.7,
    });
    expect(store.valuesFor("your-feed").politics).toBe(2);
    expect(store.valuesFor("random").freshness).toBe(1);
  });

  it("rolls back reset controls without overwriting a newer edit", async () => {
    let rejectReset: ((reason: Error) => void) | undefined;
    const resetRequest = new Promise<FeedPreferences>((_resolve, reject) => {
      rejectReset = reject;
    });
    const patch = vi.fn().mockReturnValueOnce(resetRequest).mockResolvedValueOnce({ freshness: 2 });
    const { store } = makeStore(patch);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await store.load();
    store.valuesByFeed["your-feed"] = {
      ...store.valuesFor("your-feed"),
      sourceWeights: {
        following: 0.6,
        networkLikes: 0.1,
        authorsTopics: 0.2,
        popular: 0.1,
        llm: 0,
      },
      freshness: 3,
      purpose: 0.65,
    };

    const reset = store.restoreDefaults("your-feed");
    const save = store.save("your-feed", "freshness", 2);
    await vi.waitFor(() => {
      expect(patch).toHaveBeenCalledTimes(1);
    });
    rejectReset?.(new Error("offline"));
    await expect(Promise.all([reset, save])).resolves.toEqual([false, undefined]);

    expect(store.valuesFor("your-feed")).toMatchObject({
      sourceWeights: {
        following: 0.6,
        networkLikes: 0.1,
        authorsTopics: 0.2,
        popular: 0.1,
        llm: 0,
      },
      freshness: 2,
      purpose: 0.65,
    });
    consoleError.mockRestore();
  });
});

describe("PreferencesStore rollback to confirmed values", () => {
  // A patch mock whose requests are answered or failed by hand, in send order.
  function heldPatch() {
    const requests: Array<{
      answer: (saved: SavedFeedPreferences) => void;
      fail: () => void;
    }> = [];
    const patch = vi.fn().mockImplementation(
      () =>
        new Promise<SavedFeedPreferences>((resolve, reject) => {
          requests.push({
            answer: resolve,
            fail: () => {
              reject(new Error("offline"));
            },
          });
        }),
    );
    const request = async (index: number) => {
      await vi.waitFor(() => {
        expect(requests.length).toBeGreaterThan(index);
      });
      const held = requests[index];
      if (!held) throw new Error(`no request ${String(index)}`);
      return held;
    };
    return { patch, request };
  }

  const withPreset: FeedPreferencesByFeed = {
    ...loaded,
    "your-feed": { ...loaded["your-feed"], preset: "ideas" },
  };

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["savePatch", "save"] as const)(
    "rolls two failed saves of one control back to the loaded value (%s)",
    async (method) => {
      const { patch, request } = heldPatch();
      const { store } = makeStore(patch);
      await store.load();
      const change = (value: number): Promise<unknown> =>
        method === "save"
          ? store.save("your-feed", "freshness", value)
          : store.savePatch("your-feed", { freshness: value });

      const first = change(2);
      const second = change(4);
      (await request(0)).fail();
      (await request(1)).fail();
      await Promise.all([first, second]);

      expect(store.valuesFor("your-feed").freshness).toBe(5);
    },
  );

  it("rolls a failure after a success back to the successful save", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch);
    await store.load();

    const first = store.savePatch("your-feed", { freshness: 2 });
    const second = store.savePatch("your-feed", { freshness: 4 });
    (await request(0)).answer({ freshness: 2 });
    (await request(1)).fail();
    await Promise.all([first, second]);

    expect(store.valuesFor("your-feed").freshness).toBe(2);
  });

  it("rolls a failed reset after a failed save back to the loaded value", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch);
    await store.load();

    const save = store.savePatch("your-feed", { freshness: 2 });
    const reset = store.restoreDefaults("your-feed");
    (await request(0)).fail();
    (await request(1)).fail();
    await Promise.all([save, reset]);

    expect(store.valuesFor("your-feed").freshness).toBe(5);
    expect(store.valuesFor("your-feed").politics).toBe(1);
  });

  it("rolls two failed preset picks back to the loaded preset", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch, withPreset);
    await store.load();

    const first = store.savePatch("your-feed", { freshness: 2 }, {}, "calmer");
    const second = store.savePatch("your-feed", { freshness: 4 }, {}, "people");
    (await request(0)).fail();
    (await request(1)).fail();
    await Promise.all([first, second]);

    expect(store.presetFor("your-feed")).toBe("ideas");
    expect(store.valuesFor("your-feed").freshness).toBe(5);
  });

  it("rolls a failed pick after a successful one back to the successful preset", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch, withPreset);
    await store.load();

    const first = store.savePatch("your-feed", { freshness: 2 }, {}, "calmer");
    const second = store.savePatch("your-feed", { freshness: 4 }, {}, "people");
    (await request(0)).answer({ freshness: 2, preset: "calmer" });
    (await request(1)).fail();
    await Promise.all([first, second]);

    expect(store.presetFor("your-feed")).toBe("calmer");
    expect(store.valuesFor("your-feed").freshness).toBe(2);
  });

  it("rolls back to a snapshot sync's answer and changes nothing on screen before that", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch, withPreset);
    await store.load();

    const sync = store.syncSnapshot("your-feed", { freshness: 2 });
    (await request(0)).answer({ freshness: 2, purpose: 0.8, preset: "calmer" });
    await sync;
    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 5, purpose: 0.5 });
    expect(store.presetFor("your-feed")).toBe("ideas");

    const save = store.savePatch("your-feed", { freshness: 4, purpose: 0.6 }, {}, "people");
    (await request(1)).fail();
    await save;

    expect(store.valuesFor("your-feed")).toMatchObject({ freshness: 2, purpose: 0.8 });
    expect(store.presetFor("your-feed")).toBe("calmer");
  });

  it("ignores a late answer after an account reset", async () => {
    const { patch, request } = heldPatch();
    const { store } = makeStore(patch, withPreset);
    await store.load();
    const old = store.savePatch("your-feed", { freshness: 1 });
    const oldRequest = await request(0);

    store.reset();
    await store.load();
    const first = store.savePatch("your-feed", { freshness: 4 });
    const firstRequest = await request(1);
    oldRequest.answer({ freshness: 1, preset: "calmer" });
    await old;
    // Still in flight for the new account, so this records nothing new.
    const second = store.savePatch("your-feed", { freshness: 3 });
    firstRequest.fail();
    (await request(2)).fail();
    await Promise.all([first, second]);

    expect(store.valuesFor("your-feed").freshness).toBe(5);
    expect(store.presetFor("your-feed")).toBe("ideas");
  });
});

// The api's saved Your Feed values before any pick: none of the presets.
const API_SAVED_YOUR_FEED = {
  source_weights: { following: 0.6, network_likes: 0.1, authors_topics: 0.2, popular: 0.1, llm: 0 },
  freshness: 3,
  purpose: 0.6,
  politics: 1,
  author_penalty: 0.2,
  topic_penalty: 0.8,
};

// A store on the real FeedApiService with a stubbed fetch, so tests see the
// exact PATCH bodies. PATCH answers with the body it got: the reported preset
// is the one sent, as when the values match.
function makeApiStore(savedYourFeed: Record<string, unknown> = API_SAVED_YOUR_FEED) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const body = (value: unknown): Promise<Response> =>
      Promise.resolve(
        new Response(JSON.stringify(value), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    if (url === "/api/feeds/presets") return body(API_PRESETS_RESPONSE);
    if (url === "/api/feeds/preferences") return body({ feeds: { "your-feed": savedYourFeed } });
    if (init?.method === "PATCH") return body(JSON.parse(init.body as string));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  vi.stubGlobal("fetch", fetchMock);
  const capture = vi.fn();
  const root = {
    services: {
      feedApiService: new FeedApiService("", () => Promise.resolve("token")),
      analyticsService: { capture },
    },
  } as unknown as RootStore;
  root.services.feedApiService.getLlmPrompt = vi
    .fn()
    .mockResolvedValue({ enabled: true, prompt: null });
  const patchBodies = (): unknown[] =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === "PATCH")
      .map(([, init]) => JSON.parse(init?.body as string) as unknown);
  return { store: new PreferencesStore(root), capture, patchBodies };
}

async function loadWithPresets(store: PreferencesStore): Promise<void> {
  await store.load();
  await vi.waitFor(() => {
    expect(store.presetsLoaded).toBe(true);
  });
}

function definitionOf(store: PreferencesStore, key: PresetKey): FeedPreferences {
  const definition = store.presetDefinition("your-feed", key);
  if (!definition) throw new Error(`no ${key} definition`);
  return definition.preferences;
}

describe("PreferencesStore presets", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(API_PRESET_KEYS)(
    "sends the %s definition exactly as the api serves it, with its key",
    async (key) => {
      const { store, patchBodies } = makeApiStore();
      await loadWithPresets(store);

      await expect(
        store.savePatch("your-feed", definitionOf(store, key), {}, key),
      ).resolves.toBe(true);

      const apiDefinition = API_PRESETS_RESPONSE.feeds["your-feed"].find(
        (preset) => preset.key === key,
      );
      expect(patchBodies()).toEqual([{ ...apiDefinition?.preferences, preset: key }]);
      expect(store.presetFor("your-feed")).toBe(key);
      expect(store.valuesFor("your-feed")).toEqual(definitionOf(store, key));
    },
  );

  it("still saves the full definition when the values already match it", async () => {
    const balanced = API_PRESETS_RESPONSE.feeds["your-feed"][3].preferences;
    const { store, patchBodies } = makeApiStore({ ...balanced });
    await loadWithPresets(store);
    expect(store.presetFor("your-feed")).toBeNull();

    await store.savePatch("your-feed", definitionOf(store, "balanced"), {}, "balanced");

    expect(patchBodies()).toEqual([{ ...balanced, preset: "balanced" }]);
    expect(store.presetFor("your-feed")).toBe("balanced");
  });

  it("does nothing when the values and the preset are both unchanged", async () => {
    const calmer = API_PRESETS_RESPONSE.feeds["your-feed"][0].preferences;
    const { store, patchBodies } = makeApiStore({ ...calmer, preset: "calmer" });
    await loadWithPresets(store);

    await store.savePatch("your-feed", definitionOf(store, "calmer"), {}, "calmer");

    expect(patchBodies()).toEqual([]);
  });

  it("never sends a body with only the preset", async () => {
    const { store, patchBodies } = makeApiStore();
    await loadWithPresets(store);

    await expect(store.savePatch("your-feed", {}, {}, "calmer")).resolves.toBe(true);

    expect(patchBodies()).toEqual([]);
    expect(store.presetFor("your-feed")).toBeNull();
  });

  it("reads the reported preset and the definitions on load", async () => {
    const calmer = API_PRESETS_RESPONSE.feeds["your-feed"][0].preferences;
    const { store } = makeApiStore({ ...calmer, preset: "calmer" });
    await loadWithPresets(store);

    expect(store.presetFor("your-feed")).toBe("calmer");
    expect(store.presetFor("best-of-friends")).toBeNull();
    expect(store.presetsFor("your-feed").map((preset) => preset.key)).toEqual(API_PRESET_KEYS);
    expect(store.presetsFor("random")).toEqual([]);
    expect(store.valuesFor("your-feed")).not.toHaveProperty("preset");
  });

  it("sends null after a manual change and clears the selected preset", async () => {
    const calmer = API_PRESETS_RESPONSE.feeds["your-feed"][0].preferences;
    const { store, patchBodies } = makeApiStore({ ...calmer, preset: "calmer" });
    await loadWithPresets(store);

    const saving = store.savePatch("your-feed", { freshness: 4 });
    expect(store.presetFor("your-feed")).toBeNull();
    await saving;

    expect(patchBodies()).toEqual([{ freshness: 4, preset: null }]);
    expect(store.presetFor("your-feed")).toBeNull();
  });

  it("keeps the current preset when re-sending a snapshot after a preview conflict", async () => {
    const calmer = API_PRESETS_RESPONSE.feeds["your-feed"][0].preferences;
    const { store, patchBodies } = makeApiStore({ ...calmer, preset: "calmer" });
    await loadWithPresets(store);

    await store.syncSnapshot("your-feed", { freshness: 2 });

    expect(patchBodies()).toEqual([{ freshness: 2, preset: "calmer" }]);
    expect(store.presetFor("your-feed")).toBe("calmer");
  });

  it("lets the api's answer win when it reports no preset", async () => {
    const patch = vi.fn().mockResolvedValue({ freshness: 2 });
    const { store } = makeStore(patch);
    await store.load();

    await store.savePatch("your-feed", { freshness: 2 }, {}, "calmer");

    expect(patch).toHaveBeenCalledWith("your-feed", { freshness: 2 }, "calmer");
    expect(store.presetFor("your-feed")).toBeNull();
  });

  it("does not let an older save's answer overwrite a newer pick", async () => {
    let finishFirst!: (saved: SavedFeedPreferences) => void;
    const patch = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<SavedFeedPreferences>((resolve) => {
          finishFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ freshness: 4, preset: "people" });
    const { store } = makeStore(patch);
    await store.load();

    const first = store.savePatch("your-feed", { freshness: 2 }, {}, "calmer");
    const second = store.savePatch("your-feed", { freshness: 4 }, {}, "people");
    expect(store.presetFor("your-feed")).toBe("people");
    finishFirst({ freshness: 2, preset: "calmer" });
    await first;
    expect(store.presetFor("your-feed")).toBe("people");
    await second;
    expect(store.presetFor("your-feed")).toBe("people");
  });

  it("rolls the preset back when the save fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store } = makeStore(vi.fn().mockRejectedValue(new Error("offline")), {
      ...loaded,
      "your-feed": { ...loaded["your-feed"], preset: "ideas" },
    });
    await store.load();

    await expect(store.savePatch("your-feed", { freshness: 2 }, {}, "calmer")).resolves.toBe(
      false,
    );

    expect(store.presetFor("your-feed")).toBe("ideas");
    consoleError.mockRestore();
  });

  it("loads settings without tiles when the presets request fails", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { store } = makeStore(vi.fn());
    store.root.services.feedApiService.getPresets = vi.fn().mockRejectedValue(new Error("500"));

    await store.load();
    await vi.waitFor(() => {
      expect(consoleWarn).toHaveBeenCalled();
    });

    expect(store.hasLoaded).toBe(true);
    expect(store.presetsLoaded).toBe(false);
    expect(store.presetsFor("your-feed")).toEqual([]);
    consoleWarn.mockRestore();
  });

  it.each([
    ["the key it reports", { preset: "balanced" as const }, "balanced"],
    ["no preset", {}, null],
  ])("applies %s after the prompt is removed", async (_label, extra, expected) => {
    const { store } = makeStore(vi.fn(), {
      ...loaded,
      "your-feed": { ...loaded["your-feed"], preset: "calmer" },
    });
    await store.load();
    store.root.services.feedApiService.removeLlmPrompt = vi
      .fn()
      .mockResolvedValue({ ...loaded["your-feed"], ...extra });

    await expect(store.removeLlmPrompt("active")).resolves.toBe(true);

    expect(store.presetFor("your-feed")).toBe(expected);
    expect(store.valuesFor("your-feed")).not.toHaveProperty("preset");
  });

  it("tags every control event of a tile save with its origin and presets", async () => {
    const { store, capture } = makeApiStore();
    await loadWithPresets(store);
    const definition = definitionOf(store, "calmer");
    const origins = {
      source_weights: "preset",
      freshness: "preset",
      purpose: "preset",
      politics: "preset",
      author_penalty: "preset",
      topic_penalty: "preset",
    } as const;

    await store.savePatch("your-feed", definition, origins, "calmer");

    const events = capture.mock.calls.filter(([name]) => name === "feedControlChanged");
    const controls = events.map(
      ([, properties]) => (properties as { control_name: string }).control_name,
    );
    expect(controls.sort()).toEqual(Object.keys(origins).sort());
    for (const [, properties] of events) {
      expect(properties).toMatchObject({
        change_origin: "preset",
        previous_preset: null,
        preset: "calmer",
      });
    }
  });
});

describe("PreferencesStore presetPicked", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const tagged = (origin: "preset" | "preset_link") =>
    ({
      source_weights: origin,
      freshness: origin,
      purpose: origin,
      politics: origin,
      author_penalty: origin,
      topic_penalty: origin,
    }) as const;
  const picks = (capture: ReturnType<typeof vi.fn>): unknown[][] =>
    capture.mock.calls.filter(([name]) => String(name).startsWith("presetPick"));
  const balanced = API_PRESETS_RESPONSE.feeds["your-feed"][3].preferences;

  it("reports a tap that changes values", async () => {
    const { store, capture } = makeApiStore();
    await loadWithPresets(store);

    await store.savePatch("your-feed", definitionOf(store, "calmer"), tagged("preset"), "calmer");

    expect(picks(capture)).toEqual([
      [
        "presetPicked",
        expect.objectContaining({
          preset: "calmer",
          previous_preset: null,
          change_origin: "preset",
          already_matching: false,
        }),
      ],
    ]);
  });

  it("reports a tap on values that already match", async () => {
    const { store, capture } = makeApiStore({ ...balanced });
    await loadWithPresets(store);

    await store.savePatch(
      "your-feed",
      definitionOf(store, "balanced"),
      tagged("preset"),
      "balanced",
    );

    expect(picks(capture)).toEqual([
      ["presetPicked", expect.objectContaining({ already_matching: true })],
    ]);
  });

  it("reports nothing for a re-tap of the selected tile", async () => {
    const { store, capture } = makeApiStore({ ...balanced, preset: "balanced" });
    await loadWithPresets(store);

    await store.savePatch(
      "your-feed",
      definitionOf(store, "balanced"),
      tagged("preset"),
      "balanced",
    );

    expect(picks(capture)).toEqual([]);
  });

  it("counts a link to the current preset", async () => {
    const { store, capture, patchBodies } = makeApiStore({ ...balanced, preset: "balanced" });
    await loadWithPresets(store);

    await store.savePatch(
      "your-feed",
      definitionOf(store, "balanced"),
      tagged("preset_link"),
      "balanced",
    );

    expect(patchBodies()).toEqual([]);
    expect(picks(capture)).toEqual([
      [
        "presetPicked",
        expect.objectContaining({
          change_origin: "preset_link",
          previous_preset: "balanced",
          already_matching: true,
        }),
      ],
    ]);
  });

  it("reports a failed pick as presetPickFailed", async () => {
    const { store, capture } = makeApiStore();
    await loadWithPresets(store);
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}", { status: 500 })));

    await expect(
      store.savePatch("your-feed", definitionOf(store, "calmer"), tagged("preset"), "calmer"),
    ).resolves.toBe(false);

    expect(picks(capture)).toEqual([
      [
        "presetPickFailed",
        expect.objectContaining({
          preset: "calmer",
          error_category: "preferences_request_failed",
        }),
      ],
    ]);
  });
});

describe("PreferencesStore.restoreDefaults presets", () => {
  it("re-selects Balanced on Your Feed and tags every event with reset_defaults", async () => {
    const patch = vi.fn().mockResolvedValue({ preset: "balanced" });
    const { store, capture } = makeStore(patch, {
      ...loaded,
      "your-feed": { ...loaded["your-feed"], preset: "calmer" },
    });
    await store.load();

    await expect(store.restoreDefaults("your-feed")).resolves.toBe(true);

    expect(patch.mock.calls[0]?.[2]).toBe("balanced");
    expect(store.presetFor("your-feed")).toBe("balanced");
    const events = capture.mock.calls.filter(([name]) => name === "feedControlChanged");
    expect(events.length).toBeGreaterThan(1);
    for (const [, properties] of events) {
      expect(properties).toMatchObject({
        change_origin: "reset_defaults",
        previous_preset: "calmer",
        preset: "balanced",
      });
    }
  });

  it("sends null on another feed", async () => {
    const patch = vi.fn().mockResolvedValue({});
    const { store } = makeStore(patch);
    await store.load();

    await store.restoreDefaults("best-of-friends");

    expect(patch.mock.calls[0]?.[2]).toBeNull();
    expect(store.presetFor("best-of-friends")).toBeNull();
  });

  it("saves every control when only the preset differs from the defaults", async () => {
    const patch = vi.fn().mockResolvedValue({ preset: "balanced" });
    const { store, capture } = makeStore(patch, {
      ...loaded,
      "your-feed": {
        sourceWeights: { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
        freshness: 5,
        purpose: 0.5,
        politics: 0.5,
        authorPenalty: 0.7,
        topicPenalty: 0.7,
      },
    });
    await store.load();

    await expect(store.restoreDefaults("your-feed")).resolves.toBe(true);

    expect(patch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
        freshness: 5,
        purpose: 0.5,
        politics: 0.5,
        authorPenalty: 0.7,
        topicPenalty: 0.7,
      },
      "balanced",
    );
    expect(store.presetFor("your-feed")).toBe("balanced");
    expect(capture).not.toHaveBeenCalled();
  });
});
