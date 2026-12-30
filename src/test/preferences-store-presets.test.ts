import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";
import { API_PRESET_KEYS, API_PRESETS_RESPONSE } from "./fixtures/feed-presets";
import type { FeedPreferences, PresetKey, SavedFeedPreferences } from "../services/types";
import type { RootStore } from "../stores/root-store";
import { PreferencesStore } from "../stores/preferences-store";
import { loaded, makeStore } from "./preferences-store-fixtures";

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
