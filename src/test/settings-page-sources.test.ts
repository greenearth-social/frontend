import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  changeSlider,
  closeSourcesView,
  labelValue,
  lastSavedWeights,
  mix,
  mountSettings,
  openSourcesView,
  slider,
  SOURCE_ROW_NAMES,
  sourceShares,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

  it("previews and atomically commits a source-weight edit", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openSourcesView(element);
    const following = slider(element, "People you follow amount");

    changeSlider(following, 0.53, "slider-preview");
    await element.updateComplete;
    changeSlider(following, 0.6, "slider-preview");
    await element.updateComplete;
    expect(following.valueText).toBe("Most, 60%");
    expect(labelValue(following).textContent).toBe("Most");
    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    changeSlider(following, 0.6);

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: {
          following: 0.6,
          networkLikes: 0.12,
          authorsTopics: 0.14,
          popular: 0.14,
          llm: 0,
        },
      },
      { source_weights: "following" },
    );
  });

  it("commits Following at zero from its individual slider", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openSourcesView(element);
    const following = slider(element, "People you follow amount");
    changeSlider(following, 0, "slider-preview");
    await element.updateComplete;
    expect(following.valueText).toBe("None, 0%");
    changeSlider(following, 0);

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: {
          following: 0,
          networkLikes: 0.28,
          authorsTopics: 0.36,
          popular: 0.36,
          llm: 0,
        },
      },
      { source_weights: "following" },
    );
  });

  describe("Source dial", () => {
    const FITTED_MIX = mix(0.24, 0.16, 0.2, 0.2, 0.2);

    function fitPrompt(): void {
      const store = testState.rootStore.preferencesStore;
      store.llmPromptFitted = true;
      store.llmPrompt = { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" };
    }

    it.each([
      { position: 0, label: "People you follow", shares: mix(1, 0, 0, 0) },
      { position: 1, label: "Mostly people you follow", shares: mix(0.7, 0.1, 0.1, 0.1) },
      { position: 2, label: "Balanced", shares: mix(0.5, 0.2, 0.15, 0.15) },
      { position: 4, label: "New voices", shares: mix(0, 0.1, 0.45, 0.45) },
    ])(
      "sets the $position stop's mix, $label, and saves it with source_mix_master",
      async ({ position, label, shares }) => {
        const element = await mountSettings();
        const dial = slider(element, "Source");

        changeSlider(dial, position, "slider-preview");
        await element.updateComplete;
        expect(dial.valueText).toBe(label);
        expect(element.shadowRoot?.querySelector(".source-value-link")?.textContent).toContain(
          label,
        );
        expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

        changeSlider(dial, position);
        expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledTimes(1);
        expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
          "your-feed",
          { sourceWeights: shares },
          { source_weights: "source_mix_master" },
        );
      },
    );

    it("saves nothing when the dial is released on the mix it already has", async () => {
      const element = await mountSettings();
      changeSlider(slider(element, "Source"), 3, "slider-preview");
      await element.updateComplete;
      changeSlider(slider(element, "Source"), 3);
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    });

    it.each([
      { shares: mix(0.62, 0.14, 0.12, 0.12), position: 1.4, label: "Mostly people you follow" },
      { shares: mix(0.58, 0.16, 0.13, 0.13), position: 1.6, label: "Balanced" },
      { shares: mix(0.42, 0.2, 0.19, 0.19), position: 2.4, label: "Balanced" },
      { shares: mix(0.38, 0.2, 0.21, 0.21), position: 2.6, label: "Mostly new voices" },
    ])("shows the nearest label for a mix at $position", async ({ shares, position, label }) => {
      testState.values.sourceWeights = shares;
      const element = await mountSettings();
      const dial = slider(element, "Source");
      expect(dial.value).toBeCloseTo(position, 1);
      expect(dial.valueText).toBe(label);
      expect(element.shadowRoot?.querySelector(".source-value-link")?.textContent).toContain(label);
    });

    it("keeps a Prompt share and fits the stop's mix around it", async () => {
      fitPrompt();
      testState.values.sourceWeights = FITTED_MIX;
      const element = await mountSettings();
      const dial = slider(element, "Source");
      // The Prompt share doesn't move the dial: the other four are still the default mix.
      expect(dial.value).toBeCloseTo(3, 6);

      changeSlider(dial, 0, "slider-preview");
      await element.updateComplete;
      changeSlider(dial, 0);

      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
        "your-feed",
        { sourceWeights: mix(0.8, 0, 0, 0, 0.2) },
        { source_weights: "source_mix_master" },
      );
    });

    // What the store holds is what the sliders show, on any fresh render (a
    // reload, or another device that loads the same saved shares).
    it("reads each saved stop back as the same position after a fresh render", async () => {
      const presets = [
        mix(1, 0, 0, 0),
        mix(0.7, 0.1, 0.1, 0.1),
        mix(0.5, 0.2, 0.15, 0.15),
        mix(0.3, 0.2, 0.25, 0.25),
        mix(0, 0.1, 0.45, 0.45),
      ];
      for (const [index, preset] of presets.entries()) {
        testState.values.sourceWeights = preset;
        for (let render = 0; render < 2; render++) {
          document.body.replaceChildren();
          const element = await mountSettings();
          expect(slider(element, "Source").value).toBeCloseTo(index, 6);
          await openSourcesView(element);
          expect(sourceShares(element)).toEqual([
            preset.following,
            preset.networkLikes,
            preset.authorsTopics,
            preset.popular,
          ]);
        }
      }
    });
  });

  describe("Where posts come from", () => {
    it("opens from the value link, then closes with focus back on the link", async () => {
      const element = await mountSettings();
      expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();

      await openSourcesView(element);
      expect(element.shadowRoot?.querySelector(".source-dial-card")).toBeNull();
      expect(element.shadowRoot?.querySelector(".tone-card")).toBeNull();
      const back = element.shadowRoot?.querySelector<HTMLButtonElement>(
        ".sources-view .variety-back-btn",
      );
      expect(back?.textContent.replace(/\s+/g, " ").trim()).toBe("Where posts come from");
      expect(element.shadowRoot?.activeElement).toBe(back);
      expect(element.shadowRoot?.querySelector(".variety-subtitle")?.textContent.trim()).toBe(
        "Move one and the others make room. The bar shows what your feed holds now.",
      );
      expect(element.shadowRoot?.querySelector(".mix-panel-title")?.textContent).toBe(
        "In your feed now",
      );

      await closeSourcesView(element);
      expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
      expect(element.shadowRoot?.activeElement).toBe(
        element.shadowRoot?.querySelector(".source-value-link"),
      );
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    });

    it("has four bare rows with a dot, name, description, words and a slider", async () => {
      const element = await mountSettings();
      await openSourcesView(element);

      const rows = Array.from(element.shadowRoot?.querySelectorAll(".source-row") ?? []);
      expect(rows.map((row) => row.querySelector(".source-row-name")?.textContent.trim())).toEqual([
        "People you follow",
        "Liked by them",
        "Your interests",
        "Popular",
      ]);
      expect(
        rows.map((row) => row.querySelector(".source-row-description")?.textContent.trim()),
      ).toEqual([
        "Posts from accounts you follow",
        "Posts the people you follow liked",
        "Authors and topics you've liked before",
        "Trending across all of Bluesky",
      ]);
      expect(rows.every((row) => row.querySelector(".source-dot") !== null)).toBe(true);
      expect(rows.some((row) => row.classList.contains("control-card"))).toBe(false);
      expect(rows.map((row) => row.getAttribute("style"))).toEqual([
        "--source-color: var(--bluesky-brand);",
        "--source-color: var(--color-data-liked);",
        "--source-color: var(--color-data-interests);",
        "--source-color: var(--color-data-popular);",
      ]);
      expect(rows.map((row) => row.querySelector(".control-value")?.textContent)).toEqual([
        "Some",
        "Some",
        "Some",
        "Some",
      ]);
      for (const name of SOURCE_ROW_NAMES) {
        const row = slider(element, `${name} amount`);
        expect([row.min, row.max, row.step]).toEqual([0, 1, 0.01]);
        expect([row.scaleMin, row.scaleMax]).toEqual([0, 1]);
      }
      expect(slider(element, "People you follow amount").valueText).toBe("Some, 30%");
      expect(slider(element, "Your interests amount").valueText).toBe("Some, 25%");
      expect(element.shadowRoot?.querySelector(".prompt-card")).toBeNull();
      expect(element.shadowRoot?.querySelector(".mix-bar")?.nextElementSibling).toBeNull();
    });

    it("draws a bar that matches the saved shares, with a text alternative", async () => {
      testState.values.sourceWeights = mix(0.55, 0.15, 0.2, 0.1);
      const element = await mountSettings();
      await openSourcesView(element);

      const bar = element.shadowRoot?.querySelector<HTMLElement>(".mix-bar");
      expect(bar?.getAttribute("role")).toBe("img");
      expect(bar?.getAttribute("aria-label")).toBe(
        "In your feed now: People you follow 55%, Liked by them 15%, Your interests 20%, Popular 10%",
      );
      // Segments are sized by flex-grow (share times 100) from a zero basis.
      const grows = Array.from(bar?.querySelectorAll<HTMLElement>(".mix-segment") ?? []).map(
        (segment) => Number.parseFloat(segment.style.flexGrow),
      );
      expect(grows).toHaveLength(4);
      grows.forEach((grow, index) => {
        expect(grow).toBeCloseTo([55, 15, 20, 10][index] ?? -1, 6);
      });
      expect(grows.reduce((sum, grow) => sum + grow, 0)).toBeCloseTo(100, 6);
      expect(
        Array.from(bar?.querySelectorAll<HTMLElement>(".mix-segment") ?? []).some(
          (segment) => segment.style.width !== "",
        ),
      ).toBe(false);
      expect(settingsPageStyles.cssText).toMatch(
        /\.mix-segment\s*\{[^}]*flex:\s*0 0 0[^}]*transition:\s*flex-grow/s,
      );
      expect(bar?.querySelector("legend, .legend")).toBeNull();
    });

    it("adds a Prompt segment only while its share is above zero", async () => {
      const store = testState.rootStore.preferencesStore;
      store.llmPromptFitted = true;
      store.llmPrompt = { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" };
      testState.values.sourceWeights = mix(0.24, 0.16, 0.2, 0.2, 0.2);
      const element = await mountSettings();
      await openSourcesView(element);

      const bar = element.shadowRoot?.querySelector<HTMLElement>(".mix-bar");
      expect(bar?.querySelectorAll(".mix-segment")).toHaveLength(5);
      expect(bar?.getAttribute("aria-label")).toBe(
        "In your feed now: People you follow 24%, Liked by them 16%, Your interests 20%, Popular 20%, Prompt 20%",
      );
      expect(bar?.lastElementChild?.getAttribute("style")).toContain("var(--color-data-prompt)");
      // Prompt has no row here: its slider stays in Features in progress.
      expect(element.shadowRoot?.querySelectorAll(".source-row")).toHaveLength(4);

      document.body.replaceChildren();
      testState.values.sourceWeights = mix(0.3, 0.2, 0.25, 0.25);
      const without = await mountSettings();
      await openSourcesView(without);
      expect(without.shadowRoot?.querySelectorAll(".mix-segment")).toHaveLength(4);
      expect(
        without.shadowRoot?.querySelector(".mix-bar")?.getAttribute("aria-label"),
      ).not.toContain("Prompt");
    });

    it.each([
      { share: 0, word: "None" },
      { share: 0.01, word: "Very few" },
      { share: 0.09, word: "Very few" },
      { share: 0.1, word: "A few" },
      { share: 0.19, word: "A few" },
      { share: 0.2, word: "Some" },
      { share: 0.34, word: "Some" },
      { share: 0.35, word: "A lot" },
      { share: 0.49, word: "A lot" },
      { share: 0.5, word: "Most" },
      { share: 0.99, word: "Most" },
      { share: 1, word: "All" },
    ])("says $word for a share of $share", async ({ share, word }) => {
      testState.values.sourceWeights = mix(share, Math.round((1 - share) * 100) / 100, 0, 0);
      const element = await mountSettings();
      await openSourcesView(element);

      const following = slider(element, "People you follow amount");
      expect(labelValue(following).textContent).toBe(word);
      expect(following.valueText).toBe(`${word}, ${String(Math.round(share * 100))}%`);
      // The visible words are hidden from screen readers; the slider says them.
      expect(labelValue(following).getAttribute("aria-hidden")).toBe("true");
    });

    it.each([
      {
        name: "People you follow",
        origin: "following",
        expected: mix(0.5, 0.14, 0.18, 0.18),
      },
      {
        name: "Liked by them",
        origin: "network_likes",
        expected: mix(0.19, 0.5, 0.16, 0.15),
      },
      {
        name: "Your interests",
        origin: "authors_topics",
        expected: mix(0.2, 0.13, 0.5, 0.17),
      },
      {
        name: "Popular",
        origin: "popular",
        expected: mix(0.2, 0.13, 0.17, 0.5),
      },
    ])(
      "moving $name to 50% shares what is left among the others and saves with $origin",
      async ({ name, origin, expected }) => {
        const element = await mountSettings();
        await openSourcesView(element);
        const row = slider(element, `${name} amount`);

        changeSlider(row, 0.5, "slider-preview");
        await element.updateComplete;
        // The words, the other rows and the bar follow the drag before anything is saved.
        expect(row.valueText).toBe("Most, 50%");
        expect(sourceShares(element)).toEqual([
          expected.following,
          expected.networkLikes,
          expected.authorsTopics,
          expected.popular,
        ]);
        const label = element.shadowRoot?.querySelector(".mix-bar")?.getAttribute("aria-label");
        expect(label).toContain(`${name} 50%`);
        expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

        changeSlider(row, 0.5);
        expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledTimes(1);
        expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
          "your-feed",
          { sourceWeights: expected },
          { source_weights: origin },
        );
      },
    );

    it("keeps the others in proportion to what they had", async () => {
      const element = await mountSettings();
      await openSourcesView(element);
      changeSlider(slider(element, "People you follow amount"), 0.58, "slider-preview");
      await element.updateComplete;

      // 0.2 : 0.25 : 0.25 before; 0.42 shared out after.
      const [, networkLikes, authorsTopics, popular] = sourceShares(element);
      expect(networkLikes).toBeCloseTo(0.12, 2);
      expect(authorsTopics).toBeCloseTo(0.15, 2);
      expect(popular).toBeCloseTo(0.15, 2);
      expect((networkLikes ?? 0) + (authorsTopics ?? 0) + (popular ?? 0) + 0.58).toBeCloseTo(1, 10);
    });

    it("lets a source go to None, and gives the mix back when dragged home in one drag", async () => {
      const element = await mountSettings();
      await openSourcesView(element);
      const following = slider(element, "People you follow amount");

      changeSlider(following, 0, "slider-preview");
      await element.updateComplete;
      expect(sourceShares(element)).toEqual([0, 0.28, 0.36, 0.36]);
      expect(labelValue(following).textContent).toBe("None");

      changeSlider(following, 0.3, "slider-preview");
      await element.updateComplete;
      expect(sourceShares(element)).toEqual([0.3, 0.2, 0.25, 0.25]);
      expect(labelValue(following).textContent).toBe("Some");

      // Released where it started: the mix is unchanged, so nothing is saved.
      changeSlider(following, 0.3);
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    });

    it("starts the next drag from the saved mix, not from the last preview", async () => {
      const element = await mountSettings();
      await openSourcesView(element);
      const following = slider(element, "People you follow amount");
      changeSlider(following, 0.6, "slider-preview");
      await element.updateComplete;
      changeSlider(following, 0.6);
      expect(lastSavedWeights().following).toBe(0.6);
      await element.updateComplete;

      // The mock store keeps what was saved, as the real one does.
      expect(sourceShares(element)[0]).toBeCloseTo(0.6, 6);
    });

    it("closes when the feed changes and does not come back", async () => {
      const element = await mountSettings();
      await openSourcesView(element);
      expect(element.shadowRoot?.querySelector(".sources-view")).not.toBeNull();

      element.selectedAlgorithm = "best-of-friends";
      await element.updateComplete;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();

      element.selectedAlgorithm = "your-feed";
      await element.updateComplete;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
      expect(element.shadowRoot?.querySelector(".source-dial-card")).not.toBeNull();
    });
  });

  describe("source locks are gone", () => {
    it.each([
      { feed: "your-feed", fitted: false },
      { feed: "your-feed", fitted: true },
      { feed: "best-of-friends", fitted: false },
      { feed: "random", fitted: false },
    ] as const)(
      "has no lock button on $feed (prompt fitted: $fitted)",
      async ({ feed, fitted }) => {
        const store = testState.rootStore.preferencesStore;
        if (fitted) {
          store.llmPromptFitted = true;
          store.llmPrompt = { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" };
          testState.values.sourceWeights = mix(0.24, 0.16, 0.2, 0.2, 0.2);
        }
        const element = await mountSettings(feed);
        const noLocks = (): void => {
          expect(element.shadowRoot?.querySelector(".source-lock-btn")).toBeNull();
          expect(
            element.shadowRoot?.querySelector('[aria-pressed]:not([aria-pressed="false"])'),
          ).toBeNull();
          const labels = Array.from(element.shadowRoot?.querySelectorAll("button") ?? []).map(
            (button) => button.getAttribute("aria-label") ?? "",
          );
          expect(labels.filter((label) => /lock/i.test(label))).toEqual([]);
        };
        noLocks();
        if (feed === "your-feed") {
          await openSourcesView(element);
          noLocks();
        }
      },
    );

    it("lets every source be moved, including all but one at zero", async () => {
      testState.values.sourceWeights = mix(0, 0, 0, 1);
      const element = await mountSettings();
      await openSourcesView(element);
      for (const name of SOURCE_ROW_NAMES) {
        const row = slider(element, `${name} amount`);
        expect(row.disabled).toBe(false);
        expect(row.max).toBe(1);
      }
    });
  });

  describe("Best of Friends and Random", () => {
    it.each(["best-of-friends", "random"] as const)(
      "keep the fixed source card and have no Source dial on %s",
      async (feed) => {
        const element = await mountSettings(feed);
        expect(element.shadowRoot?.querySelector(".source-dial-card")).toBeNull();
        expect(element.shadowRoot?.querySelector(".source-value-link")).toBeNull();
        expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
        const fixed = element.shadowRoot?.querySelector(".fixed-source");
        expect(fixed?.textContent).toContain(feed === "random" ? "Random" : "Following");
        const labels = Array.from(
          element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
        ).map((candidate) => candidate.ariaLabel);
        expect(labels).not.toContain("Source");
      },
    );
  });
});
