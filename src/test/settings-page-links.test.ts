import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";
import type { FeedPreferences, FeedPreset, PresetKey } from "../services/types";
import { API_PRESETS_RESPONSE } from "./fixtures/feed-presets";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  mix,
  mountSettings,
  openVarietyView,
  resetLink,
  type SettingsElement,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

  describe("arriving from a Your setting link (?tune=)", () => {
    type TuneControl = NonNullable<SettingsElement["tuneControl"]>;

    async function settle(element: SettingsElement): Promise<void> {
      await element.updateComplete;
      await Promise.resolve();
      await element.updateComplete;
    }

    // Which sliders got focus, in order, by their accessible names.
    function watchFocus(): () => (string | null)[] {
      const proto = (customElements.get("icon-range-slider") as typeof IconRangeSlider).prototype;
      const spy = vi.spyOn(proto, "focus").mockImplementation(() => undefined);
      return () => spy.mock.contexts.map((context) => (context as IconRangeSlider).ariaLabel);
    }

    async function mountAt(
      control: TuneControl | null,
      feedName: SettingsElement["selectedAlgorithm"] = "your-feed",
    ): Promise<SettingsElement> {
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      element.tuneControl = control;
      document.body.appendChild(element);
      await settle(element);
      await settle(element);
      return element;
    }

    afterEach(() => {
      vi.restoreAllMocks();
      window.location.hash = "";
    });

    it.each([
      ["source", "Source"],
      ["tone", "Tone"],
      ["politics", "Politics multiplier"],
    ] as const)("focuses the %s slider and scrolls it into view", async (control, name) => {
      const focused = watchFocus();
      const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);

      const element = await mountAt(control);

      expect(focused()).toEqual([name]);
      expect(scroll).toHaveBeenCalled();
      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
    });

    it.each([
      ["author", "Same person again"],
      ["topic", "Same topic again"],
    ] as const)("opens Variety and focuses the %s slider", async (control, name) => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);

      const element = await mountAt(control);

      expect(element.shadowRoot?.querySelector(".variety-view")).not.toBeNull();
      expect(focused()).toEqual([name]);
    });

    it("does nothing without a control", async () => {
      const focused = watchFocus();
      const element = await mountAt(null);
      expect(focused()).toEqual([]);
      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
    });

    it("ignores a control the feed doesn't have", async () => {
      const focused = watchFocus();
      testState.rootStore.preferencesStore.supportsControl.mockImplementation(
        (_feed: string, control: string) => control === "freshness",
      );
      await mountAt("politics");
      expect(focused()).toEqual([]);
    });

    it("ignores Variety controls on Random, which has none", async () => {
      const focused = watchFocus();
      const element = await mountAt("author", "random");
      expect(focused()).toEqual([]);
      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
    });

    it("waits for the saved settings to load", async () => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      let finish: () => void = () => undefined;
      testState.rootStore.preferencesStore.hasLoaded = false;
      testState.rootStore.preferencesStore.load.mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );

      const element = await mountAt("tone");
      expect(focused()).toEqual([]);

      finish();
      await settle(element);
      await settle(element);
      expect(focused()).toEqual(["Tone"]);
    });

    it("moves focus once, however often the page renders again", async () => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      const element = await mountAt("tone");

      element.requestUpdate();
      await settle(element);
      element.tuneControl = "tone";
      await settle(element);

      expect(focused()).toEqual(["Tone"]);
    });

    it("removes only ?tune= from the address, so a reload doesn't repeat it", async () => {
      watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      window.location.hash = "/settings/your-feed?tune=tone";
      await mountAt("tone");
      expect(window.location.hash).toBe("#/settings/your-feed");

      document.body.replaceChildren();
      window.location.hash = "/settings/your-feed?tune=tone&other=1";
      await mountAt("tone");
      expect(window.location.hash).toBe("#/settings/your-feed?other=1");
    });
  });

  describe("preset tiles and links", () => {
    const store = testState.rootStore.preferencesStore;
    const TAGGED = {
      source_weights: "preset",
      freshness: "preset",
      purpose: "preset",
      politics: "preset",
      author_penalty: "preset",
      topic_penalty: "preset",
    };
    const DROPPED = "Your prompt's share is now 0%. Undo brings it back.";
    let presets: FeedPreset[] = [];
    let selected: PresetKey | null = null;

    beforeAll(async () => {
      vi.stubGlobal("fetch", () =>
        Promise.resolve(
          new Response(JSON.stringify(API_PRESETS_RESPONSE), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      );
      const api = new FeedApiService("", () => Promise.resolve("token"));
      presets = (await api.getPresets())["your-feed"] ?? [];
      vi.unstubAllGlobals();
    });

    const definition = (key: PresetKey): FeedPreferences => {
      const found = presets.find((preset) => preset.key === key);
      if (!found) throw new Error(`no ${key} definition`);
      return found.preferences;
    };

    beforeEach(() => {
      selected = null;
      store.presetsLoaded = true;
      // Offered for every feed, so the page's own Your Feed rule is what hides them.
      store.presetsFor.mockImplementation(() => presets);
      store.presetFor.mockImplementation(() => selected);
      store.presetDefinition.mockImplementation((_feed: string, key: string) =>
        presets.find((preset) => preset.key === key),
      );
      store.savePatch.mockImplementation(
        (_feed: string, patch: FeedPreferences, _origins: unknown, preset?: PresetKey) => {
          Object.assign(testState.values, structuredClone(patch));
          selected = preset ?? null;
          return Promise.resolve(true);
        },
      );
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      window.location.hash = "/settings/your-feed";
    });

    afterEach(() => {
      store.presetsLoaded = false;
      store.presetsFor.mockImplementation(() => []);
      store.presetFor.mockImplementation((feed: string) =>
        feed === "your-feed" ? "balanced" : null,
      );
      store.presetDefinition.mockReset();
      store.isRemovingLlmPrompt = false;
      vi.restoreAllMocks();
      window.location.hash = "";
    });

    const tiles = (element: SettingsElement): HTMLButtonElement[] =>
      Array.from(element.shadowRoot?.querySelectorAll<HTMLButtonElement>(".preset-tile") ?? []);

    const tile = (element: SettingsElement, key: PresetKey): HTMLButtonElement => {
      const found = tiles(element).find((button) => button.dataset.preset === key);
      if (!found) throw new Error(`no ${key} tile`);
      return found;
    };

    const status = (element: SettingsElement): string =>
      element.shadowRoot?.querySelector('.preset-status[role="status"]')?.textContent.trim() ?? "";

    const pressed = (element: SettingsElement): string[] =>
      tiles(element).map((button) => button.getAttribute("aria-pressed") ?? "");

    async function settle(element: SettingsElement): Promise<void> {
      for (let turn = 0; turn < 3; turn++) {
        await Promise.resolve();
        element.requestUpdate();
        await element.updateComplete;
      }
    }

    async function mountWithLink(
      feed: SettingsElement["selectedAlgorithm"] = "your-feed",
    ): Promise<SettingsElement> {
      window.location.hash = `/settings/${feed}?preset=calmer&other=1`;
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feed;
      element.presetLink = "calmer";
      document.body.appendChild(element);
      await settle(element);
      return element;
    }

    it("opens a tucked sheet for a preset link", async () => {
      const element = await mountSettings();
      element.sheet = "tucked";
      await element.updateComplete;

      element.presetLink = "calmer";
      await vi.waitFor(() => {
        expect(element.sheet).toBe("open");
      });
    });

    it("shows the heading and four tiles in the api's order", async () => {
      const element = await mountSettings();

      expect(element.shadowRoot?.querySelector(".preset-heading")?.textContent).toBe(
        "What do you want more of?",
      );
      expect(
        tiles(element).map((button) =>
          Array.from(button.querySelectorAll("span"), (span) => span.textContent),
        ),
      ).toEqual([
        ["Calmer", "Less heat, fewer repeats"],
        ["My people", "Mostly who you follow"],
        ["New ideas", "Fresh voices, thoughtful"],
        ["Balanced", "MySky's default"],
      ]);
    });

    it.each(["best-of-friends", "random"] as const)("shows no tiles on %s", async (feed) => {
      const element = await mountSettings(feed);
      expect(tiles(element)).toEqual([]);
    });

    it("shows no tiles until the definitions arrive", async () => {
      store.presetsFor.mockImplementation(() => []);
      const element = await mountSettings();
      expect(element.shadowRoot?.querySelector(".preset-section")).toBeNull();
    });

    it("presses the tile the store reports", async () => {
      selected = "ideas";
      const element = await mountSettings();
      expect(pressed(element)).toEqual(["false", "false", "true", "false"]);
    });

    it("saves the definition unchanged, with its key and every control tagged", async () => {
      const element = await mountSettings();

      tile(element, "calmer").click();
      await settle(element);

      expect(store.savePatch.mock.calls).toEqual([
        ["your-feed", definition("calmer"), TAGGED, "calmer"],
      ]);
      expect(pressed(element)).toEqual(["true", "false", "false", "false"]);
      expect(status(element)).toBe("");
    });

    it("sends nothing when the selected tile is tapped again", async () => {
      const element = await mountSettings();
      tile(element, "calmer").click();
      await settle(element);
      store.savePatch.mockClear();

      tile(element, "calmer").click();
      await settle(element);

      expect(store.savePatch).not.toHaveBeenCalled();
    });

    it("disables the tiles while settings are busy", async () => {
      store.isRemovingLlmPrompt = true;
      const element = await mountSettings();

      expect(tiles(element).map((button) => button.disabled)).toEqual([true, true, true, true]);
    });

    it("warns when a pick takes the prompt's share to 0%", async () => {
      testState.values.sourceWeights = mix(0.2, 0.2, 0.2, 0.2, 0.2);
      const element = await mountSettings();

      tile(element, "calmer").click();
      await settle(element);

      expect(testState.values.sourceWeights.llm).toBe(0);
      expect(status(element)).toBe(DROPPED);

      tile(element, "ideas").click();
      await settle(element);

      expect(status(element)).toBe("");
    });

    it("gives the empty status line no space", () => {
      expect(settingsPageStyles.cssText).toMatch(/\.preset-status:empty\s*\{\s*margin:\s*0;/);
    });

    it("undoes and redoes a tap, controls and preset together", async () => {
      selected = "balanced";
      const element = await mountSettings();
      const before = structuredClone(testState.values);
      tile(element, "calmer").click();
      await settle(element);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Undo last settings change"]')
        ?.click();
      await settle(element);

      expect(store.savePatch).toHaveBeenLastCalledWith(
        "your-feed",
        before,
        { source_weights: "undo" },
        "balanced",
      );
      expect(pressed(element)).toEqual(["false", "false", "false", "true"]);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Redo last settings change"]')
        ?.click();
      await settle(element);

      expect(store.savePatch).toHaveBeenLastCalledWith(
        "your-feed",
        definition("calmer"),
        { source_weights: "redo" },
        "calmer",
      );
      expect(pressed(element)).toEqual(["true", "false", "false", "false"]);
    });

    it.each([null, "calmer"] as const)(
      "disables Reset at the defaults when the stored preset is %s",
      async (preset) => {
        selected = preset;
        const element = await mountSettings();
        await openVarietyView(element);

        expect(resetLink(element).disabled).toBe(true);
        resetLink(element).click();
        await settle(element);
        expect(store.savePatch).not.toHaveBeenCalled();
      },
    );

    it("applies a link once, saves it as preset_link and drops it from the address", async () => {
      const element = await mountWithLink();
      await settle(element);

      expect(store.savePatch.mock.calls).toEqual([
        [
          "your-feed",
          definition("calmer"),
          Object.fromEntries(Object.keys(TAGGED).map((control) => [control, "preset_link"])),
          "calmer",
        ],
      ]);
      expect(window.location.hash).toBe("#/settings/your-feed?other=1");
    });

    it("waits for the definitions before applying a link", async () => {
      store.presetsLoaded = false;
      const element = await mountWithLink();
      expect(store.savePatch).not.toHaveBeenCalled();
      expect(window.location.hash).toContain("preset=calmer");

      store.presetsLoaded = true;
      await settle(element);

      expect(store.savePatch).toHaveBeenCalledTimes(1);
    });

    it("waits for the saved settings before applying a link", async () => {
      let finishLoad: () => void = () => undefined;
      store.hasLoaded = false;
      store.load.mockReturnValue(
        new Promise<undefined>((resolve) => {
          finishLoad = () => {
            store.hasLoaded = true;
            resolve(undefined);
          };
        }),
      );
      const element = await mountWithLink();
      expect(store.savePatch).not.toHaveBeenCalled();

      finishLoad();
      await settle(element);

      expect(store.savePatch).toHaveBeenCalledTimes(1);
    });

    it("still tells the store about a link to the selected preset", async () => {
      selected = "calmer";
      Object.assign(testState.values, structuredClone(definition("calmer")));

      await mountWithLink();

      expect(store.savePatch).toHaveBeenCalledTimes(1);
    });

    it("removes the same link arriving again, without applying it", async () => {
      await mountWithLink();
      store.savePatch.mockClear();
      // Let every render from mounting finish, so none is left to do the work.
      await new Promise((resolve) => setTimeout(resolve, 50));

      // Only the address changes: the page's properties stay as they were.
      window.location.hash = "/settings/your-feed?preset=calmer";

      await vi.waitFor(() => {
        expect(window.location.hash).toBe("#/settings/your-feed");
      });
      expect(store.savePatch).not.toHaveBeenCalled();
    });

    it("removes an unknown preset from the address without saving", async () => {
      window.location.hash = "/settings/your-feed?preset=nope&other=1";
      const element = await mountSettings();
      await settle(element);

      expect(window.location.hash).toBe("#/settings/your-feed?other=1");
      expect(store.savePatch).not.toHaveBeenCalled();
    });

    it("drops a link on another feed without saving", async () => {
      await mountWithLink("random");

      expect(store.savePatch).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("#/settings/random?other=1");
    });
  });
});
