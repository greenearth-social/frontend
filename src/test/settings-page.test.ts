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
  closeVarietyView,
  expectNoRunAfterPause,
  expectRunAfterPause,
  labelValue,
  mountSettings,
  openSourcesView,
  openVarietyView,
  passPause,
  penaltySlider,
  POLITICS_FEEDS,
  politicsSlider,
  presetArgs,
  purposeSlider,
  RESET_ORIGINS,
  resetLink,
  slider,
  sourceShares,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

  it("renders the full MySky pipeline and enabled Politics control", async () => {
    const element = document.createElement("settings-page");
    element.selectedAlgorithm = "your-feed";
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    const sectionTitles = Array.from(
      element.shadowRoot?.querySelectorAll(".section-title") ?? [],
    ).map((title) => title.textContent.trim());
    // No "Sources" or "Ranking" heading: only the team box keeps one.
    expect(sectionTitles).toEqual(["Features in progress (visible to team only)"]);
    expect(element.shadowRoot?.querySelector(".politics-card .coming-soon")).toBeNull();
    expect(
      element.shadowRoot?.querySelector(".diagram-wrapper > .tune-row.politics-card"),
    ).not.toBeNull();
    expect(element.shadowRoot?.querySelector(".ranking-grid")).toBeNull();
    const politics = Array.from(
      element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
    ).find((slider) => slider.ariaLabel.startsWith("Politics"));
    expect(politics?.disabled).toBe(false);
    expect(politics?.min).toBe(0);
    expect(politics?.max).toBe(2);
    expect(politics?.step).toBe(0.5);
    expect(politics?.ariaLabel).toBe("Politics multiplier");
    expect(politics?.valueText).toBe("Less politics");
    if (!politics) throw new Error("Politics slider was not rendered");
    expect(labelValue(politics).textContent).toBe("Less politics");

    const sliders = Array.from(
      element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
    );
    // One Source dial in Sources; the only per-source slider left on the main
    // page is Prompt, inside the Features in progress box.
    const dial = slider(element, "Source");
    expect([dial.min, dial.max, dial.step]).toEqual([0, 4, 1]);
    expect(dial.value).toBeCloseTo(3, 6);
    expect(dial.valueText).toBe("Mostly new voices");
    expect(sliders.filter((candidate) => candidate.ariaLabel.endsWith(" amount"))).toHaveLength(1);
    const promptSlider = slider(element, "Prompt amount");
    expect(promptSlider.min === 0 && promptSlider.max === 1).toBe(true);
    expect(promptSlider.valueText).toBe("0%");
    expect(labelValue(promptSlider).textContent).toBe("0%");
    expect(element.shadowRoot?.querySelectorAll(".source-slider-card")).toHaveLength(1);
    expect(element.shadowRoot?.querySelector(".source-lock-btn")).toBeNull();
    expect(
      element.shadowRoot?.querySelector(".source-dial-card .component-title")?.textContent,
    ).toContain("Source");
    const link = element.shadowRoot?.querySelector<HTMLButtonElement>(".source-value-link");
    expect(link?.textContent.replace(/\s+/g, " ").trim()).toBe("Mostly new voices ›");
    expect(link?.getAttribute("aria-label")).toBe(
      "Where posts come from, currently Mostly new voices",
    );

    expect(sliders.find((slider) => slider.ariaLabel === "Show posts from")).toBeUndefined();
    await Promise.all(sliders.map((slider) => slider.updateComplete));
    for (const slider of sliders) {
      expect(slider.hasAttribute("ticks")).toBe(false);
      expect(slider.shadowRoot?.querySelector(".tick, .value")).toBeNull();
      expect("icons" in slider).toBe(false);
      expect(slider.shadowRoot?.querySelector(".icon-thumb img")).toBeNull();
    }
    expect(sliders.find((slider) => slider.ariaLabel === "Source rank")).toBeUndefined();
    expect(element.shadowRoot?.querySelector(".source-master-column")).toBeNull();
    expect(element.shadowRoot?.textContent).not.toContain("Liked by Following");
    expect(element.shadowRoot?.textContent).not.toContain("Liked Authors/Topics");
    expect(element.shadowRoot?.querySelector("h1")?.textContent.trim()).toBe("Tune your feed");
    expect(
      element.shadowRoot?.querySelector<HTMLButtonElement>('[aria-label="Refresh current feed"]'),
    ).toBeNull();
    expect(
      element.shadowRoot?.querySelector<HTMLButtonElement>('[aria-label="Show post color legend"]'),
    ).toBeNull();

    await openVarietyView(element);
    const timeWindow = slider(element, "Show posts from");
    await timeWindow.updateComplete;
    expect(timeWindow.shadowRoot?.querySelector(".tick, .value")).toBeNull();
    expect(labelValue(timeWindow).textContent).toBe("Past 7 days");
    expect(resetLink(element).disabled).toBe(true);
    expect(resetLink(element).textContent.trim()).toBe("Reset everything to defaults");
  });

  it("waits for saved preferences instead of briefly showing fallback defaults", async () => {
    let finishLoad: (() => void) | undefined;
    testState.rootStore.preferencesStore.hasLoaded = false;
    testState.rootStore.preferencesStore.load.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishLoad = resolve;
        }),
    );
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".saved-settings-loading")?.textContent).toContain(
      "Loading your saved settings",
    );
    expect(element.shadowRoot?.querySelector("icon-range-slider")).toBeNull();

    testState.values.sourceWeights = {
      following: 0.55,
      networkLikes: 0.15,
      authorsTopics: 0.2,
      popular: 0.1,
      llm: 0,
    };
    testState.values.freshness = 2;
    testState.values.purpose = 0.65;
    testState.rootStore.preferencesStore.hasLoaded = true;
    finishLoad?.();
    await Promise.resolve();
    await element.updateComplete;

    // 55% following sits between "Mostly people you follow" and "Balanced".
    expect(slider(element, "Source").value).toBeCloseTo(1.83, 2);
    expect(slider(element, "Source").valueText).toBe("Balanced");
    await openSourcesView(element);
    expect(slider(element, "People you follow amount").value).toBe(0.55);
    await closeSourcesView(element);
    expect(purposeSlider(element).value).toBe(0.65);
    expect(labelValue(purposeSlider(element)).textContent).toBe("Leans constructive");
    await openVarietyView(element);
    expect(slider(element, "Show posts from").value).toBe(2);
  });

  it("resets the selected feed immediately and records one undoable change", async () => {
    testState.values.sourceWeights = {
      following: 0.7,
      networkLikes: 0.1,
      authorsTopics: 0.1,
      popular: 0.1,
      llm: 0,
    };
    testState.values.freshness = 2;
    testState.values.purpose = 0.65;
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    await openVarietyView(element);
    const reset = resetLink(element);
    expect(reset.disabled).toBe(false);
    reset.click();
    await Promise.resolve();
    await element.updateComplete;

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledWith(
      "your-feed",
      {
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
      },
      RESET_ORIGINS,
      "balanced",
    );
    expect(reset.disabled).toBe(true);
    expect(
      element.shadowRoot?.querySelector<HTMLButtonElement>(
        '[aria-label="Undo last settings change"]',
      )?.disabled,
    ).toBe(false);
    await expectRunAfterPause();
  });

  it("shows reset source defaults immediately while persistence is still pending", async () => {
    testState.values.sourceWeights = {
      following: 0.7,
      networkLikes: 0.1,
      authorsTopics: 0.1,
      popular: 0.1,
      llm: 0,
    };
    let finishReset: ((value: boolean) => void) | undefined;
    testState.rootStore.preferencesStore.savePatch.mockImplementation(
      (_feedName: string, patch: Partial<typeof testState.values>) => {
        Object.assign(testState.values, patch, {
          sourceWeights: patch.sourceWeights ?? testState.values.sourceWeights,
        });
        return new Promise<boolean>((resolve) => {
          finishReset = resolve;
        });
      },
    );
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    await openVarietyView(element);
    resetLink(element).click();
    await Promise.resolve();
    await element.updateComplete;
    await closeVarietyView(element);

    const dial = slider(element, "Source");
    expect(dial.value).toBeCloseTo(3, 6);
    expect(dial.valueText).toBe("Mostly new voices");
    expect(dial.disabled).toBe(false);
    await openSourcesView(element);
    expect(sourceShares(element)).toEqual([0.3, 0.2, 0.25, 0.25]);

    finishReset?.(true);
    await Promise.resolve();
  });

  it("renders only the fixed source pipeline and the time window view for Random", async () => {
    const element = document.createElement("settings-page");
    element.selectedAlgorithm = "random";
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".section-ranking")).toBeNull();
    expect(element.shadowRoot?.querySelector(".politics-card")).toBeNull();
    expect(element.shadowRoot?.textContent).toContain("Random");
    expect(element.shadowRoot?.textContent).not.toContain("Fixed source");
    expect(element.shadowRoot?.querySelector("h1")?.textContent.trim()).toBe("Tune Random");
    expect(element.shadowRoot?.querySelector(".page-title-full, .page-title-short")).toBeNull();

    await openVarietyView(element);
    const timeWindow = slider(element, "Show posts from");
    await timeWindow.updateComplete;
    expect(timeWindow.shadowRoot?.querySelector(".tick, .value")).toBeNull();
    expect(labelValue(timeWindow).textContent).toBe("Past 7 days");
    expect(element.shadowRoot?.querySelector(".section-variety")).toBeNull();
    expect(element.shadowRoot?.querySelectorAll("icon-range-slider")).toHaveLength(1);
  });

  it("omits a weight from fixed Following details", async () => {
    const element = document.createElement("settings-page");
    element.selectedAlgorithm = "best-of-friends";
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector("h1")?.textContent.trim()).toBe(
      "Tune Best of Friends",
    );
    expect(politicsSlider(element).disabled).toBe(false);
    expect(politicsSlider(element).value).toBe(0.5);

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('[aria-label="Learn more about Following"]')
      ?.click();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".popup-card .popup-values")).toBeNull();
    expect(element.shadowRoot?.querySelector(".popup-description")?.textContent).toBe(
      "Posts from accounts you follow.",
    );
  });

  it("links Tone details to the Constructive long-form explanation", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('[aria-label="Learn more about Tone"]')
      ?.click();
    await element.updateComplete;

    const description = element.shadowRoot?.querySelector(".popup-description")?.textContent;
    expect(description).toBe(
      "Every post gets two scores: how likely you are to engage with it, and how constructive it reads. Tone sets how the two are blended.",
    );
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "howItWorksComponentClicked",
      expect.objectContaining({ component_id: "tone" }),
    );

    const link = element.shadowRoot?.querySelector<HTMLAnchorElement>(".popup-more");
    expect(link?.textContent).toContain("More");
    expect(link?.href).toBe("https://www.greenearth.social/p/what-does-constructive-mean");
    expect(link?.target).toBe("_blank");
    const row = element.shadowRoot?.querySelector(".popup-detail-row");
    expect(row?.querySelector(".popup-metric-label")?.textContent).toBe("Current");
    expect(row?.querySelector(".popup-metric-value")?.textContent).toBe("A mix");
    expect(row?.lastElementChild).toBe(link);
  });

  it.each([
    { value: 0, label: "Far less politics" },
    { value: 0.5, label: "Less politics" },
    { value: 1, label: "No change" },
    { value: 1.5, label: "More politics" },
    { value: 2, label: "Far more politics" },
  ])(
    "shows saved Politics $value with its label in the slider and explanation",
    async ({ value, label }) => {
      testState.values.politics = value;
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;

      expect(politicsSlider(element).value).toBe(value);
      expect(politicsSlider(element).valueText).toBe(label);
      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Learn more about Politics"]')
        ?.click();
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector(".popup-metric-value")?.textContent).toBe(label);
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    },
  );

  it.each(["your-feed", "best-of-friends"] as const)(
    "renders and independently saves variety sliders for %s",
    async (feedName) => {
      testState.values.authorPenalty = 0.2;
      testState.values.topicPenalty = 0.8;
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;
      await openVarietyView(element);

      const author = penaltySlider(element, "Same person again");
      const topic = penaltySlider(element, "Same topic again");
      // The sliders run the other way from the saved values.
      expect(author.value).toBe(0.8);
      expect(author.min).toBe(0);
      expect(author.max).toBe(1);
      expect(author.step).toBe(0.1);
      expect(topic.value).toBe(0.2);

      changeSlider(author, 0.4, "slider-preview");
      await element.updateComplete;
      expect(author.value).toBe(0.4);
      expect(topic.value).toBe(0.2);
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

      changeSlider(author, 0.4);
      await Promise.resolve();
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledExactlyOnceWith(
        feedName,
        { authorPenalty: 0.6 },
        {},
      );
    },
  );

  it.each(POLITICS_FEEDS)(
    "previews Politics input locally and commits %s on release",
    async (feedName) => {
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;

      changeSlider(politicsSlider(element), 1, "slider-preview");
      await element.updateComplete;
      expect(politicsSlider(element).value).toBe(1);
      expect(testState.values.politics).toBe(0.5);
      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

      changeSlider(politicsSlider(element), 1);
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledExactlyOnceWith(
        feedName,
        { politics: 1 },
        {},
      );
      expect(testState.values.politics).toBe(1);
      await expectRunAfterPause();
    },
  );

  it("clears Politics previews and preserves independent saved values when switching feeds", async () => {
    testState.values.politics = 1.5;
    const friendsValues = {
      ...testState.values,
      sourceWeights: { ...testState.values.sourceWeights },
      politics: 1,
    };
    testState.rootStore.preferencesStore.valuesFor.mockImplementation((feedName) =>
      feedName === "your-feed" ? testState.values : friendsValues,
    );
    testState.rootStore.preferencesStore.savePatch.mockImplementation(
      (feedName: string, patch: Partial<typeof testState.values>) => {
        Object.assign(testState.rootStore.preferencesStore.valuesFor(feedName), patch);
        return Promise.resolve(true);
      },
    );
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    changeSlider(politicsSlider(element), 0, "slider-preview");
    await element.updateComplete;
    expect(politicsSlider(element).value).toBe(0);

    element.selectedAlgorithm = "best-of-friends";
    await element.updateComplete;
    // The feed change clears the temporary value in updated(), scheduling a second render.
    await element.updateComplete;
    expect(politicsSlider(element).value).toBe(1);
    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

    changeSlider(politicsSlider(element), 0.5);
    await Promise.resolve();
    await element.updateComplete;
    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledExactlyOnceWith(
      "best-of-friends",
      { politics: 0.5 },
      {},
    );
    expect(friendsValues.politics).toBe(0.5);
    expect(testState.values.politics).toBe(1.5);

    element.selectedAlgorithm = "your-feed";
    await element.updateComplete;
    expect(politicsSlider(element).value).toBe(1.5);
    element.selectedAlgorithm = "best-of-friends";
    await element.updateComplete;
    expect(politicsSlider(element).value).toBe(0.5);
  });

  it.each(POLITICS_FEEDS)(
    "undoes, redoes, and resets a Politics-only change for %s",
    async (feedName) => {
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;

      changeSlider(politicsSlider(element), 2);
      await Promise.resolve();
      await element.updateComplete;
      await openVarietyView(element);
      expect(resetLink(element).disabled).toBe(false);
      await closeVarietyView(element);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Undo last settings change"]')
        ?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        feedName,
        { politics: 0.5 },
        {},
        ...presetArgs(feedName),
      );
      expect(politicsSlider(element).value).toBe(0.5);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Redo last settings change"]')
        ?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        feedName,
        { politics: 2 },
        {},
      );
      expect(politicsSlider(element).value).toBe(2);

      await openVarietyView(element);
      resetLink(element).click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        feedName,
        expect.objectContaining({ politics: 0.5 }),
        expect.objectContaining({ politics: "reset_defaults" }),
        ...presetArgs(feedName),
      );
      expect(resetLink(element).disabled).toBe(true);
      await closeVarietyView(element);
      expect(politicsSlider(element).value).toBe(0.5);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>('[aria-label="Undo last settings change"]')
        ?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        feedName,
        expect.objectContaining({ politics: 2 }),
        feedName === "your-feed" ? { source_weights: "undo" } : {},
        ...presetArgs(feedName),
      );
      expect(politicsSlider(element).value).toBe(2);
    },
  );

  it.each(POLITICS_FEEDS)(
    "clears the temporary Politics value and history when saving %s fails",
    async (feedName) => {
      testState.rootStore.preferencesStore.savePatch.mockResolvedValueOnce(false);
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;

      changeSlider(politicsSlider(element), 1, "slider-preview");
      await element.updateComplete;
      changeSlider(politicsSlider(element), 1);
      await Promise.resolve();
      await element.updateComplete;

      expect(politicsSlider(element).value).toBe(0.5);
      expect(element.shadowRoot?.querySelector(".settings-error")?.textContent).toContain(
        "Settings could not be updated",
      );
      expect(
        element.shadowRoot?.querySelector<HTMLButtonElement>(
          '[aria-label="Undo last settings change"]',
        )?.disabled,
      ).toBe(true);
      await expectNoRunAfterPause();
    },
  );

  it.each(POLITICS_FEEDS)(
    "includes Politics in the generated and accepted %s preview snapshot",
    async (feedName) => {
      vi.useFakeTimers();
      const generated = { items: [] };
      testState.rootStore.settingsPreviewStore.preview.mockResolvedValue(generated);
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;

      changeSlider(politicsSlider(element), 0);
      await Promise.resolve();
      await element.updateComplete;
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);
      await passPause();
      await vi.waitFor(() => {
        expect(testState.rootStore.settingsPreviewStore.acceptPreview).toHaveBeenCalledWith(
          generated,
        );
      });

      const expected = {
        freshness: testState.values.freshness,
        purpose: testState.values.purpose,
        politics: 0,
        authorPenalty: 0.7,
        topicPenalty: 0.7,
        ...(feedName === "your-feed" ? { sourceWeights: testState.values.sourceWeights } : {}),
      };
      expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenCalledExactlyOnceWith(
        expected,
      );
      expect(testState.rootStore.settingsPreviewStore.acceptGeneratedPreview).toHaveBeenCalledWith(
        generated,
        expected,
      );
    },
  );

  it.each(["your-feed", "best-of-friends", "random"] as const)(
    "omits unsupported Politics on %s from the UI, defaults, and previews",
    async (feedName) => {
      testState.rootStore.preferencesStore.supportsControl.mockImplementation((feed, control) => {
        if (control === "source_weights") return feed === "your-feed";
        if (control === "purpose") return feed !== "random";
        return control === "freshness";
      });
      testState.values.politics = 2;
      vi.useFakeTimers();
      const generated = { items: [] };
      testState.rootStore.settingsPreviewStore.preview.mockResolvedValue(generated);
      const element = document.createElement("settings-page");
      element.selectedAlgorithm = feedName;
      document.body.appendChild(element);
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".politics-card")).toBeNull();
      await openVarietyView(element);
      expect(resetLink(element).disabled).toBe(true);

      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      resetLink(element).click();
      await Promise.resolve();
      await element.updateComplete;
      const resetPatch: unknown =
        testState.rootStore.preferencesStore.savePatch.mock.calls.at(-1)?.[1];
      expect(resetPatch).not.toHaveProperty("politics");

      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);
      await passPause();
      await vi.waitFor(() => {
        expect(testState.rootStore.settingsPreviewStore.acceptPreview).toHaveBeenCalledWith(
          generated,
        );
      });
      const snapshot: unknown = testState.rootStore.settingsPreviewStore.preview.mock.calls[0]?.[0];
      expect(snapshot).not.toHaveProperty("politics");
      expect(testState.rootStore.settingsPreviewStore.acceptGeneratedPreview).toHaveBeenCalledWith(
        generated,
        snapshot,
      );
    },
  );

  it("uses one continuous Tone slider for Ranking and enables Preview", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const balance = purposeSlider(element);
    expect(balance).toMatchObject({
      min: 0,
      max: 1,
      step: 0.01,
      value: 0.5,
      valueText: "A mix",
    });
    await balance.updateComplete;
    expect(balance.shadowRoot?.querySelector(".value")).toBeNull();
    expect(balance.ariaLabel).toBe("Tone");
    expect(labelValue(balance).textContent).toBe("A mix");
    expect(labelValue(balance).getAttribute("aria-hidden")).toBe("true");
    expect(element.shadowRoot?.querySelectorAll(".tone-card icon-range-slider")).toHaveLength(1);
    expect(element.shadowRoot?.querySelectorAll(".tone-card .component-title")).toHaveLength(1);
    expect(element.shadowRoot?.querySelector(".tone-card")?.textContent).not.toContain("%");

    changeSlider(balance, 0.63, "slider-preview");
    await element.updateComplete;
    expect(labelValue(purposeSlider(element)).textContent).toBe("Leans constructive");
    expect(purposeSlider(element).valueText).toBe("Leans constructive");

    changeSlider(purposeSlider(element), 0.63);
    await Promise.resolve();
    await element.updateComplete;

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
      "your-feed",
      { purpose: 0.63 },
      {},
    );
    await expectRunAfterPause();
    expect(element.shadowRoot?.querySelector(".refresh-popup")).toBeNull();
  });

  it("groups the header actions", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const historyButtons = Array.from(
      element.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".header-row > .history-actions > .history-btn",
      ) ?? [],
    );
    expect(
      historyButtons.map((button) => button.querySelector("wa-icon")?.getAttribute("name")),
    ).toEqual(["undo", "redo"]);
    expect(settingsPageStyles.cssText).toMatch(/\.history-btn\s*\{[^}]*background:\s*transparent/s);
    expect(settingsPageStyles.cssText).toMatch(
      /\.history-btn\s*\{[^}]*border-color:\s*var\(--color-border-default\)/s,
    );
    expect(
      Array.from(element.shadowRoot?.querySelector(".header-row")?.children ?? [])
        .filter((child) => ["history-actions", "reset-defaults-btn"].includes(child.className))
        .map((child) => child.className),
    ).toEqual(["history-actions"]);
    expect(element.shadowRoot?.querySelector(".source-controls-help")).toBeNull();
    expect(element.shadowRoot?.querySelector(".percentage-suffix")).toBeNull();
    expect(element.shadowRoot?.textContent).not.toContain("Enter a whole percentage");
    expect(settingsPageStyles.cssText).toMatch(/\.component-title\s*\{[^}]*min-height:\s*32px/s);
  });

  it("has no Sources heading or info control", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector('[aria-label="Learn more about Sources"]')).toBeNull();
    expect(element.shadowRoot?.querySelector(".section-candidate")).toBeNull();
    // The team-only box is the only boxed section left, with the only heading.
    expect(
      Array.from(element.shadowRoot?.querySelectorAll(".section-heading") ?? []).map((heading) =>
        heading.textContent.trim().replace(/\s+/g, " "),
      ),
    ).toEqual(["Features in progress (visible to team only) i"]);
  });

  it("rolls back history when reset cannot be saved", async () => {
    testState.values.freshness = 2;
    testState.rootStore.preferencesStore.savePatch.mockResolvedValue(false);
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    await openVarietyView(element);
    resetLink(element).click();
    await Promise.resolve();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".settings-error")?.textContent).toContain(
      "Settings could not be updated",
    );
    expect(
      element.shadowRoot?.querySelector<HTMLButtonElement>(
        '[aria-label="Undo last settings change"]',
      )?.disabled,
    ).toBe(true);
  });

  it("restores the previous Undo entry when a newer edit fails", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    changeSlider(slider(element, "Show posts from"), 2);
    await Promise.resolve();
    await element.updateComplete;
    await closeVarietyView(element);

    testState.rootStore.preferencesStore.savePatch.mockResolvedValueOnce(false);
    changeSlider(purposeSlider(element), 0.65);
    await Promise.resolve();
    await element.updateComplete;

    const undo = element.shadowRoot?.querySelector<HTMLButtonElement>(
      '[aria-label="Undo last settings change"]',
    );
    expect(undo?.disabled).toBe(false);
    undo?.click();
    await Promise.resolve();
    await element.updateComplete;
    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
      "your-feed",
      { freshness: 5 },
      {},
      "balanced",
    );
  });

  it("uses info icons and removes the combined Ranking explanation button", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    const icons = () =>
      Array.from(element.shadowRoot?.querySelectorAll(".component-title .info-icon") ?? []);

    // Source, Tone, Politics and Prompt.
    expect(icons()).toHaveLength(4);
    expect(icons().every((icon) => icon.textContent === "i")).toBe(true);
    expect(icons().every((icon) => icon.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(element.shadowRoot?.textContent).not.toContain("Engaging vs. Constructive");
    expect(element.shadowRoot?.querySelector(".master-label")).toBeNull();
    await openVarietyView(element);
    expect(icons()).toHaveLength(3);
  });

  it("updates each label-row value while dragging and hides it from screen readers", async () => {
    const element = await mountSettings();
    const drag = async (label: string, value: number, shown: string): Promise<void> => {
      const target = slider(element, label);
      changeSlider(target, value, "slider-preview");
      await element.updateComplete;
      expect(labelValue(target).textContent).toBe(shown);
      expect(labelValue(target).getAttribute("aria-hidden")).toBe("true");
    };

    // The Source dial's value is a link to the screen, so it is read by its text.
    changeSlider(slider(element, "Source"), 1, "slider-preview");
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".source-value-link")?.textContent).toContain(
      "Mostly people you follow",
    );
    await drag("Tone", 0.9, "Most constructive");
    await drag("Politics multiplier", 1.5, "More politics");
    await openVarietyView(element);
    await drag("Show posts from", 2, "Past 24 hours");
    await drag("Same person again", 0.2, "Rarely");
    await drag("Same topic again", 0.9, "Often");
    await closeVarietyView(element);
    await openSourcesView(element);
    await drag("Your interests amount", 0.5, "Most");
    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
  });

  it.each([
    [0.1249, "Most engaging"],
    [0.125, "Leans engaging"],
    [0.3749, "Leans engaging"],
    [0.375, "A mix"],
    [0.6249, "A mix"],
    [0.625, "Leans constructive"],
    [0.8749, "Leans constructive"],
    [0.875, "Most constructive"],
  ])("shows a saved Tone of %s as %s", async (purpose, word) => {
    testState.values.purpose = purpose;
    const element = await mountSettings();

    expect(purposeSlider(element).valueText).toBe(word);
    expect(labelValue(purposeSlider(element)).textContent).toBe(word);
  });

  it.each([
    [0.2, "Far less politics"],
    [0.7, "Less politics"],
    [1.2, "No change"],
    [1.3, "More politics"],
    [1.8, "Far more politics"],
  ])("shows an off-stop Politics value of %s as %s", async (politics, word) => {
    testState.values.politics = politics;
    const element = await mountSettings();

    expect(politicsSlider(element).value).toBe(politics);
    expect(politicsSlider(element).valueText).toBe(word);
  });

  it.each([
    [0, "As often as they post", 1],
    [0.04, "As often as they post", 0.96],
    [0.25, "Often", 0.75],
    [0.45, "Sometimes", 0.55],
    [0.75, "Rarely", 0.25],
    [0.96, "Almost never", 0.04],
    [1, "Almost never", 0],
  ])("shows a saved penalty of %s as %s on both sliders", async (penalty, word, position) => {
    testState.values.authorPenalty = penalty;
    testState.values.topicPenalty = penalty;
    const element = await mountSettings();
    await openVarietyView(element);

    for (const label of ["Same person again", "Same topic again"]) {
      const target = slider(element, label);
      expect(target.value).toBe(position);
      expect(target.valueText).toBe(word);
      expect(labelValue(target).textContent).toBe(word);
    }
  });

  it("saves nothing when Settings opens with values between stops", async () => {
    testState.values.purpose = 0.63;
    testState.values.politics = 0.7;
    testState.values.authorPenalty = 0.75;
    testState.values.topicPenalty = 0.333;
    const element = await mountSettings();
    await openVarietyView(element);
    await Promise.all(
      Array.from(
        element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
        (target) => target.updateComplete,
      ),
    );
    await closeVarietyView(element);

    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    expect(testState.values).toMatchObject({
      purpose: 0.63,
      politics: 0.7,
      authorPenalty: 0.75,
      topicPenalty: 0.333,
    });
  });

  it.each([
    ["Same person again", "authorPenalty"],
    ["Same topic again", "topicPenalty"],
  ])("saves the unflipped value from the %s slider", async (label, key) => {
    const element = await mountSettings();
    await openVarietyView(element);

    // 0.3 on the slider is the saved default of 0.7, so there is nothing to save.
    changeSlider(slider(element, label), 0.3);
    await Promise.resolve();
    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();

    changeSlider(slider(element, label), 1);
    await Promise.resolve();
    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenCalledExactlyOnceWith(
      "your-feed",
      { [key]: 0 },
      {},
    );
  });

  it("toggles one-level Undo and Redo after an immediate change", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    changeSlider(freshness, 2);
    await Promise.resolve();
    await element.updateComplete;

    const undo = element.shadowRoot?.querySelector<HTMLButtonElement>(
      '[aria-label="Undo last settings change"]',
    );
    expect(undo?.disabled).toBe(false);
    undo?.click();
    await Promise.resolve();
    await element.updateComplete;

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenNthCalledWith(
      2,
      "your-feed",
      { freshness: 5 },
      {},
      "balanced",
    );
    const redo = element.shadowRoot?.querySelector<HTMLButtonElement>(
      '[aria-label="Redo last settings change"]',
    );
    expect(redo?.disabled).toBe(false);
    redo?.click();
    await Promise.resolve();
    await element.updateComplete;

    expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenNthCalledWith(
      3,
      "your-feed",
      { freshness: 2 },
      {},
    );
    expect(
      element.shadowRoot?.querySelector<HTMLButtonElement>(
        '[aria-label="Undo last settings change"]',
      )?.disabled,
    ).toBe(false);
    expect(element.shadowRoot?.querySelector(".save-changes-btn, .discard-changes-btn")).toBeNull();
    expect(testState.rootStore.settingsPreviewStore.preview).not.toHaveBeenCalled();
    expect(testState.rootStore.settingsPreviewStore.acceptGeneratedPreview).not.toHaveBeenCalled();
  });

  describe("Undo and Redo icon buttons", () => {
    const historyButton = (element: HTMLElement, action: "Undo" | "Redo") =>
      element.shadowRoot?.querySelector<HTMLButtonElement>(
        `[aria-label="${action} last settings change"]`,
      );

    it("are two icon buttons with no text, labels and tooltips", async () => {
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;

      for (const action of ["Undo", "Redo"] as const) {
        const button = historyButton(element, action);
        expect(button?.classList.contains("history-btn")).toBe(true);
        expect(button?.title).toBe(`${action} last settings change`);
        expect(button?.textContent.trim()).toBe("");
        expect(button?.querySelector("wa-icon")?.getAttribute("name")).toBe(action.toLowerCase());
      }
      expect(element.shadowRoot?.querySelectorAll(".history-btn")).toHaveLength(2);
    });

    it("start with both off, then enable Undo only, then Redo only, then Undo only", async () => {
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;

      expect(historyButton(element, "Undo")?.disabled).toBe(true);
      expect(historyButton(element, "Redo")?.disabled).toBe(true);

      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      await closeVarietyView(element);
      expect(historyButton(element, "Undo")?.disabled).toBe(false);
      expect(historyButton(element, "Redo")?.disabled).toBe(true);

      historyButton(element, "Undo")?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        "your-feed",
        { freshness: 5 },
        {},
        "balanced",
      );
      expect(historyButton(element, "Undo")?.disabled).toBe(true);
      expect(historyButton(element, "Redo")?.disabled).toBe(false);

      historyButton(element, "Redo")?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
        "your-feed",
        { freshness: 2 },
        {},
      );
      expect(historyButton(element, "Undo")?.disabled).toBe(false);
      expect(historyButton(element, "Redo")?.disabled).toBe(true);
    });

    it("both stay off while the saved settings are loading", async () => {
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;
      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      await closeVarietyView(element);
      expect(historyButton(element, "Undo")?.disabled).toBe(false);

      Reflect.set(element, "isLoading", true);
      await element.updateComplete;
      expect(historyButton(element, "Undo")?.disabled).toBe(true);
      expect(historyButton(element, "Redo")?.disabled).toBe(true);
    });

    it("both stay off while a history change is applying", async () => {
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;
      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      await closeVarietyView(element);
      expect(historyButton(element, "Undo")?.disabled).toBe(false);

      let finishUndo: (saved: boolean) => void = () => {};
      testState.rootStore.preferencesStore.savePatch.mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finishUndo = resolve;
          }),
      );
      historyButton(element, "Undo")?.click();
      await Promise.resolve();
      await element.updateComplete;
      expect(Reflect.get(element, "isApplyingHistory")).toBe(true);
      expect(historyButton(element, "Undo")?.disabled).toBe(true);
      expect(historyButton(element, "Redo")?.disabled).toBe(true);

      finishUndo(true);
      await Promise.resolve();
      await Promise.resolve();
      await element.updateComplete;
      expect(Reflect.get(element, "isApplyingHistory")).toBe(false);
      expect(historyButton(element, "Undo")?.disabled).toBe(true);
      expect(historyButton(element, "Redo")?.disabled).toBe(false);
    });

    it("have a 44px tap area and sit in one group in the header", () => {
      expect(settingsPageStyles.cssText).toMatch(
        /\.history-btn::before\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s,
      );
      expect(settingsPageStyles.cssText).toMatch(/\.history-actions\s*\{[^}]*gap:\s*0\.5rem/s);
      // 15px icon, as in the prototype.
      expect(settingsPageStyles.cssText).toMatch(
        /\.history-btn wa-icon\s*\{[^}]*width:\s*0\.9375rem[^}]*height:\s*0\.9375rem[^}]*font-size:\s*0\.9375rem/s,
      );
    });
  });

  it("keeps explanations clickable independently from controls", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('[aria-label="Learn more about Source"]')
      ?.click();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "One dial that moves your sources from people you follow toward new voices",
    );
    expect(element.shadowRoot?.querySelector(".popup-metric-value")).toBeNull();
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "howItWorksComponentClicked",
      expect.objectContaining({ component_id: "source", feed_name: "your-feed" }),
    );
    expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    // Opening the explanation doesn't open the screen behind the value link.
    expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
  });
});
