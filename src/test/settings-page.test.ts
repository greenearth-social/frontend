import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";
import type { FeedPreferences, FeedPreset, PresetKey } from "../services/types";
import { API_PRESETS_RESPONSE } from "./fixtures/feed-presets";

const testState = vi.hoisted(() => {
  const values = {
    sourceWeights: {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    },
    freshness: 5,
    politics: 0.5,
    purpose: 0.5,
    authorPenalty: 0.7,
    topicPenalty: 0.7,
  };
  return {
    values,
    save: vi.fn().mockResolvedValue(undefined),
    capture: vi.fn(),
    rootStore: {
      preferencesStore: {
        hasLoaded: true,
        llmCgEnabled: true,
        llmPromptFitted: false,
        llmPrompt: null as { promptKey: string; prompt: string; createdAt: string } | null,
        isFittingLlmPrompt: false,
        isRemovingLlmPrompt: false,
        llmPromptFresh: false,
        llmPromptResetFresh: false,
        isRefreshingLlmPrompt: false,
        markLlmPromptResetApplied: vi.fn(),
        fitLlmPrompt: vi.fn(),
        markLlmPromptApplied: vi.fn(),
        valuesFor: vi.fn((_feedName: string) => values),
        supportsControl: vi.fn((_feedName: string, _control: string) => false),
        load: vi.fn().mockResolvedValue(undefined),
        save: vi.fn(),
        savePatch: vi.fn(),
        presetsLoaded: false,
        presetsFor: vi.fn((_feedName: string): unknown[] => []),
        presetFor: vi.fn((feedName: string): string | null =>
          feedName === "your-feed" ? "balanced" : null,
        ),
        presetDefinition: vi.fn<(feedName: string, key: string) => unknown>(),
        syncSnapshot: vi.fn().mockResolvedValue(true),
        waitForPendingSaves: vi.fn().mockResolvedValue(true),
        restoreDefaults: vi.fn().mockResolvedValue(true),
      },
      services: {
        analyticsService: { capture: vi.fn() },
      },
      settingsPreviewStore: {
        activateFeed: vi.fn().mockResolvedValue(undefined),
        refreshBaselineIfNew: vi.fn().mockResolvedValue({ status: "unchanged" }),
        preview: vi.fn().mockResolvedValue(null),
        acceptGeneratedPreview: vi.fn().mockResolvedValue(null),
        markPreviewSyncFailure: vi.fn(),
        abandonRun: vi.fn(),
        acceptPreview: vi.fn(),
        fillInDetails: vi.fn().mockResolvedValue(undefined),
        baselineItems: [] as { atUri: string }[],
        displayedItems: [] as { atUri: string }[],
        displayedGeneratorDiagnostics: [] as unknown[],
        displayedFilteringCounts: null as { blockCheckUnavailableCount?: number } | null,
        retryBlockCheck: vi.fn().mockResolvedValue(undefined),
        blockRetryError: null as string | null,
        blockCheckExpired: false,
        // Null when the opening feed never loaded.
        baselineGeneratedAt: null as string | null,
        isLoadingBaseline: false,
        isRefreshingBaseline: false,
        isGenerating: false,
        acceptanceConflict: false,
        error: null as string | null,
        warning: null as string | null,
        baselineRefreshError: null as string | null,
        lastPreviewRequestId: null as string | null,
      },
    },
  };
});

vi.mock("../main", () => ({
  getRootStore: () => testState.rootStore,
}));

import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { RANKING_PAUSE_MS, SOURCING_PAUSE_MS } from "../pages/settings-page";
import { settingsPageStyles } from "../pages/settings-page.styles";

const POLITICS_FEEDS = ["your-feed", "best-of-friends"] as const;

// A reset tags every control in the patch.
const RESET_ORIGINS = {
  source_weights: "reset_defaults",
  freshness: "reset_defaults",
  purpose: "reset_defaults",
  politics: "reset_defaults",
  author_penalty: "reset_defaults",
  topic_penalty: "reset_defaults",
};

// Only Your Feed has a preset for a save to send.
const presetArgs = (feedName: string): string[] => (feedName === "your-feed" ? ["balanced"] : []);

function politicsSlider(element: HTMLElement): IconRangeSlider {
  const slider = element.shadowRoot?.querySelector<IconRangeSlider>(
    ".politics-card icon-range-slider",
  );
  if (!slider) throw new Error("Politics slider was not rendered");
  return slider;
}

function purposeSlider(element: HTMLElement): IconRangeSlider {
  const slider = element.shadowRoot?.querySelector<IconRangeSlider>(
    ".tone-card icon-range-slider",
  );
  if (!slider) throw new Error("Tone slider was not rendered");
  return slider;
}

function penaltySlider(element: HTMLElement, ariaLabel: string): IconRangeSlider {
  const slider = Array.from(
    element.shadowRoot?.querySelectorAll<IconRangeSlider>(".penalty-card icon-range-slider") ?? [],
  ).find((candidate) => candidate.ariaLabel === ariaLabel);
  if (!slider) throw new Error(`${ariaLabel} slider was not rendered`);
  return slider;
}

function changeSlider(slider: IconRangeSlider, value: number, type = "slider-change"): void {
  slider.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { value } }));
}

type SettingsElement = HTMLElementTagNameMap["settings-page"];

function slider(element: HTMLElement, ariaLabel: string): IconRangeSlider {
  const found = Array.from(
    element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
  ).find((candidate) => candidate.ariaLabel === ariaLabel);
  if (!found) throw new Error(`${ariaLabel} slider was not rendered`);
  return found;
}

// The visible value in the label row above a slider.
function labelValue(target: IconRangeSlider): HTMLElement {
  const value = target
    .closest(".control-card, .tune-row, .source-row")
    ?.querySelector(".control-value");
  if (!(value instanceof HTMLElement)) throw new Error(`${target.ariaLabel} has no label value`);
  return value;
}

function resetLink(element: HTMLElement): HTMLButtonElement {
  const link = element.shadowRoot?.querySelector<HTMLButtonElement>(".reset-link");
  if (!link) throw new Error("Reset link was not rendered");
  return link;
}

async function mountSettings(
  feedName: SettingsElement["selectedAlgorithm"] = "your-feed",
): Promise<SettingsElement> {
  const element = document.createElement("settings-page");
  element.selectedAlgorithm = feedName;
  document.body.appendChild(element);
  await element.updateComplete;
  await Promise.resolve();
  await element.updateComplete;
  return element;
}

async function clickAndSettle(element: SettingsElement, selector: string): Promise<void> {
  const button = element.shadowRoot?.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`${selector} was not rendered`);
  button.click();
  await element.updateComplete;
  // Focus moves after the page's own wait for the same render.
  await Promise.resolve();
}

async function openVarietyView(element: SettingsElement): Promise<void> {
  if (element.shadowRoot?.querySelector(".variety-view")) return;
  await clickAndSettle(element, ".variety-edit-btn");
}

async function closeVarietyView(element: SettingsElement): Promise<void> {
  await clickAndSettle(element, ".variety-back-btn");
}

async function openSourcesView(element: SettingsElement): Promise<void> {
  if (element.shadowRoot?.querySelector(".sources-view")) return;
  await clickAndSettle(element, ".source-value-link");
}

async function closeSourcesView(element: SettingsElement): Promise<void> {
  await clickAndSettle(element, ".sources-view .variety-back-btn");
}

// The four rows on "Where posts come from", by their slider names.
const SOURCE_ROW_NAMES = [
  "People you follow",
  "Liked by them",
  "Your interests",
  "Popular",
] as const;

function sourceShares(element: HTMLElement): number[] {
  return SOURCE_ROW_NAMES.map((name) => slider(element, `${name} amount`).value);
}

function mix(
  following: number,
  networkLikes: number,
  authorsTopics: number,
  popular: number,
  llm = 0,
) {
  return { following, networkLikes, authorsTopics, popular, llm };
}

// What the mock store's savePatch was last asked to save for source weights.
function lastSavedWeights(): Record<string, number> {
  const calls = testState.rootStore.preferencesStore.savePatch.mock.calls;
  const call = calls[calls.length - 1] as [string, { sourceWeights?: Record<string, number> }];
  const weights = call[1].sourceWeights;
  if (!weights) throw new Error("The last save had no source weights");
  return weights;
}

// Lets the pause before an automatic run pass. Needs fake timers.
async function passPause(): Promise<void> {
  await vi.advanceTimersByTimeAsync(SOURCING_PAUSE_MS);
}

// A change still needs a preview: one request goes out after the pause.
async function expectRunAfterPause(): Promise<void> {
  await vi.waitFor(
    () => {
      expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenCalledOnce();
    },
    { timeout: 3 * SOURCING_PAUSE_MS },
  );
}

// Nothing needs a preview, or one can't run: no request goes out, also after
// the pause. With fake timers, use `passPause` instead.
async function expectNoRunAfterPause(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, SOURCING_PAUSE_MS + 50));
  expect(testState.rootStore.settingsPreviewStore.preview).not.toHaveBeenCalled();
}

const realMatchMedia = window.matchMedia;

// Below 1024 px, until the test ends.
function usePhoneWidth(): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

describe("SettingsPage", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    testState.values.sourceWeights = {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    };
    testState.values.freshness = 5;
    testState.values.politics = 0.5;
    testState.values.purpose = 0.5;
    testState.values.authorPenalty = 0.7;
    testState.values.topicPenalty = 0.7;
    testState.rootStore.preferencesStore.llmCgEnabled = true;
    testState.rootStore.preferencesStore.llmPromptFitted = false;
    testState.rootStore.preferencesStore.llmPrompt = null;
    testState.rootStore.preferencesStore.isFittingLlmPrompt = false;
    testState.rootStore.preferencesStore.llmPromptFresh = false;
    testState.rootStore.preferencesStore.fitLlmPrompt.mockReset();
    testState.rootStore.preferencesStore.markLlmPromptApplied.mockReset();
    testState.rootStore.preferencesStore.markLlmPromptApplied.mockImplementation(() => {
      testState.rootStore.preferencesStore.llmPromptFresh = false;
    });
    testState.rootStore.preferencesStore.valuesFor.mockReset();
    testState.rootStore.preferencesStore.valuesFor.mockReturnValue(testState.values);
    testState.rootStore.preferencesStore.supportsControl.mockReset();
    testState.rootStore.preferencesStore.supportsControl.mockImplementation((feedName, control) => {
      if (control === "source_weights") return feedName === "your-feed";
      if (control === "purpose" || control === "politics") return feedName !== "random";
      if (control === "author_penalty" || control === "topic_penalty") {
        return feedName !== "random";
      }
      return control === "freshness";
    });
    testState.rootStore.preferencesStore.save.mockReset();
    testState.rootStore.preferencesStore.save.mockResolvedValue(undefined);
    testState.rootStore.preferencesStore.savePatch.mockReset();
    testState.rootStore.preferencesStore.savePatch.mockImplementation(
      (_feedName: string, patch: Partial<typeof testState.values>) => {
        Object.assign(testState.values, patch, {
          sourceWeights: patch.sourceWeights
            ? { ...patch.sourceWeights }
            : testState.values.sourceWeights,
        });
        return Promise.resolve(true);
      },
    );
    testState.rootStore.preferencesStore.syncSnapshot.mockReset();
    testState.rootStore.preferencesStore.syncSnapshot.mockResolvedValue(true);
    testState.rootStore.preferencesStore.restoreDefaults.mockReset();
    testState.rootStore.preferencesStore.restoreDefaults.mockResolvedValue(true);
    testState.rootStore.preferencesStore.load.mockReset();
    testState.rootStore.preferencesStore.load.mockResolvedValue(undefined);
    testState.rootStore.preferencesStore.hasLoaded = true;
    testState.rootStore.services.analyticsService.capture.mockReset();
    testState.rootStore.settingsPreviewStore.activateFeed.mockReset();
    testState.rootStore.settingsPreviewStore.activateFeed.mockResolvedValue(undefined);
    testState.rootStore.settingsPreviewStore.refreshBaselineIfNew.mockReset();
    testState.rootStore.settingsPreviewStore.refreshBaselineIfNew.mockResolvedValue({
      status: "unchanged",
    });
    testState.rootStore.settingsPreviewStore.preview.mockReset();
    testState.rootStore.settingsPreviewStore.preview.mockResolvedValue(null);
    testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockReset();
    testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockImplementation(
      (preview: unknown) => Promise.resolve(preview),
    );
    testState.rootStore.settingsPreviewStore.markPreviewSyncFailure.mockReset();
    testState.rootStore.settingsPreviewStore.acceptPreview.mockReset();
    testState.rootStore.settingsPreviewStore.acceptPreview.mockImplementation(
      (preview: { requestId?: string }) => {
        testState.rootStore.settingsPreviewStore.lastPreviewRequestId =
          preview.requestId ?? "generated-preview";
      },
    );
    testState.rootStore.settingsPreviewStore.fillInDetails.mockReset();
    testState.rootStore.settingsPreviewStore.fillInDetails.mockResolvedValue(undefined);
    testState.rootStore.settingsPreviewStore.isLoadingBaseline = false;
    testState.rootStore.settingsPreviewStore.isRefreshingBaseline = false;
    testState.rootStore.settingsPreviewStore.isGenerating = false;
    testState.rootStore.settingsPreviewStore.acceptanceConflict = false;
    testState.rootStore.settingsPreviewStore.error = null;
    testState.rootStore.settingsPreviewStore.warning = null;
    testState.rootStore.settingsPreviewStore.baselineRefreshError = null;
    testState.rootStore.settingsPreviewStore.lastPreviewRequestId = null;
    testState.rootStore.settingsPreviewStore.baselineItems = [];
    testState.rootStore.settingsPreviewStore.displayedItems = [];
    testState.rootStore.settingsPreviewStore.displayedGeneratorDiagnostics = [];
    testState.rootStore.settingsPreviewStore.displayedFilteringCounts = null;
    testState.rootStore.settingsPreviewStore.retryBlockCheck.mockReset();
    testState.rootStore.settingsPreviewStore.retryBlockCheck.mockResolvedValue(undefined);
    testState.rootStore.settingsPreviewStore.blockRetryError = null;
    testState.rootStore.settingsPreviewStore.blockCheckExpired = false;
    testState.rootStore.settingsPreviewStore.baselineGeneratedAt = "2026-09-29T10:00:00Z";
  });

  afterEach(() => {
    document.body.replaceChildren();
    window.matchMedia = realMatchMedia;
    vi.useRealTimers();
  });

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

  it("hides the Prompt source when the llm-cg flag is off for this account", async () => {
    testState.rootStore.preferencesStore.llmCgEnabled = false;
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".section-features")).toBeNull();
    expect(element.shadowRoot?.querySelector(".prompt-card")).toBeNull();
    expect(element.shadowRoot?.querySelector(".prompt-input")).toBeNull();
    const labels = Array.from(
      element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
    ).map((slider) => slider.ariaLabel);
    expect(labels).not.toContain("Prompt amount");
    expect(labels).toContain("Source");
  });

  it("puts the Prompt card in the Features in progress box, not under Sources", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".section-features .prompt-card")).not.toBeNull();
    expect(element.shadowRoot?.querySelector(".diagram-wrapper > .prompt-card")).toBeNull();
    expect(
      element.shadowRoot?.querySelectorAll(".diagram-wrapper > .source-slider-card"),
    ).toHaveLength(0);
    expect(
      element.shadowRoot?.querySelector(".diagram-wrapper > .source-dial-card"),
    ).not.toBeNull();
  });

  it("hides the Features in progress box on feeds without the Prompt source", async () => {
    const element = document.createElement("settings-page");
    element.selectedAlgorithm = "best-of-friends";
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".section-features")).toBeNull();
  });

  it("keeps the Prompt source faded and inert until a prompt is fitted", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const card = element.shadowRoot?.querySelector(".source-slider-card.inactive");
    expect(card?.textContent).toContain("Prompt");
    const slider = Array.from(
      element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
    ).find((candidate) => candidate.ariaLabel === "Prompt amount");
    expect(slider?.disabled).toBe(true);
    expect(slider?.value).toBe(0);
    expect(element.shadowRoot?.querySelector(".source-lock-btn")).toBeNull();
  });

  it("wakes the Prompt slider at 20% only after the fit succeeds", async () => {
    const store = testState.rootStore.preferencesStore;
    store.fitLlmPrompt.mockImplementation((prompt: string) => {
      store.llmPromptFitted = true;
      store.llmPromptFresh = true;
      store.llmPrompt = { promptKey: "v1", prompt, createdAt: "2026-09-17T10:00:00Z" };
      return Promise.resolve(store.llmPrompt);
    });
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    const send = element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn");
    expect(send?.disabled).toBe(true);
    if (!input) throw new Error("Expected prompt input");
    input.value = "hopeful science";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(send?.disabled).toBe(false);

    send?.click();
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    expect(store.fitLlmPrompt).toHaveBeenCalledWith("hopeful science");
    expect(store.savePatch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: {
          following: 0.24,
          networkLikes: 0.16,
          authorsTopics: 0.2,
          popular: 0.2,
          llm: 0.2,
        },
      },
      { source_weights: "llm" },
    );
    expect(element.shadowRoot?.querySelector(".source-slider-card.inactive")).toBeNull();
  });

  it("drops a fit that finished for another account", async () => {
    const store = testState.rootStore.preferencesStore;
    store.fitLlmPrompt.mockResolvedValue(null);
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "anything";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    expect(store.savePatch).not.toHaveBeenCalled();
    expect(input.value).toBe("");
    expect(element.shadowRoot?.querySelector(".prompt-error")).toBeNull();
  });

  it("gives the prompt its share once the user is back on Your Feed after a mid-fit switch", async () => {
    const store = testState.rootStore.preferencesStore;
    let finishFit!: () => void;
    store.fitLlmPrompt.mockImplementation(
      (prompt: string) =>
        new Promise((resolve) => {
          finishFit = () => {
            store.llmPromptFitted = true;
            store.llmPromptFresh = true;
            store.llmPrompt = { promptKey: "v1", prompt, createdAt: "2026-09-30T10:00:00Z" };
            resolve(store.llmPrompt);
          };
        }),
    );
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "hopeful science";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await element.updateComplete;

    element.selectedAlgorithm = "best-of-friends";
    await element.updateComplete;
    await element.updateComplete;
    finishFit();
    await Promise.resolve();
    await element.updateComplete;

    expect(store.savePatch).not.toHaveBeenCalled();
    await expectNoRunAfterPause();

    element.selectedAlgorithm = "your-feed";
    await element.updateComplete;
    await element.updateComplete;

    expect(store.savePatch).toHaveBeenCalledTimes(1);
    expect(store.savePatch).toHaveBeenCalledWith(
      "your-feed",
      expect.objectContaining({
        sourceWeights: expect.objectContaining({ llm: 0.2 }) as unknown,
      }),
      { source_weights: "llm" },
    );
    await expectRunAfterPause();
  });

  it("carries a running fit over to a reopened settings page", async () => {
    const store = testState.rootStore.preferencesStore;
    let finishFit!: () => void;
    store.fitLlmPrompt.mockImplementation((prompt: string) => {
      store.isFittingLlmPrompt = true;
      return new Promise((resolve) => {
        finishFit = () => {
          store.isFittingLlmPrompt = false;
          store.llmPromptFitted = true;
          store.llmPromptFresh = true;
          store.llmPrompt = { promptKey: "v1", prompt, createdAt: "2026-09-30T10:00:00Z" };
          resolve(store.llmPrompt);
        };
      });
    });
    const closed = document.createElement("settings-page");
    document.body.appendChild(closed);
    await closed.updateComplete;
    const input = closed.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "hopeful science";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await closed.updateComplete;
    closed.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await closed.updateComplete;
    closed.remove();

    const reopened = document.createElement("settings-page");
    document.body.appendChild(reopened);
    await reopened.updateComplete;
    const send = reopened.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn");
    expect(send?.textContent).toContain("Thinking…");
    expect(send?.disabled).toBe(true);

    finishFit();
    await Promise.resolve();
    await closed.updateComplete;
    expect(store.savePatch).not.toHaveBeenCalled();
    // The real store is observable and re-renders the page; this mock is not.
    reopened.requestUpdate();
    await reopened.updateComplete;
    await reopened.updateComplete;

    expect(store.savePatch).toHaveBeenCalledTimes(1);
    expect(store.savePatch).toHaveBeenCalledWith(
      "your-feed",
      expect.objectContaining({
        sourceWeights: expect.objectContaining({ following: 0.24, llm: 0.2 }) as unknown,
      }),
      { source_weights: "llm" },
    );
    await expectRunAfterPause();
    expect(reopened.shadowRoot?.querySelector(".prompt-send-btn")?.textContent).toContain("Send");
  });

  it("waits for the saved settings before giving a new prompt its share", async () => {
    const store = testState.rootStore.preferencesStore;
    store.hasLoaded = false;
    store.fitLlmPrompt.mockImplementation((prompt: string) => {
      store.llmPromptFitted = true;
      store.llmPromptFresh = true;
      store.llmPrompt = { promptKey: "v1", prompt, createdAt: "2026-09-30T10:00:00Z" };
      return Promise.resolve(store.llmPrompt);
    });
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "hopeful science";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    expect(store.fitLlmPrompt).toHaveBeenCalledWith("hopeful science");
    expect(store.savePatch).not.toHaveBeenCalled();
    expect(store.llmPromptFresh).toBe(true);
  });

  it("wakes a Prompt slider at zero when the prompt is replaced", async () => {
    const store = testState.rootStore.preferencesStore;
    store.llmPromptFitted = true;
    store.llmPrompt = { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" };
    store.fitLlmPrompt.mockImplementation((prompt: string) => {
      store.llmPromptFresh = true;
      store.llmPrompt = { promptKey: "v2", prompt, createdAt: "2026-09-30T10:00:00Z" };
      return Promise.resolve(store.llmPrompt);
    });
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "new";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    expect(store.savePatch).toHaveBeenCalledWith(
      "your-feed",
      {
        sourceWeights: {
          following: 0.24,
          networkLikes: 0.16,
          authorsTopics: 0.2,
          popular: 0.2,
          llm: 0.2,
        },
      },
      { source_weights: "llm" },
    );
  });

  it("stops the prompt at the api's length limit and shows the count", async () => {
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    expect(input.getAttribute("maxlength")).toBe("2000");
    input.value = "hopeful science";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".prompt-count")?.textContent).toBe("15 / 2000");
  });

  it("asks for a new preview when a fitted prompt is replaced", async () => {
    const store = testState.rootStore.preferencesStore;
    testState.values.sourceWeights = {
      following: 0.24,
      networkLikes: 0.16,
      authorsTopics: 0.2,
      popular: 0.2,
      llm: 0.2,
    };
    store.llmPromptFitted = true;
    store.llmPrompt = { promptKey: "v1", prompt: "old", createdAt: "2026-09-17T10:00:00Z" };
    store.fitLlmPrompt.mockImplementation((prompt: string) => {
      store.llmPromptFresh = true;
      store.llmPrompt = { promptKey: "v2", prompt, createdAt: "2026-09-29T10:00:00Z" };
      return Promise.resolve(store.llmPrompt);
    });
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await expectNoRunAfterPause();

    const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (!input) throw new Error("Expected prompt input");
    input.value = "new";
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLButtonElement>(".prompt-send-btn")?.click();
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;

    expect(store.savePatch).not.toHaveBeenCalled();
    await expectRunAfterPause();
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

  it("still updates during baseline loading and background refresh", async () => {
    testState.rootStore.settingsPreviewStore.isLoadingBaseline = true;
    testState.rootStore.settingsPreviewStore.isRefreshingBaseline = true;
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    changeSlider(freshness, 2);
    await Promise.resolve();
    await element.updateComplete;

    await expectRunAfterPause();
  });

  it("breathes the butterfly icon while updating on a phone, without locking the feed", async () => {
    let finishPreview!: (value: null) => void;
    testState.rootStore.settingsPreviewStore.preview.mockReturnValue(
      new Promise((resolve) => {
        finishPreview = resolve;
      }),
    );
    usePhoneWidth();
    vi.useFakeTimers();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await openVarietyView(element);
    changeSlider(slider(element, "Show posts from"), 2);
    await Promise.resolve();
    await passPause();
    await element.updateComplete;

    const status = element.shadowRoot?.querySelector<HTMLElement>(".preview-message");
    const butterfly = status?.querySelector<HTMLImageElement>(".preview-butterfly");

    expect(element.shadowRoot?.querySelector(".preview-viewport")?.getAttribute("aria-busy")).toBe(
      "true",
    );
    expect(status?.textContent.trim()).toBe("Building your new feed…");
    expect(butterfly?.getAttribute("src")).toBe("/assets/slider/butterfly-slider.png");
    expect(butterfly?.getAttribute("aria-hidden")).toBe("true");
    expect(butterfly?.width).toBe(16);
    expect(butterfly?.height).toBe(16);
    expect(settingsPageStyles.cssText).toContain("@keyframes preview-butterfly-breathe");
    expect(settingsPageStyles.cssText).toMatch(
      /\.preview-progress\s*\{[^}]*white-space:\s*nowrap/s,
    );
    expect(settingsPageStyles.cssText).toMatch(
      /\.preview-butterfly\s*\{[^}]*position:\s*absolute/s,
    );
    expect(settingsPageStyles.cssText).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.preview-butterfly\s*\{[^}]*animation:\s*none/s,
    );
    expect(element.shadowRoot?.querySelector(".feed-scroll")?.hasAttribute("inert")).toBe(false);
    expect(element.shadowRoot?.querySelector(".preview-surface")?.hasAttribute("inert")).toBe(
      false,
    );
    // Runs go out one at a time per store: don't leave this one hanging.
    finishPreview(null);
  });

  it("restores preview interaction after an unexpected generation failure", async () => {
    testState.rootStore.settingsPreviewStore.preview.mockRejectedValueOnce(
      new Error("network failed"),
    );
    usePhoneWidth();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    changeSlider(freshness, 2);
    await Promise.resolve();
    await element.updateComplete;

    await vi.waitFor(
      () => {
        expect(element.shadowRoot?.querySelector(".preview-error")?.textContent).toContain(
          "Preview could not be generated",
        );
      },
      { timeout: 3 * SOURCING_PAUSE_MS },
    );
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".preview-announcer")?.textContent.trim()).toBe("");
    expect(element.shadowRoot?.querySelector(".preview-message")?.textContent.trim()).not.toBe(
      "Building your new feed…",
    );
    expect(element.shadowRoot?.querySelector(".preview-surface")?.hasAttribute("inert")).toBe(
      false,
    );
  });

  it("keeps an empty Preview loading through server acceptance", async () => {
    const generated = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/new" }] };
    let finishAcceptance: (() => void) | undefined;
    let finishAnimation: (() => void) | undefined;
    testState.rootStore.settingsPreviewStore.preview.mockResolvedValue(generated);
    testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishAcceptance = () => {
            resolve(generated);
          };
        }),
    );
    usePhoneWidth();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    // Nothing to compare with yet: the hint, and an empty live region.
    expect(element.shadowRoot?.querySelector(".preview-moves-hint")?.textContent).toBe(
      "Change a setting and watch it move.",
    );
    expect(element.shadowRoot?.querySelector(".preview-moves")?.textContent).toBe("");

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    changeSlider(freshness, 2);
    await Promise.resolve();
    await element.updateComplete;

    const feed = element.shadowRoot?.querySelector("settings-feed-preview");
    if (!feed) throw new Error("Settings feed preview was not rendered");
    vi.spyOn(feed, "animateTo").mockImplementation(
      () =>
        new Promise((resolve) => {
          finishAnimation = resolve;
        }),
    );
    const status = () =>
      element.shadowRoot?.querySelector(".preview-message")?.textContent.trim();
    await vi.waitFor(
      () => {
        expect(
          testState.rootStore.settingsPreviewStore.acceptGeneratedPreview,
        ).toHaveBeenCalledTimes(1);
      },
      { timeout: 3 * SOURCING_PAUSE_MS },
    );
    await element.updateComplete;
    await feed.updateComplete;

    expect(status()).toBe("Building your new feed…");
    expect(element.shadowRoot?.querySelector(".preview-surface")?.hasAttribute("inert")).toBe(
      false,
    );
    expect(feed.shadowRoot?.textContent).toContain("Loading your current feed");
    expect(feed.shadowRoot?.textContent).not.toContain("No posts are available");

    finishAcceptance?.();
    await vi.waitFor(() => {
      expect(feed.animateTo).toHaveBeenCalledTimes(1);
    });
    expect(feed.animateTo).toHaveBeenCalledWith(generated.items, []);
    await element.updateComplete;
    // The message holds until the posts land.
    expect(status()).toBe("Building your new feed…");

    finishAnimation?.();
    await vi.waitFor(() => {
      expect(testState.rootStore.settingsPreviewStore.acceptPreview).toHaveBeenCalledTimes(1);
    });
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".preview-viewport")?.getAttribute("aria-busy")).toBe(
      "false",
    );
    // The mocked store has no baseline, so there is still nothing to count.
    expect(element.shadowRoot?.querySelector(".preview-moves")?.textContent).toBe("");
    expect(element.shadowRoot?.querySelector(".preview-moves-hint")).not.toBeNull();
  });

  it("fills in post details once, after acceptPreview, without holding up the run", async () => {
    const store = testState.rootStore.settingsPreviewStore;
    const generated = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/new" }] };
    store.preview.mockResolvedValue(generated);
    store.acceptGeneratedPreview.mockResolvedValue(generated);
    // Never settles: the run must finish anyway.
    store.fillInDetails.mockReturnValue(new Promise(() => undefined));
    vi.useFakeTimers();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await openVarietyView(element);
    changeSlider(slider(element, "Show posts from"), 2);
    await Promise.resolve();
    await element.updateComplete;
    const feed = element.shadowRoot?.querySelector("settings-feed-preview");
    if (!feed) throw new Error("Settings feed preview was not rendered");
    vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);

    await passPause();

    await vi.waitFor(() => {
      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(element.shadowRoot?.querySelector(".preview-viewport")?.getAttribute("aria-busy")).toBe(
        "false",
      );
    });
    expect(store.fillInDetails).toHaveBeenCalledOnce();
    expect(store.acceptPreview.mock.invocationCallOrder[0]).toBeLessThan(
      store.fillInDetails.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("recovers a 409 by synchronizing the captured snapshot and regenerating once", async () => {
    const first = { items: [{ atUri: "at://first" }] };
    const second = { items: [{ atUri: "at://second" }] };
    testState.rootStore.settingsPreviewStore.preview
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    testState.rootStore.settingsPreviewStore.acceptGeneratedPreview
      .mockImplementationOnce(() => {
        testState.rootStore.settingsPreviewStore.acceptanceConflict = true;
        return Promise.resolve(null);
      })
      .mockImplementationOnce(() => {
        testState.rootStore.settingsPreviewStore.acceptanceConflict = false;
        return Promise.resolve(second);
      });
    vi.useFakeTimers();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    changeSlider(freshness, 2);
    await Promise.resolve();
    await element.updateComplete;

    const feed = element.shadowRoot?.querySelector("settings-feed-preview");
    if (!feed) throw new Error("Settings feed preview was not rendered");
    vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);
    await passPause();

    await vi.waitFor(() => {
      expect(testState.rootStore.settingsPreviewStore.acceptPreview).toHaveBeenCalledWith(second);
    });
    expect(testState.rootStore.preferencesStore.syncSnapshot).toHaveBeenCalledOnce();
    expect(testState.rootStore.preferencesStore.syncSnapshot).toHaveBeenCalledWith(
      "your-feed",
      expect.objectContaining({ freshness: 2 }),
    );
    expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenCalledTimes(2);
    expect(testState.rootStore.settingsPreviewStore.acceptGeneratedPreview).toHaveBeenCalledTimes(
      2,
    );
    expect(testState.rootStore.settingsPreviewStore.markPreviewSyncFailure).not.toHaveBeenCalled();
  });

  it("cancels 409 recovery when settings change while the snapshot is synchronizing, then runs once more", async () => {
    let finishSynchronization: (() => void) | undefined;
    testState.rootStore.preferencesStore.syncSnapshot.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finishSynchronization = () => {
          resolve(true);
        };
      }),
    );
    testState.rootStore.settingsPreviewStore.preview.mockResolvedValue({ items: [] });
    testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockImplementationOnce(() => {
      testState.rootStore.settingsPreviewStore.acceptanceConflict = true;
      return Promise.resolve(null);
    });
    vi.useFakeTimers();
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await openVarietyView(element);
    const freshness = slider(element, "Show posts from");
    const changeFreshness = (value: number): void => {
      changeSlider(freshness, value);
    };
    changeFreshness(2);
    await Promise.resolve();
    await element.updateComplete;
    await passPause();

    await vi.waitFor(() => {
      expect(testState.rootStore.preferencesStore.syncSnapshot).toHaveBeenCalledOnce();
    });
    const feed = element.shadowRoot?.querySelector("settings-feed-preview");
    if (!feed) throw new Error("Settings feed preview was not rendered");
    vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);
    changeFreshness(3);
    finishSynchronization?.();
    await passPause();
    await vi.waitFor(() => {
      expect(testState.rootStore.settingsPreviewStore.acceptPreview).toHaveBeenCalledTimes(1);
    });

    // No regeneration for the stale snapshot: one new run, with the new value.
    expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenCalledTimes(2);
    expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenLastCalledWith(
      expect.objectContaining({ freshness: 3 }),
    );
    expect(testState.rootStore.settingsPreviewStore.acceptGeneratedPreview).toHaveBeenCalledTimes(
      2,
    );
    expect(testState.rootStore.settingsPreviewStore.markPreviewSyncFailure).not.toHaveBeenCalled();
  });

  it("keeps preview diagnostics hidden and announces no movement before a preview", async () => {
    testState.rootStore.settingsPreviewStore.baselineRefreshError = "offline";
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(
      element.shadowRoot?.querySelector(
        ".baseline-refresh-error, .preview-warning, .preview-sync-status",
      ),
    ).toBeNull();
    expect(element.shadowRoot?.querySelector(".preview-moves")?.textContent).toBe("");
  });

  it("coalesces lifecycle syncs without starting a repeating timer", async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;
      await Promise.resolve();
      await Promise.resolve();

      const refresh = testState.rootStore.settingsPreviewStore.refreshBaselineIfNew;
      expect(refresh).not.toHaveBeenCalled();

      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new PageTransitionEvent("pageshow"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(refresh).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(refresh).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      const hiddenCalls = refresh.mock.calls.length;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(refresh).toHaveBeenCalledTimes(hiddenCalls);

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(refresh).toHaveBeenCalledTimes(hiddenCalls + 1);
    } finally {
      document.body.replaceChildren();
      if (originalVisibility) {
        Object.defineProperty(document, "visibilityState", originalVisibility);
      } else {
        Reflect.deleteProperty(document, "visibilityState");
      }
      vi.useRealTimers();
    }
  });

  it("runs one trailing lifecycle sync when an event arrives in flight", async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
    let finishFirst: ((value: { status: "unchanged" }) => void) | undefined;
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      testState.rootStore.settingsPreviewStore.refreshBaselineIfNew
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishFirst = resolve;
            }),
        )
        .mockResolvedValue({ status: "unchanged" });
      const element = document.createElement("settings-page");
      document.body.appendChild(element);
      await element.updateComplete;

      window.dispatchEvent(new Event("focus"));
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.settingsPreviewStore.refreshBaselineIfNew).toHaveBeenCalledTimes(
        1,
      );

      window.dispatchEvent(new PageTransitionEvent("pageshow"));
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.settingsPreviewStore.refreshBaselineIfNew).toHaveBeenCalledTimes(
        1,
      );

      finishFirst?.({ status: "unchanged" });
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.settingsPreviewStore.refreshBaselineIfNew).toHaveBeenCalledTimes(
        2,
      );
    } finally {
      document.body.replaceChildren();
      if (originalVisibility) {
        Object.defineProperty(document, "visibilityState", originalVisibility);
      } else {
        Reflect.deleteProperty(document, "visibilityState");
      }
      vi.useRealTimers();
    }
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
    expect(testState.rootStore.preferencesStore.save).not.toHaveBeenCalled();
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

  it("dims the label-row value of the Prompt source while its slider is disabled", async () => {
    const element = await mountSettings();
    const card = slider(element, "Prompt amount").closest(".source-slider-card");
    // happy-dom does not evaluate :has(), so check its two halves: the card
    // holds a disabled slider (no prompt is fitted yet) and has a value to dim.
    expect(card?.querySelector("icon-range-slider[disabled]")).not.toBeNull();
    expect(card?.querySelector(".control-value")).not.toBeNull();
    expect(settingsPageStyles.cssText).toMatch(
      /\.source-slider-card:has\(icon-range-slider\[disabled\]\) \.control-value\s*\{[^}]*opacity:\s*0\.42/,
    );
  });

  it("opens Prompt details with its current weight", async () => {
    testState.values.sourceWeights = mix(0.24, 0.16, 0.2, 0.2, 0.2);
    const element = document.createElement("settings-page");
    document.body.appendChild(element);
    await element.updateComplete;

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('[aria-label="Learn more about Prompt"]')
      ?.click();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "Posts that match a prompt you write",
    );
    expect(element.shadowRoot?.querySelector(".popup-metric-value")?.textContent).toBe("0.20");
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

  describe("Variety & time window screen", () => {
    it("keeps only the row and its Edit button on the main page", async () => {
      const element = await mountSettings();

      const row = element.shadowRoot?.querySelector(".variety-row");
      expect(row?.querySelector(".variety-row-label")?.textContent).toBe("Variety & time window");
      const edit = row?.querySelector<HTMLButtonElement>(".variety-edit-btn");
      expect(edit?.textContent.trim()).toBe("Edit");
      expect(edit?.getAttribute("aria-label")).toBe("Edit Variety & time window");
      expect(edit?.querySelector("wa-icon")?.getAttribute("name")).toBe("chevron-right");
      expect(() => slider(element, "Show posts from")).toThrow();
      expect(element.shadowRoot?.querySelector(".section-variety")).toBeNull();
      expect(element.shadowRoot?.textContent).not.toContain("Diversification");
      expect(element.shadowRoot?.querySelector(".reset-link")).toBeNull();
      expect(element.shadowRoot?.querySelector(".header-row")?.textContent).not.toContain(
        "Defaults",
      );
    });

    it.each([
      [
        "your-feed",
        true,
        ["source-dial-card", "tone-card", "politics-card", "variety-row", "section-features"],
      ],
      ["your-feed", false, ["source-dial-card", "tone-card", "politics-card", "variety-row"]],
      ["best-of-friends", false, ["fixed-source", "tone-card", "politics-card", "variety-row"]],
      ["random", true, ["fixed-source", "variety-row"]],
    ] as const)(
      "lists the main page rows for %s with the team flag %s in one flat order",
      async (feedName, flag, expected) => {
        testState.rootStore.preferencesStore.llmCgEnabled = flag;
        const element = await mountSettings(feedName);

        const wrapper = element.shadowRoot?.querySelector(".diagram-wrapper");
        const order = Array.from(wrapper?.children ?? []).map((child) =>
          Array.from(child.classList).find(
            (name) => !["section", "tune-row", "control-card", "source-card"].includes(name),
          ),
        );
        expect(order).toEqual(expected);
        // No boxes, headings or arrows between the rows.
        expect(wrapper?.querySelector(".section-candidate, .section-ranking")).toBeNull();
        expect(wrapper?.querySelector(".arrow-connector")).toBeNull();
        expect(wrapper?.textContent).not.toMatch(/\bSources\b|\bRanking\b/);
      },
    );

    it("keeps the rows bare: no card behind Source, Tone, Politics or Variety", async () => {
      const element = await mountSettings();

      for (const selector of [
        ".source-dial-card",
        ".tone-card",
        ".politics-card",
        ".variety-row",
      ]) {
        const row = element.shadowRoot?.querySelector(selector);
        expect(row?.classList.contains("tune-row")).toBe(true);
        expect(row?.classList.contains("control-card")).toBe(false);
        expect(row?.parentElement?.classList.contains("diagram-wrapper")).toBe(true);
      }
      const css = settingsPageStyles.cssText;
      // One column, 16px apart.
      expect(css).toMatch(
        /\.diagram-wrapper\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column[^}]*gap:\s*1rem/s,
      );
      // No surface, border or radius on a row.
      for (const rule of [".tune-row", ".variety-row", ".source-dial-card"]) {
        const body = new RegExp(`${rule.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "s").exec(css)?.[1];
        expect(body).toBeDefined();
        expect(body).not.toMatch(/background|border-radius|border:/);
      }
      expect(css).not.toMatch(
        /\.ranking-grid|\.arrow-connector|\.section-candidate|\.section-ranking/,
      );
    });

    it("keeps the 44px tap area on the Edit pill after the row lost its card", () => {
      expect(settingsPageStyles.cssText).toMatch(
        /\.variety-edit-btn::before\s*\{[^}]*height:\s*44px/s,
      );
      expect(settingsPageStyles.cssText).toMatch(
        /\.variety-edit-btn\s*\{[^}]*padding:\s*0\.25rem 0\.75rem[^}]*border:\s*1\.5px solid var\(--color-border-action\)[^}]*border-radius:\s*999px/s,
      );
    });

    it("shows both sections and the three sliders while the preview stays mounted", async () => {
      testState.values.freshness = 2;
      testState.values.authorPenalty = 0.3;
      testState.values.topicPenalty = 0.9;
      const element = await mountSettings();
      const preview = element.shadowRoot?.querySelector("settings-feed-preview");

      await openVarietyView(element);

      expect(element.shadowRoot?.querySelector("settings-feed-preview")).toBe(preview);
      expect(
        Array.from(element.shadowRoot?.querySelectorAll(".section-title") ?? []).map((title) =>
          title.textContent.trim(),
        ),
      ).toEqual(["Time window", "Variety"]);
      expect(slider(element, "Show posts from")).toMatchObject({
        min: 0,
        max: 5,
        step: 1,
        value: 2,
        valueText: "Past 24 hours",
      });
      expect(slider(element, "Same person again")).toMatchObject({
        min: 0,
        max: 1,
        step: 0.1,
        value: 0.7,
        valueText: "Often",
      });
      expect(slider(element, "Same topic again")).toMatchObject({
        min: 0,
        max: 1,
        step: 0.1,
        value: 0.1,
        valueText: "Rarely",
      });
      const view = element.shadowRoot?.querySelector(".variety-view");
      expect(view?.getAttribute("aria-label")).toBe("Variety & time window");
      expect(view?.getAttribute("aria-describedby")).toBe("variety-subtitle");
    });

    it.each([
      ["your-feed", "How far back to look, and how much variety."],
      ["random", "For Random, only the time window applies."],
    ] as const)("shows the %s subtitle", async (feedName, subtitle) => {
      const element = await mountSettings(feedName);
      await openVarietyView(element);

      expect(element.shadowRoot?.querySelector("#variety-subtitle")?.textContent.trim()).toBe(
        subtitle,
      );
    });

    it.each([
      [
        "Show posts from",
        "How far back MySky looks for posts. Only posts in this window can reach your feed.",
      ],
      [
        "Same person again",
        "How often you see posts from the same person close together. Almost never spreads them out the most.",
      ],
      [
        "Same topic again",
        "How often you see posts on the same topic close together. Almost never spreads them out the most.",
      ],
    ])("explains %s in its info dialog", async (label, description) => {
      const element = await mountSettings();
      await openVarietyView(element);

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>(`[aria-label="Learn more about ${label}"]`)
        ?.click();
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector("#settings-popup-title")?.textContent).toBe(label);
      expect(element.shadowRoot?.querySelector(".popup-description")?.textContent).toBe(
        description,
      );
    });

    it("returns on back and moves focus to the back and Edit buttons", async () => {
      const element = await mountSettings();

      await openVarietyView(element);
      const back = element.shadowRoot?.querySelector(".variety-back-btn");
      expect(back?.getAttribute("aria-label")).toBe("Back to settings from Variety & time window");
      expect(element.shadowRoot?.activeElement).toBe(back);

      await closeVarietyView(element);
      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
      expect(element.shadowRoot?.querySelector(".tone-card")).not.toBeNull();
      expect(element.shadowRoot?.activeElement).toBe(
        element.shadowRoot?.querySelector(".variety-edit-btn"),
      );
    });

    it("shows the current time window as words in its info dialog", async () => {
      testState.values.freshness = 3;
      const element = await mountSettings();
      await openVarietyView(element);

      await clickAndSettle(element, '[aria-label="Learn more about Show posts from"]');

      expect(element.shadowRoot?.querySelector(".popup-metric-value")?.textContent).toBe(
        "Past 2 days",
      );
    });

    it("shows static pills with the new labels when penalties are unsupported", async () => {
      testState.rootStore.preferencesStore.supportsControl.mockImplementation(
        (_feedName, control) => control !== "author_penalty" && control !== "topic_penalty",
      );
      const element = await mountSettings();
      await openVarietyView(element);

      expect(
        Array.from(element.shadowRoot?.querySelectorAll(".penalty-pill > span:first-child") ?? [])
          .map((label) => label.textContent),
      ).toEqual(["Same person again", "Same topic again"]);
      expect(element.shadowRoot?.querySelector(".penalty-card")).toBeNull();
    });

    it("updates after a change and keeps value and Undo after going back", async () => {
      const element = await mountSettings();
      await openVarietyView(element);

      changeSlider(slider(element, "Same person again"), 0.2);
      await Promise.resolve();
      await element.updateComplete;
      await expectRunAfterPause();

      await closeVarietyView(element);
      expect(
        element.shadowRoot?.querySelector<HTMLButtonElement>(
          '[aria-label="Undo last settings change"]',
        )?.disabled,
      ).toBe(false);
      await openVarietyView(element);
      expect(slider(element, "Same person again").value).toBe(0.2);
    });

    it("resets a change made on the main page and stays in the view", async () => {
      const element = await mountSettings();
      changeSlider(purposeSlider(element), 0.8);
      await Promise.resolve();
      await element.updateComplete;
      await openVarietyView(element);
      changeSlider(slider(element, "Same topic again"), 0.1);
      await Promise.resolve();
      await element.updateComplete;

      resetLink(element).click();
      await Promise.resolve();
      await element.updateComplete;

      expect(testState.rootStore.preferencesStore.savePatch).toHaveBeenLastCalledWith(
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
      expect(element.shadowRoot?.querySelector(".variety-view")).not.toBeNull();
      expect(slider(element, "Same topic again").value).toBe(0.3);
      expect(resetLink(element).disabled).toBe(true);
      await closeVarietyView(element);
      expect(purposeSlider(element).value).toBe(0.5);
    });

    it("keeps the prompt draft across the view and returns to the main page on a feed switch", async () => {
      const element = await mountSettings();
      const input = element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input");
      if (!input) throw new Error("Prompt input was not rendered");
      input.value = "unsent draft";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await element.updateComplete;

      await openVarietyView(element);
      await closeVarietyView(element);
      expect(element.shadowRoot?.querySelector<HTMLTextAreaElement>(".prompt-input")?.value).toBe(
        "unsent draft",
      );

      await openVarietyView(element);
      element.selectedAlgorithm = "best-of-friends";
      await element.updateComplete;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
      expect(element.shadowRoot?.querySelector(".variety-row")).not.toBeNull();
    });
  });

  describe("help sheet", () => {
    const TONE_INFO = '[aria-label="Learn more about Tone"]';

    function query(element: SettingsElement, selector: string): HTMLElement {
      const found = element.shadowRoot?.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`${selector} was not rendered`);
      return found;
    }

    async function settle(element: SettingsElement): Promise<void> {
      await element.updateComplete;
      await Promise.resolve();
    }

    async function openSheet(element: SettingsElement, selector: string) {
      const trigger = query(element, selector);
      await clickAndSettle(element, selector);
      return { trigger, dialog: query(element, "dialog") as HTMLDialogElement };
    }

    function expectClosedWithFocusOn(element: SettingsElement, trigger: HTMLElement): void {
      expect(element.shadowRoot?.querySelector("dialog")).toBeNull();
      expect(element.shadowRoot?.activeElement).toBe(trigger);
    }

    it("explains Politics", async () => {
      const element = await mountSettings();

      await openSheet(element, '[aria-label="Learn more about Politics"]');

      expect(query(element, ".popup-description").textContent).toBe(
        "Moves political posts down or up in your feed. No change leaves them where they are. Even at Far less politics, an important political post can still appear.",
      );
    });

    it("opens as a labelled modal with focus on Got it", async () => {
      const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
      const element = await mountSettings();

      const { dialog } = await openSheet(element, TONE_INFO);

      expect(showModal).toHaveBeenCalledOnce();
      expect(dialog.open).toBe(true);
      expect(dialog.getAttribute("aria-labelledby")).toBe("settings-popup-title");
      expect(dialog.getAttribute("aria-describedby")).toBe(
        query(element, ".popup-description").id,
      );
      expect(query(element, ".popup-grab").getAttribute("aria-hidden")).toBe("true");
      const confirm = query(element, ".popup-confirm");
      expect(confirm.textContent).toBe("Got it");
      expect(element.shadowRoot?.activeElement).toBe(confirm);
      showModal.mockRestore();
    });

    it("has Got it as its only button, with no ×", async () => {
      const element = await mountSettings();

      const { dialog } = await openSheet(element, TONE_INFO);

      expect(
        Array.from(dialog.querySelectorAll("button")).map((button) => button.textContent),
      ).toEqual(["Got it"]);
      expect(dialog.textContent).not.toContain("×");
    });

    it("closes on Got it and returns focus to the i", async () => {
      const element = await mountSettings();
      const { trigger } = await openSheet(element, TONE_INFO);

      await clickAndSettle(element, ".popup-confirm");

      expectClosedWithFocusOn(element, trigger);
    });

    it("closes on cancel, and a following close event does not focus twice", async () => {
      const element = await mountSettings();
      const { trigger, dialog } = await openSheet(element, TONE_INFO);
      const focus = vi.spyOn(trigger, "focus");

      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      dialog.dispatchEvent(new Event("close"));
      await settle(element);

      expectClosedWithFocusOn(element, trigger);
      expect(focus).toHaveBeenCalledOnce();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    });

    it("closes on a click on the dialog itself and returns focus to the i", async () => {
      const element = await mountSettings();
      const { trigger, dialog } = await openSheet(element, TONE_INFO);

      dialog.click();
      await settle(element);

      expectClosedWithFocusOn(element, trigger);
    });

    it("stays open on a click inside the content", async () => {
      const element = await mountSettings();
      const { dialog } = await openSheet(element, TONE_INFO);

      for (const selector of [".popup-content", ".popup-title", ".popup-description"]) {
        query(element, selector).click();
        await settle(element);
      }

      expect(element.shadowRoot?.querySelector("dialog")).toBe(dialog);
      expect(dialog.open).toBe(true);
    });

    it("returns focus to the Features in progress button", async () => {
      const element = await mountSettings();
      const { trigger } = await openSheet(
        element,
        '[aria-label="Learn more about features in progress"]',
      );

      await clickAndSettle(element, ".popup-confirm");

      expectClosedWithFocusOn(element, trigger);
    });

    it("returns focus to an unsupported-penalty pill", async () => {
      testState.rootStore.preferencesStore.supportsControl.mockImplementation(
        (_feedName, control) => control !== "author_penalty" && control !== "topic_penalty",
      );
      const element = await mountSettings();
      await openVarietyView(element);
      const { trigger } = await openSheet(element, ".penalty-pill");

      await clickAndSettle(element, ".popup-confirm");

      expectClosedWithFocusOn(element, trigger);
    });

    it("closes on a feed switch without returning focus", async () => {
      const element = await mountSettings();
      const { trigger } = await openSheet(element, TONE_INFO);
      const focus = vi.spyOn(trigger, "focus");

      element.selectedAlgorithm = "best-of-friends";
      await element.updateComplete;
      await settle(element);

      expect(element.shadowRoot?.querySelector("dialog")).toBeNull();
      expect(focus).not.toHaveBeenCalled();
    });

    it("is a bottom sheet, and a centred dialog from 1024px", () => {
      expect(settingsPageStyles.cssText).toMatch(
        /\.popup-card\s*\{[^}]*position:\s*fixed;\s*inset:\s*auto 0 0;[^}]*max-width:\s*600px;[^}]*border-radius:\s*26px 26px 0 0/,
      );
      expect(settingsPageStyles.cssText).toMatch(
        /@media \(min-width: 1024px\)\s*\{\s*\.popup-card\s*\{\s*inset:\s*0;\s*width:\s*min\(420px,[^}]*margin:\s*auto;[^}]*border-radius:\s*18px/,
      );
    });
  });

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

  describe("movement line under the preview header", () => {
    const store = testState.rootStore.settingsPreviewStore;
    // Complete enough for the real preview list to draw them.
    const posts = (...names: string[]) =>
      names.map((name) => ({
        atUri: `at://${name}`,
        postUrl: null,
        author: "@author.test",
        displayName: "Author",
        avatarUrl: null,
        createdAt: "",
        content: name,
        mediaLabels: [],
        imageUrls: [],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCard: null,
        generators: [],
        replyCount: 0,
        repostCount: 0,
        likeCount: 0,
      }));
    const ARRIVAL = "Your feed as you last saw it in Bluesky…";
    const CHANGE = "Change a setting and watch it move.";

    beforeEach(() => {
      // Earlier tests may have reset these mocks.
      testState.rootStore.preferencesStore.waitForPendingSaves.mockResolvedValue(true);
    });

    const live = (element: SettingsElement): HTMLElement => {
      const region = element.shadowRoot?.querySelector<HTMLElement>(".preview-moves");
      if (!region) throw new Error("The live region was not rendered");
      return region;
    };
    const hint = (element: SettingsElement): string | undefined =>
      element.shadowRoot?.querySelector(".preview-moves-hint")?.textContent;
    const liveText = (element: SettingsElement): string =>
      live(element).textContent.replace(/\s+/g, " ").trim();
    // What a screen reader is told.
    const announced = (element: SettingsElement): string =>
      (element.shadowRoot?.querySelector(".preview-announcer")?.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim();
    const settleTwice = async (element: SettingsElement): Promise<void> => {
      await element.updateComplete;
      await Promise.resolve();
      await element.updateComplete;
    };

    // One preview run: change a setting, let the pause pass, and let the page
    // accept it. `animation` lets a test hold the run before it finishes.
    async function runPreview(
      element: SettingsElement,
      items: { atUri: string }[],
      animation: Promise<void> = Promise.resolve(),
    ): Promise<void> {
      store.preview.mockResolvedValue({ items });
      store.acceptPreview.mockImplementation((preview: { items: { atUri: string }[] }) => {
        store.lastPreviewRequestId = "generated-preview";
        store.displayedItems = preview.items;
      });
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      vi.spyOn(feed, "animateTo").mockReturnValue(animation);
      await passPause();
    }

    // Each call moves the slider to a value it did not have, so a change is made every time.
    let nextValue = 2;
    async function changeASetting(element: SettingsElement): Promise<void> {
      try {
        slider(element, "Show posts from");
      } catch {
        await openVarietyView(element);
      }
      changeSlider(slider(element, "Show posts from"), nextValue);
      nextValue = nextValue === 2 ? 4 : 2;
      await Promise.resolve();
      await element.updateComplete;
    }

    it("has the live region from the start, empty, beside a visible hint", async () => {
      const element = await mountSettings();
      await settleTwice(element);

      const region = element.shadowRoot?.querySelector(".preview-announcer");
      expect(region?.getAttribute("role")).toBe("status");
      expect(announced(element)).toBe("");
      expect(live(element).hasAttribute("aria-live")).toBe(false);
      expect(live(element).textContent).toBe("");
      expect(hint(element)).toBe(CHANGE);
      expect(element.shadowRoot?.querySelector(".preview-moves-hint")?.hasAttribute("aria-live")).toBe(
        false,
      );
    });

    it.each([
      ["desktop", "H2"],
      ["phone", "H1"],
    ])("is in one header under the title on %s", async (layout, heading) => {
      if (layout === "phone") usePhoneWidth();
      store.baselineItems = posts("a", "b");
      const element = await mountSettings();
      await settleTwice(element);

      const header = element.shadowRoot?.querySelector(".feed-column > .preview-header");
      const title = header?.querySelector(".preview-title");
      expect(title?.tagName).toBe(heading);
      expect(title?.textContent).toBe("Feed Preview");
      expect(title?.nextElementSibling?.classList).toContain("preview-message");
      expect(live(element).closest(".preview-header")).toBe(header);
      // Nothing between the header and the posts.
      expect(header?.nextElementSibling?.classList).toContain("preview-viewport");
    });

    it("shows the arrival text for about 1.1 s, then the change hint", async () => {
      vi.useFakeTimers();
      try {
        store.baselineItems = posts("a", "b");
        const element = await mountSettings();
        await settleTwice(element);
        expect(hint(element)).toBe(ARRIVAL);
        expect(live(element).textContent).toBe("");

        await vi.advanceTimersByTimeAsync(1099);
        await element.updateComplete;
        expect(hint(element)).toBe(ARRIVAL);

        await vi.advanceTimersByTimeAsync(1);
        await element.updateComplete;
        expect(hint(element)).toBe(CHANGE);
        expect(live(element).textContent).toBe("");
        // Neither opening message is announced.
        expect(announced(element)).toBe("");
      } finally {
        vi.useRealTimers();
      }
    });

    it("ends the arrival text at the first change", async () => {
      vi.useFakeTimers();
      try {
        store.baselineItems = posts("a", "b");
        const element = await mountSettings();
        await settleTwice(element);
        expect(hint(element)).toBe(ARRIVAL);

        await changeASetting(element);

        expect(hint(element)).toBeUndefined();
        expect(live(element).textContent).toBe("");
        expect(announced(element)).toBe("Building your new feed…");
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows nothing while the feed to compare with is loading, then starts the arrival", async () => {
      vi.useFakeTimers();
      try {
        store.baselineItems = posts("a", "b");
        store.isLoadingBaseline = true;
        const element = await mountSettings();
        await settleTwice(element);
        expect(hint(element)).toBeUndefined();
        expect(live(element).textContent).toBe("");

        store.isLoadingBaseline = false;
        element.requestUpdate();
        await settleTwice(element);
        expect(hint(element)).toBe(ARRIVAL);
      } finally {
        vi.useRealTimers();
      }
    });

    it("gives the live region text only after the first finished preview", async () => {
      vi.useFakeTimers();
      store.baselineItems = posts("a", "b", "c");
      store.displayedItems = posts("a", "b", "c");
      const element = await mountSettings();
      await changeASetting(element);
      expect(liveText(element)).toBe("");
      expect(announced(element)).toBe("Building your new feed…");

      await runPreview(element, posts("c", "a", "b"));
      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledTimes(1);
      });
      await settleTwice(element);

      expect(liveText(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");
      expect(hint(element)).toBeUndefined();
      expect(announced(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");
      // The visible copy is not read a second time.
      expect(live(element).parentElement?.getAttribute("aria-hidden")).toBe("true");
    });

    it("holds the building message while a run is in progress, then shows the result", async () => {
      vi.useFakeTimers();
      store.baselineItems = posts("a", "b", "c");
      store.displayedItems = posts("a", "b", "c");
      const element = await mountSettings();
      await changeASetting(element);

      // First run: held before it finishes.
      let finishFirst: (() => void) | undefined;
      await runPreview(
        element,
        posts("c", "a", "b"),
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
      );
      await vi.waitFor(() => {
        expect(store.acceptGeneratedPreview).toHaveBeenCalled();
      });
      await element.updateComplete;
      expect(liveText(element)).toBe("");
      expect(announced(element)).toBe("Building your new feed…");
      finishFirst?.();
      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledTimes(1);
      });
      await settleTwice(element);
      expect(liveText(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");

      // Second run: the building message while it is held, then the new result.
      await changeASetting(element);
      let finishSecond: (() => void) | undefined;
      await runPreview(
        element,
        posts("a", "b", "c"),
        new Promise<void>((resolve) => {
          finishSecond = resolve;
        }),
      );
      await vi.waitFor(() => {
        expect(store.acceptGeneratedPreview).toHaveBeenCalledTimes(2);
      });
      await element.updateComplete;
      expect(liveText(element)).toBe("");
      expect(announced(element)).toBe("Building your new feed…");
      finishSecond?.();
      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledTimes(2);
      });
      await settleTwice(element);
      expect(liveText(element)).toBe("Your top 10 posts are the same as before.");
    });

    const names = (count: number): string[] =>
      Array.from({ length: count }, (_, index) => `p${String(index)}`);
    it.each([
      ["only posts leaving", posts(...names(10)), posts(...names(9), "n"), "✕ 1 left."],
      ["up and down", posts("a", "b", "c"), posts("c", "a", "b"), "↑ 1 moved up, ↓ 2 moved down."],
      [
        "all three",
        posts(...names(11)),
        posts("p10", ...names(9)),
        "✕ 1 left, ↑ 1 moved up, ↓ 9 moved down.",
      ],
      ["only down, new post counted nowhere", posts("a", "b"), posts("x", "a", "b"), "↓ 2 moved down."],
    ])("counts %s", async (_name, baseline, displayed, expected) => {
      store.baselineItems = baseline;
      store.displayedItems = displayed;
      store.lastPreviewRequestId = "finished";
      const element = await mountSettings();
      await settleTwice(element);

      expect(liveText(element)).toBe(`Your top 10 posts: ${expected}`);
      expect(hint(element)).toBeUndefined();
      // Each part is kept on one line, and the arrows are not read out.
      const parts = element.shadowRoot?.querySelectorAll(".preview-moves .move-part") ?? [];
      expect(parts.length).toBe(expected.split(",").length);
      expect(
        element.shadowRoot?.querySelectorAll(".preview-moves .glyph[aria-hidden='true']"),
      ).toHaveLength(parts.length);
    });

    it("says the top 10 are the same when nothing in it moved", async () => {
      store.baselineItems = posts("a", "b", "c");
      store.displayedItems = posts("a", "b", "c");
      store.lastPreviewRequestId = "finished";
      const element = await mountSettings();
      await settleTwice(element);

      expect(liveText(element)).toBe("Your top 10 posts are the same as before.");
      expect(hint(element)).toBeUndefined();
    });

    it("keeps the hint and an empty live region when there is no baseline", async () => {
      store.baselineItems = [];
      store.displayedItems = posts("a", "b");
      store.lastPreviewRequestId = "finished";
      const element = await mountSettings();
      await settleTwice(element);

      expect(live(element).textContent).toBe("");
      expect(hint(element)).toBe(CHANGE);
    });

    it("goes back to the hint and an empty live region when a newer feed load resets the preview", async () => {
      vi.useFakeTimers();
      try {
        store.baselineItems = posts("a", "b", "c");
        store.displayedItems = posts("c", "a", "b");
        store.lastPreviewRequestId = "finished";
        const element = await mountSettings();
        await settleTwice(element);
        expect(liveText(element)).not.toBe("");
        await vi.advanceTimersByTimeAsync(1100);
        await element.updateComplete;

        // The store's reset: the newer feed becomes the baseline and the preview is dropped.
        store.baselineItems = posts("c", "a", "b");
        store.lastPreviewRequestId = null;
        element.requestUpdate();
        await settleTwice(element);

        expect(live(element).textContent).toBe("");
        expect(hint(element)).toBe(CHANGE);
      } finally {
        vi.useRealTimers();
      }
    });

    it("passes the baseline to the preview, whose list is not a live region", async () => {
      store.baselineItems = posts("a", "b");
      store.displayedItems = posts("a", "b");
      const element = await mountSettings();
      await settleTwice(element);

      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      expect(feed?.baselineItems).toBe(store.baselineItems);
      expect(feed?.shadowRoot?.querySelector(".feed")?.hasAttribute("aria-live")).toBe(false);
    });
  });

  describe("the settings sheet on phones", () => {
    const toggle = (element: SettingsElement): HTMLButtonElement => {
      const button = element.shadowRoot?.querySelector<HTMLButtonElement>(".settings-toggle");
      if (!button) throw new Error("The settings button was not rendered");
      return button;
    };
    const focusIn = (element: SettingsElement, selector: string): void => {
      element.shadowRoot
        ?.querySelector(selector)
        ?.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    };
    async function mountOnPhone(): Promise<SettingsElement> {
      usePhoneWidth();
      return mountSettings();
    }

    it("starts open, and the header button hides and shows it", async () => {
      const element = await mountOnPhone();
      expect(element.getAttribute("sheet")).toBe("open");
      expect(toggle(element).getAttribute("aria-label")).toBe("Hide settings");
      expect(toggle(element).getAttribute("aria-expanded")).toBe("true");

      toggle(element).click();
      await element.updateComplete;
      expect(element.getAttribute("sheet")).toBe("tucked");
      expect(toggle(element).getAttribute("aria-label")).toBe("Show settings");
      expect(toggle(element).getAttribute("aria-expanded")).toBe("false");

      toggle(element).click();
      await element.updateComplete;
      expect(element.getAttribute("sheet")).toBe("open");
    });

    it("takes the height its handle asks for", async () => {
      const element = await mountOnPhone();
      element.shadowRoot
        ?.querySelector("sheet-handle")
        ?.dispatchEvent(new CustomEvent("sheet-height", { detail: { height: "tall" } }));
      await element.updateComplete;
      expect(element.getAttribute("sheet")).toBe("tall");
    });

    it("comes down from tall when focus moves into the feed, not the header", async () => {
      const element = await mountOnPhone();
      element.sheet = "tall";
      await element.updateComplete;

      focusIn(element, ".hamburger-btn");
      expect(element.sheet).toBe("tall");
      focusIn(element, ".feed-scroll");
      expect(element.sheet).toBe("open");
    });

    it("opens a tucked sheet for a save error", async () => {
      testState.rootStore.preferencesStore.savePatch.mockResolvedValueOnce(false);
      const element = await mountOnPhone();
      await openVarietyView(element);
      const freshness = slider(element, "Show posts from");
      element.sheet = "tucked";
      await element.updateComplete;

      changeSlider(freshness, 2);
      await vi.waitFor(() => {
        expect(element.shadowRoot?.querySelector(".settings-error")).not.toBeNull();
      });
      expect(element.sheet).toBe("open");
    });

    it("opens a tucked sheet for a Your setting link", async () => {
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      const element = await mountOnPhone();
      element.sheet = "tucked";
      await element.updateComplete;

      element.tuneControl = "tone";
      await vi.waitFor(() => {
        expect(element.sheet).toBe("open");
      });
    });

    it("is open again after a feed switch", async () => {
      const element = await mountOnPhone();
      element.sheet = "tucked";
      await element.updateComplete;

      element.selectedAlgorithm = "best-of-friends";
      await element.updateComplete;
      expect(element.sheet).toBe("open");
    });

    it("ends with a Back to Bluesky link that saves nothing", async () => {
      const element = await mountOnPhone();
      const link = element.shadowRoot?.querySelector<HTMLAnchorElement>(".back-to-bluesky");
      expect(link?.target).toBe("_blank");
      expect(link?.href).toMatch(/^https:\/\/bsky\.app\//);
      link?.addEventListener("click", (event) => {
        event.preventDefault();
      });

      link?.click();
      await element.updateComplete;

      expect(testState.rootStore.preferencesStore.savePatch).not.toHaveBeenCalled();
    });

    it("has no handle or settings button at desktop width", async () => {
      const element = await mountSettings();
      expect(element.shadowRoot?.querySelector("sheet-handle, .settings-toggle")).toBeNull();
    });
  });

  describe("Why? screen in the preview", () => {
    const store = testState.rootStore.settingsPreviewStore;
    const originalMatchMedia = window.matchMedia;

    const post = (name: string, rankScore: number | null, isPartial = false) => ({
      atUri: `at://${name}`,
      postUrl: null,
      finalPosition: 1,
      author: "@author.test",
      displayName: `Author ${name}`,
      avatarUrl: null,
      createdAt: "",
      content: name,
      mediaLabels: [],
      imageUrls: [],
      videoUrl: null,
      videoThumbnailUrl: null,
      linkCard: null,
      generators: [{ name: "followed_users", score: 0.5 }],
      rankPosition: 1,
      rankScore,
      afterRankPosition: 1,
      modelScores: [],
      diversification: null,
      replyCount: 0,
      repostCount: 0,
      likeCount: 0,
      isPartial,
    });
    const DIAGNOSTICS = [{ name: "followed_users", weight: 0.4 }];

    function viewport(desktop: boolean): void {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("min-width") ? desktop : !desktop,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
    async function settle(element: SettingsElement): Promise<void> {
      for (let turn = 0; turn < 4; turn++) {
        await Promise.resolve();
        await element.updateComplete;
      }
    }
    async function mountWithPosts(
      desktop = true,
      items = [post("a", 0.9), post("b", 0.5), post("c", 0.7)],
    ): Promise<SettingsElement> {
      viewport(desktop);
      store.baselineItems = items;
      store.displayedItems = items;
      store.displayedGeneratorDiagnostics = DIAGNOSTICS;
      const element = await mountSettings();
      await settle(element);
      return element;
    }
    const feedOf = (element: SettingsElement) => {
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      return feed;
    };
    const whyOf = (element: SettingsElement) =>
      element.shadowRoot?.querySelector("why-this-post") ?? null;
    async function openWhy(element: SettingsElement, name: string): Promise<void> {
      feedOf(element).dispatchEvent(
        new CustomEvent("open-why", {
          detail: { uri: `at://${name}` },
          bubbles: true,
          composed: true,
        }),
      );
      await settle(element);
    }
    function whyEvent(element: SettingsElement, name: string, detail?: unknown): void {
      whyOf(element)?.dispatchEvent(
        new CustomEvent(name, { detail, bubbles: true, composed: true }),
      );
    }
    function watchFocus(): () => (string | null)[] {
      const proto = (customElements.get("icon-range-slider") as typeof IconRangeSlider).prototype;
      const spy = vi.spyOn(proto, "focus").mockImplementation(() => undefined);
      return () => spy.mock.contexts.map((context) => (context as IconRangeSlider).ariaLabel);
    }

    beforeEach(() => {
      // Earlier tests may have reset this mock.
      testState.rootStore.preferencesStore.waitForPendingSaves.mockResolvedValue(true);
    });

    afterEach(() => {
      window.matchMedia = originalMatchMedia;
      vi.restoreAllMocks();
    });

    it("shows the screen for the tapped post with the page's inputs", async () => {
      testState.rootStore.preferencesStore.supportsControl.mockReturnValue(true);
      const element = await mountWithPosts();
      expect(whyOf(element)).toBeNull();

      await openWhy(element, "b");

      const why = whyOf(element);
      expect(why?.item?.atUri).toBe("at://b");
      expect(why?.topRankScore).toBe(0.9);
      expect(why?.generatorDiagnostics).toBe(store.displayedGeneratorDiagnostics);
      expect(why?.algorithmId).toBe("your-feed");
      expect(why?.preferences).toBe(testState.values);
      expect(why?.supportsPolitics).toBe(true);
    });

    it("starts at the top with focus on its back button", async () => {
      const element = await mountWithPosts();
      await openWhy(element, "a");

      const layer = element.shadowRoot?.querySelector<HTMLElement>(".why-layer");
      expect(layer?.scrollTop).toBe(0);
      expect(whyOf(element)?.shadowRoot?.activeElement?.classList.contains("back-btn")).toBe(true);
    });

    it("covers only the post list on desktop and keeps it mounted", async () => {
      const element = await mountWithPosts(true);
      await openWhy(element, "a");

      expect(element.shadowRoot?.querySelector(".feed-scroll")?.hasAttribute("inert")).toBe(true);
      expect(element.shadowRoot?.querySelector(".preview-header")?.hasAttribute("inert")).toBe(
        false,
      );
      expect(feedOf(element).shadowRoot?.querySelectorAll(".card").length).toBe(3);
    });

    it("covers the whole screen on a phone, header and line included", async () => {
      const element = await mountWithPosts(false);
      await openWhy(element, "a");

      for (const selector of [".feed-scroll", ".preview-header"]) {
        expect(element.shadowRoot?.querySelector(selector)?.hasAttribute("inert")).toBe(true);
      }
      expect(
        element.shadowRoot?.querySelector(".preview-moves")?.closest(".preview-header"),
      ).not.toBeNull();
    });

    it("closes on Back and focuses the same post's Why? button", async () => {
      const element = await mountWithPosts();
      await openWhy(element, "b");

      whyEvent(element, "back");
      await settle(element);

      expect(whyOf(element)).toBeNull();
      expect(element.shadowRoot?.querySelector(".feed-scroll")?.hasAttribute("inert")).toBe(false);
      const focused = feedOf(element).shadowRoot?.activeElement;
      expect(focused?.classList.contains("why-btn")).toBe(true);
      expect(focused?.closest<HTMLElement>("[data-uri]")?.dataset["uri"]).toBe("at://b");
    });

    it.each([
      ["source", "Source"],
      ["tone", "Tone"],
      ["politics", "Politics multiplier"],
    ] as const)(
      "%s: on desktop the screen stays open and the slider gets focus",
      async (control, name) => {
        const focused = watchFocus();
        vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
        const element = await mountWithPosts(true);
        await openWhy(element, "a");

        whyEvent(element, "open-setting", { control });
        await settle(element);

        expect(focused()).toEqual([name]);
        expect(whyOf(element)).not.toBeNull();
      },
    );

    it.each([
      ["author", "Same person again"],
      ["topic", "Same topic again"],
    ] as const)(
      "%s: opens Variety, the screen stays open on desktop",
      async (control, name) => {
        const focused = watchFocus();
        vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
        const element = await mountWithPosts(true);
        await openWhy(element, "a");

        whyEvent(element, "open-setting", { control });
        await settle(element);

        expect(element.shadowRoot?.querySelector(".variety-view")).not.toBeNull();
        expect(focused()).toEqual([name]);
        expect(whyOf(element)).not.toBeNull();
      },
    );

    it.each([
      ["source", "Source"],
      ["tone", "Tone"],
      ["politics", "Politics multiplier"],
    ] as const)("%s: closes the Variety view first, then focuses the slider", async (control, name) => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      const element = await mountWithPosts(true);
      await openVarietyView(element);
      await openWhy(element, "a");

      whyEvent(element, "open-setting", { control });
      await settle(element);

      expect(element.shadowRoot?.querySelector(".variety-view")).toBeNull();
      expect(focused()).toEqual([name]);
    });

    it.each([
      ["source", "Source"],
      ["tone", "Tone"],
      ["politics", "Politics multiplier"],
    ] as const)("%s: closes the Sources view first, then focuses the slider", async (control, name) => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      const element = await mountWithPosts(true);
      await openSourcesView(element);
      await openWhy(element, "a");

      whyEvent(element, "open-setting", { control });
      await settle(element);

      expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
      expect(focused()).toEqual([name]);
    });

    it.each(["author", "topic"] as const)(
      "%s: closes the Sources view, then opens Variety",
      async (control) => {
        const focused = watchFocus();
        vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
        const element = await mountWithPosts(true);
        await openSourcesView(element);
        await openWhy(element, "a");

        whyEvent(element, "open-setting", { control });
        await settle(element);

        expect(element.shadowRoot?.querySelector(".sources-view")).toBeNull();
        expect(element.shadowRoot?.querySelector(".variety-view")).not.toBeNull();
        expect(focused()).toEqual([control === "author" ? "Same person again" : "Same topic again"]);
      },
    );

    it("closes the screen on a phone before focusing the control", async () => {
      const focused = watchFocus();
      vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
      const element = await mountWithPosts(false);
      await openWhy(element, "a");
      expect(whyOf(element)).not.toBeNull();

      whyEvent(element, "open-setting", { control: "tone" });
      await settle(element);

      expect(whyOf(element)).toBeNull();
      expect(focused()).toEqual(["Tone"]);
    });

    // A desktop update whose result is `next`. The test decides how the
    // movement ends; the store shows the list once it takes it.
    async function mountWithUpdate(
      next: ReturnType<typeof post>[],
      movement: () => Promise<void> = () => Promise.resolve(),
    ) {
      vi.useFakeTimers();
      const element = await mountWithPosts(true);
      await openVarietyView(element);
      store.preview.mockResolvedValueOnce({ items: next });
      store.acceptPreview.mockImplementationOnce(() => {
        store.displayedItems = next;
        element.requestUpdate();
      });
      const animateTo = vi.spyOn(feedOf(element), "animateTo").mockImplementation(movement);
      changeSlider(slider(element, "Show posts from"), 2);
      await settle(element);
      return { element, animateTo };
    }
    const viewportOf = (element: SettingsElement) =>
      element.shadowRoot?.querySelector(".preview-viewport");
    const statusOf = (element: SettingsElement) =>
      element.shadowRoot?.querySelector(".preview-message")?.textContent.trim();

    it("stays open through an update, which skips the movement", async () => {
      const next = [post("c", 0.8), post("b", 0.6)];
      const { element, animateTo } = await mountWithUpdate(next);
      await openWhy(element, "b");

      await passPause();
      await settle(element);

      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(animateTo).not.toHaveBeenCalled();
      expect(whyOf(element)?.item).toBe(next[1]);
      expect(statusOf(element)).not.toBe("Building your new feed…");
      expect(viewportOf(element)?.getAttribute("aria-busy")).toBe("false");
    });

    it("closes when an update takes its post off the list", async () => {
      const { element } = await mountWithUpdate([post("a", 0.9), post("c", 0.7)]);
      await openWhy(element, "b");

      await passPause();
      await settle(element);

      expect(whyOf(element)).toBeNull();
    });

    it("finishes a movement it is opened during", async () => {
      const next = [post("c", 0.8), post("b", 0.6)];
      const { element } = await mountWithUpdate(next, () => new Promise(() => undefined));
      await passPause();
      await settle(element);
      store.fillInDetails.mockClear();
      store.refreshBaselineIfNew.mockClear();
      // A feed check that has to wait for the movement to end.
      window.dispatchEvent(new Event("focus"));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.acceptPreview).not.toHaveBeenCalled();
      expect(store.refreshBaselineIfNew).not.toHaveBeenCalled();

      await openWhy(element, "b");
      await vi.advanceTimersByTimeAsync(0);

      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(whyOf(element)?.item).toBe(next[1]);
      expect(store.fillInDetails).toHaveBeenCalledOnce();
      expect(store.refreshBaselineIfNew).toHaveBeenCalledOnce();
      expect(viewportOf(element)?.getAttribute("aria-busy")).toBe("false");
      expect(statusOf(element)).not.toBe("Building your new feed…");
    });

    it("does not open when the finished movement took the post away", async () => {
      const next = [post("a", 0.9), post("c", 0.7)];
      const { element } = await mountWithUpdate(next, () => new Promise(() => undefined));
      await passPause();
      await settle(element);

      await openWhy(element, "b");

      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(whyOf(element)).toBeNull();
    });

    it("keeps the scroll position and never locks the feed on desktop", async () => {
      let finish: () => void = () => undefined;
      const { element, animateTo } = await mountWithUpdate(
        [post("c", 0.8), post("b", 0.6)],
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      const scroller = element.shadowRoot?.querySelector<HTMLElement>(".feed-scroll");
      if (!scroller) throw new Error("The feed scroller was not rendered");
      scroller.scrollTop = 120;
      await passPause();
      await settle(element);

      expect(animateTo).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything());
      expect(viewportOf(element)?.getAttribute("aria-busy")).toBe("true");
      expect(viewportOf(element)?.classList).not.toContain("is-busy");
      expect(scroller.hasAttribute("inert")).toBe(false);
      expect(element.shadowRoot?.querySelector(".preview-surface")?.hasAttribute("inert")).toBe(
        false,
      );
      finish();
      await settle(element);
      expect(scroller.scrollTop).toBe(120);
    });

    it("stays open through a run on a phone", async () => {
      vi.useFakeTimers();
      const element = await mountWithPosts(false);
      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await settle(element);
      store.preview.mockResolvedValueOnce({ items: store.displayedItems });
      await openWhy(element, "b");

      await passPause();
      await settle(element);

      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(whyOf(element)?.item?.atUri).toBe("at://b");
    });

    it("closes when the feed is switched", async () => {
      const element = await mountWithPosts(true);
      await openWhy(element, "a");

      element.selectedAlgorithm = "best-of-friends";
      await settle(element);

      expect(whyOf(element)).toBeNull();
    });

    it("closes when the post is gone, moving focus from the screen to the first Why? button", async () => {
      const element = await mountWithPosts(true);
      await openWhy(element, "b");
      expect(whyOf(element)?.shadowRoot?.activeElement?.classList.contains("back-btn")).toBe(true);

      store.displayedItems = [post("a", 0.9), post("c", 0.7)];
      element.requestUpdate();
      await settle(element);

      expect(whyOf(element)).toBeNull();
      const focused = feedOf(element).shadowRoot?.activeElement;
      expect(focused?.closest<HTMLElement>("[data-uri]")?.dataset["uri"]).toBe("at://a");
      expect(focused?.classList.contains("why-btn")).toBe(true);
    });

    it("closes quietly when the post is gone and focus was elsewhere", async () => {
      const element = await mountWithPosts(true);
      await openWhy(element, "b");
      const focusWhy = vi.spyOn(feedOf(element), "focusWhyButton");
      // Focus leaves the screen (a click elsewhere).
      whyOf(element)?.parentElement?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

      store.displayedItems = [post("a", 0.9)];
      element.requestUpdate();
      await settle(element);

      expect(whyOf(element)).toBeNull();
      expect(focusWhy).not.toHaveBeenCalled();
    });

    it("opens a partial post without errors", async () => {
      const element = await mountWithPosts(true, [post("a", 0.9), post("p", null, true)]);

      await openWhy(element, "p");

      expect(whyOf(element)?.item?.isPartial).toBe(true);
      expect(whyOf(element)?.shadowRoot?.querySelector(".back-btn")).not.toBeNull();
    });
  });

  describe("one preview run at a time", () => {
    const store = testState.rootStore.settingsPreviewStore;
    const preferences = testState.rootStore.preferencesStore;
    const generated = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/new" }] };

    function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
      let resolve: (value: T) => void = () => undefined;
      const promise = new Promise<T>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    }

    // Lets every step the run can take without outside help happen.
    const drain = async (): Promise<void> => {
      await vi.advanceTimersByTimeAsync(0);
    };

    beforeEach(() => {
      vi.useFakeTimers();
      preferences.waitForPendingSaves.mockResolvedValue(true);
    });

    async function startRun(
      animate = () => Promise.resolve(),
    ): Promise<SettingsElement> {
      const element = await mountSettings();
      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      vi.spyOn(feed, "animateTo").mockImplementation(animate);
      await passPause();
      return element;
    }

    it("accepts nothing when left while the preview is generating", async () => {
      const generation = deferred<typeof generated>();
      store.preview.mockReturnValue(generation.promise);
      const element = await startRun();
      expect(store.preview).toHaveBeenCalledOnce();

      element.remove();
      generation.resolve(generated);
      await drain();

      expect(store.acceptGeneratedPreview).not.toHaveBeenCalled();
      expect(store.acceptPreview).not.toHaveBeenCalled();
      expect(store.preview).toHaveBeenCalledOnce();
    });

    it("saves nothing when left while an accept that conflicts is in flight", async () => {
      const acceptance = deferred<null>();
      store.preview.mockResolvedValue(generated);
      store.acceptGeneratedPreview.mockReturnValue(acceptance.promise);
      const element = await startRun();
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();

      element.remove();
      store.acceptanceConflict = true;
      acceptance.resolve(null);
      await drain();

      expect(preferences.syncSnapshot).not.toHaveBeenCalled();
      expect(store.preview).toHaveBeenCalledOnce();
      expect(store.acceptPreview).not.toHaveBeenCalled();
    });

    it("takes the accepted list at once when left during the movement", async () => {
      store.preview.mockResolvedValue(generated);
      const movement = deferred<undefined>();
      const element = await startRun(() => movement.promise);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
      expect(store.acceptPreview).not.toHaveBeenCalled();

      element.remove();

      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
      movement.resolve(undefined);
      await drain();
      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(store.preview).toHaveBeenCalledOnce();
    });

    const older = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/older" }] };

    const feedOf = (element: SettingsElement) => {
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      return feed;
    };
    const barText = (element: SettingsElement): string[] =>
      [...(element.shadowRoot?.querySelectorAll(".preview-error span") ?? [])].map(
        (span) => span.textContent,
      );
    const click = (element: SettingsElement, selector: string): void => {
      element.shadowRoot?.querySelector<HTMLButtonElement>(selector)?.click();
    };
    async function change(element: SettingsElement, value = 3): Promise<void> {
      changeSlider(slider(element, "Show posts from"), value);
      await passPause();
    }
    async function atPhoneWidth(run: () => Promise<void>): Promise<void> {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      try {
        await run();
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    }

    // What every change ends with: one accept of the newest settings, and
    // only that result shown.
    function expectOnlyNewestShown(element: SettingsElement): void {
      expect(store.preview).toHaveBeenLastCalledWith(expect.objectContaining({ freshness: 3 }));
      expect(feedOf(element).animateTo).toHaveBeenCalledExactlyOnceWith(generated.items, []);
      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
    }

    it("runs once, with the newest settings, after a change during the save", async () => {
      const save = deferred<boolean>();
      preferences.waitForPendingSaves.mockReturnValueOnce(save.promise);
      store.preview.mockResolvedValue(generated);
      const element = await startRun();

      await change(element);
      save.resolve(true);
      await drain();

      expect(store.preview).toHaveBeenCalledOnce();
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
      expectOnlyNewestShown(element);
    });

    it("accepts only the newest result after a change during generation", async () => {
      const generation = deferred<typeof older>();
      store.preview.mockReturnValueOnce(generation.promise).mockResolvedValue(generated);
      const element = await startRun();

      await change(element);
      expect(store.abandonRun).toHaveBeenCalled();
      // One request run at a time.
      expect(store.preview).toHaveBeenCalledOnce();
      generation.resolve(older);
      await drain();

      expect(store.preview).toHaveBeenCalledTimes(2);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledExactlyOnceWith(
        generated,
        expect.objectContaining({ freshness: 3 }),
      );
      expectOnlyNewestShown(element);
    });

    it("runs again after a change during the accept, without showing the old result", async () => {
      const acceptance = deferred<typeof older>();
      store.preview.mockResolvedValueOnce(older).mockResolvedValue(generated);
      store.acceptGeneratedPreview.mockReturnValueOnce(acceptance.promise);
      const element = await startRun();

      await change(element);
      acceptance.resolve(older);
      await drain();

      expect(store.acceptGeneratedPreview).toHaveBeenCalledTimes(2);
      expect(store.acceptGeneratedPreview).toHaveBeenLastCalledWith(
        generated,
        expect.objectContaining({ freshness: 3 }),
      );
      expectOnlyNewestShown(element);
    });

    it("fetches without waiting for a movement a change interrupts, and commits first", async () => {
      store.preview.mockResolvedValueOnce(older).mockResolvedValueOnce(generated);
      const firstMovement = deferred<undefined>();
      const animate = vi
        .fn<() => Promise<undefined>>()
        .mockReturnValueOnce(firstMovement.promise)
        .mockResolvedValue(undefined);
      const element = await startRun(animate);
      expect(store.acceptPreview).not.toHaveBeenCalled();

      await change(element);

      expect(store.acceptGeneratedPreview).toHaveBeenCalledTimes(2);
      expect(store.acceptPreview.mock.calls).toEqual([[older], [generated]]);
      expect(store.acceptPreview.mock.invocationCallOrder[0]).toBeLessThan(
        animate.mock.invocationCallOrder[1] ?? 0,
      );
      // The superseded movement ending changes nothing.
      firstMovement.resolve(undefined);
      await drain();
      expect(store.acceptPreview).toHaveBeenCalledTimes(2);
    });

    it("commits the moving list before a newer run shows its failure", async () => {
      store.preview
        .mockResolvedValueOnce(older)
        .mockRejectedValueOnce(new Error("network failed"));
      const element = await startRun(() => new Promise(() => undefined));

      await change(element);

      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(older, { keepError: true });
      expect(barText(element)).toEqual(["Preview could not be generated. Please try again."]);
    });

    it("shows no error for a preview request that fails once stale", async () => {
      let failRequest: (error: Error) => void = () => undefined;
      const newer = deferred<typeof generated>();
      store.preview
        .mockReturnValueOnce(
          new Promise((_resolve, reject) => {
            failRequest = reject;
          }),
        )
        .mockReturnValueOnce(newer.promise);
      const element = await startRun();

      await change(element);
      failRequest(new Error("network failed"));
      await drain();

      // The newer run is still fetching.
      expect(store.preview).toHaveBeenCalledTimes(2);
      expect(barText(element)).toEqual([]);
      newer.resolve(generated);
      await drain();
      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
    });

    it("shows no error for a save that fails once stale", async () => {
      const save = deferred<boolean>();
      const newer = deferred<typeof generated>();
      preferences.waitForPendingSaves.mockReturnValueOnce(save.promise);
      store.preview.mockReturnValueOnce(newer.promise);
      const element = await startRun();

      await change(element);
      save.resolve(false);
      await drain();

      expect(store.preview).toHaveBeenCalledOnce();
      expect(barText(element)).toEqual([]);
      newer.resolve(generated);
      await drain();
      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
    });

    it("runs again by itself below 1024 px after a change during generation", async () => {
      await atPhoneWidth(async () => {
        const generation = deferred<typeof older>();
        store.preview.mockReturnValueOnce(generation.promise);
        store.preview.mockResolvedValue(generated);
        const element = await mountSettings();
        await openVarietyView(element);
        vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
        await change(element, 2);

        await change(element);
        generation.resolve(older);
        await drain();

        expect(store.preview).toHaveBeenCalledTimes(2);
        expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
      });
    });

    it("runs after a block check retry that a change overlaps", async () => {
      const blockRetry = deferred<undefined>();
      store.displayedFilteringCounts = { blockCheckUnavailableCount: 1 };
      store.retryBlockCheck.mockReturnValue(blockRetry.promise);
      store.preview.mockResolvedValue(generated);
      const element = await mountSettings();
      await openVarietyView(element);
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
      click(element, ".preview-error button");
      await drain();

      await change(element);
      expect(store.preview).not.toHaveBeenCalled();
      blockRetry.resolve(undefined);
      await drain();

      expectOnlyNewestShown(element);
    });

    it("runs a stale Retry again, though its change was rolled back", async () => {
      store.error = "earlier failure";
      const generation = deferred<typeof older>();
      store.preview.mockReturnValueOnce(generation.promise).mockResolvedValue(generated);
      const element = await mountSettings();
      await openVarietyView(element);
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
      click(element, ".preview-error button");
      await drain();
      preferences.savePatch.mockResolvedValue(false);

      await change(element);
      generation.resolve(older);
      await drain();

      expect(store.preview).toHaveBeenCalledTimes(2);
      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
    });

    it("forces a run when Retry follows a failed reorder", async () => {
      store.baselineGeneratedAt = null;
      store.preview.mockResolvedValue(generated);
      const animate = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new Error("animation failed"))
        .mockResolvedValue(undefined);
      const element = await startRun(animate);
      expect(barText(element)).toEqual(["Preview could not be reordered. Please try again."]);

      click(element, ".preview-error button");
      await drain();

      expect(store.preview).toHaveBeenCalledTimes(2);
      expect(barText(element)).toEqual([]);
    });

    it.each(["a change", "Retry"])(
      "makes a run from %s on a new page wait for the old page's request",
      async (trigger) => {
        const generation = deferred<typeof older>();
        store.preview.mockReturnValueOnce(generation.promise).mockResolvedValue(generated);
        const first = await startRun();
        first.remove();
        if (trigger === "Retry") store.error = "earlier failure";
        const element = await mountSettings();
        await openVarietyView(element);
        vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
        if (trigger === "a change") {
          await change(element);
        } else {
          click(element, ".preview-error button");
        }
        await drain();
        expect(store.preview).toHaveBeenCalledOnce();

        generation.resolve(older);
        await drain();

        expect(store.preview).toHaveBeenCalledTimes(2);
        expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
      },
    );

    it("takes a list accepted after leaving before a newer run's list", async () => {
      const acceptance = deferred<typeof older>();
      store.preview.mockResolvedValueOnce(older).mockResolvedValue(generated);
      store.acceptGeneratedPreview.mockReturnValueOnce(acceptance.promise);
      const first = await startRun();
      first.remove();
      const element = await mountSettings();
      await openVarietyView(element);
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
      await change(element);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();

      acceptance.resolve(older);
      await drain();

      expect(store.acceptPreview.mock.calls).toEqual([[older], [generated]]);
      expect(element.isConnected).toBe(true);
    });

    it("does not take a list MySky was never asked to accept", async () => {
      const unchecked = { ...generated, filteringCounts: { blockCheckUnavailableCount: 1 } };
      store.preview.mockResolvedValue(unchecked);
      const element = await startRun(() => new Promise(() => undefined));

      element.remove();

      expect(store.acceptPreview).not.toHaveBeenCalled();
    });
  });

  describe("Retry after a failed preview", () => {
    const store = testState.rootStore.settingsPreviewStore;
    const preferences = testState.rootStore.preferencesStore;
    const generated = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/new" }] };
    const BLOCK_WARNING = "Some posts may be missing";

    beforeEach(() => {
      vi.useFakeTimers();
      preferences.waitForPendingSaves.mockResolvedValue(true);
      store.preview.mockImplementation(() => {
        store.error = null;
        return Promise.resolve(generated);
      });
    });

    const bars = (element: SettingsElement): HTMLElement[] => [
      ...(element.shadowRoot?.querySelectorAll<HTMLElement>(".preview-error") ?? []),
    ];
    const barText = (element: SettingsElement): string[] =>
      bars(element).map((bar) => bar.querySelector("span")?.textContent ?? "");
    const retry = (element: SettingsElement): void => {
      bars(element)[0]?.querySelector("button")?.click();
    };
    const feedOf = (element: SettingsElement) => {
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      return feed;
    };

    // Mounts, changes a setting, and lets the pause start the run.
    async function runOnce(animate = () => Promise.resolve()): Promise<SettingsElement> {
      const element = await mountSettings();
      await openVarietyView(element);
      changeSlider(slider(element, "Show posts from"), 2);
      await Promise.resolve();
      await element.updateComplete;
      vi.spyOn(feedOf(element), "animateTo").mockImplementation(animate);
      await passPause();
      return element;
    }

    async function expectFailureThenRecovery(
      element: SettingsElement,
      message: string,
    ): Promise<void> {
      await vi.waitFor(() => {
        expect(barText(element)).toEqual([message]);
        expect(bars(element)[0]?.querySelector("button")?.disabled).toBe(false);
      });
      // The list is empty: the message is shown and announced by the bar only.
      await feedOf(element).updateComplete;
      expect(feedOf(element).shadowRoot?.querySelector('[role="alert"]')).toBeNull();
      expect(element.shadowRoot?.querySelector(".settings-error")).toBeNull();

      retry(element);

      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledWith(generated);
      });
      await element.updateComplete;
      expect(bars(element)).toHaveLength(0);
    }

    it("retries a preview the store could not generate", async () => {
      store.preview.mockImplementationOnce(() => {
        store.error = "preview unavailable";
        return Promise.resolve(null);
      });

      await expectFailureThenRecovery(await runOnce(), "preview unavailable");
    });

    it("retries a preview whose generation threw", async () => {
      store.preview.mockRejectedValueOnce(new Error("network failed"));

      await expectFailureThenRecovery(
        await runOnce(),
        "Preview could not be generated. Please try again.",
      );
    });

    it("retries a preview that could not be accepted", async () => {
      store.acceptGeneratedPreview.mockImplementationOnce(() => {
        store.error = "accept failed";
        return Promise.resolve(null);
      });

      await expectFailureThenRecovery(await runOnce(), "accept failed");
    });

    it("retries a preview whose acceptance threw", async () => {
      store.acceptGeneratedPreview.mockRejectedValueOnce(new Error("accept threw"));

      await expectFailureThenRecovery(
        await runOnce(),
        "Preview could not be synchronized with MySky. Please try again.",
      );
    });

    it("retries after the settings could not be synchronized", async () => {
      store.acceptGeneratedPreview.mockImplementationOnce(() => {
        store.acceptanceConflict = true;
        return Promise.resolve(null);
      });
      preferences.syncSnapshot.mockResolvedValue(false);
      store.markPreviewSyncFailure.mockImplementation(() => {
        store.acceptanceConflict = false;
        store.error = "not synchronized";
      });

      await expectFailureThenRecovery(await runOnce(), "not synchronized");
    });

    it("retries a preview that could not be reordered", async () => {
      const animate = vi
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined)
        .mockRejectedValueOnce(new Error("animation failed"));

      await expectFailureThenRecovery(
        await runOnce(animate),
        "Preview could not be reordered. Please try again.",
      );
    });

    it("forces a run when no change is waiting", async () => {
      // A failure the store kept from an earlier visit.
      store.error = "earlier failure";
      const element = await mountSettings();
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);

      await expectFailureThenRecovery(element, "earlier failure");
    });

    it("loads the opening feed again, without sending a preview", async () => {
      store.baselineGeneratedAt = null;
      store.error = "Could not load the current feed";
      const element = await mountSettings();
      expect(barText(element)).toEqual(["Could not load the current feed"]);
      store.activateFeed.mockClear();

      retry(element);

      await vi.waitFor(() => {
        expect(store.activateFeed).toHaveBeenCalledExactlyOnceWith("your-feed");
      });
      expect(store.preview).not.toHaveBeenCalled();
      expect(store.acceptGeneratedPreview).not.toHaveBeenCalled();
    });

    const SAVE_FAILED = "Settings could not be saved, so Preview was not updated.";

    it.each([
      ["desktop", false],
      ["phone", true],
    ])("retries after a save failed, at %s width", async (_name, phone) => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width") ? phone : query.includes("min-width") && !phone,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      try {
        preferences.waitForPendingSaves.mockResolvedValueOnce(false);

        const element = await runOnce();

        await vi.waitFor(() => {
          expect(barText(element)).toEqual([SAVE_FAILED]);
        });
        expect(element.shadowRoot?.querySelector(".settings-error")).toBeNull();
        expect(store.preview).not.toHaveBeenCalled();
        // The values in effect by the time of the Retry, not those of the failed run.
        testState.values.freshness = 4;

        retry(element);

        await vi.waitFor(() => {
          expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
        });
        expect(store.preview).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ freshness: 4 }),
        );
        await element.updateComplete;
        expect(bars(element)).toHaveLength(0);
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });

    it("clears the old message when Retry loads the opening feed again", async () => {
      store.baselineGeneratedAt = null;
      let finishSave: ((succeeded: boolean) => void) | undefined;
      preferences.savePatch.mockReturnValue(
        new Promise<boolean>((resolve) => {
          finishSave = resolve;
        }),
      );
      preferences.waitForPendingSaves.mockResolvedValueOnce(false);
      const element = await runOnce();
      await vi.waitFor(() => {
        expect(barText(element)).toEqual([SAVE_FAILED]);
      });
      // The rejected change is rolled back, so nothing is waiting any more.
      finishSave?.(false);
      await Promise.resolve();
      await element.updateComplete;
      store.activateFeed.mockClear();

      retry(element);

      await vi.waitFor(() => {
        expect(bars(element)).toHaveLength(0);
      });
      expect(store.activateFeed).toHaveBeenCalledExactlyOnceWith("your-feed");
      expect(store.preview).not.toHaveBeenCalled();
    });

    it.each([
      ["failed run", null],
      ["block check", { blockCheckUnavailableCount: 1 }],
    ])("disables Retry for a %s while the prompt is busy", async (_name, counts) => {
      store.displayedFilteringCounts = counts;
      store.error = counts ? null : "preview unavailable";
      preferences.isRemovingLlmPrompt = true;
      try {
        const element = await mountSettings();

        expect(bars(element)).toHaveLength(1);
        expect(bars(element)[0]?.querySelector("button")?.disabled).toBe(true);
      } finally {
        preferences.isRemovingLlmPrompt = false;
      }
    });

    it("says nothing about an empty list while the error shows", async () => {
      store.error = "preview unavailable";

      const element = await mountSettings();
      await feedOf(element).updateComplete;

      expect(barText(element)).toEqual(["preview unavailable"]);
      expect(feedOf(element).shadowRoot?.textContent.trim()).toBe("");
      expect(feedOf(element).shadowRoot?.querySelector('[role="alert"]')).toBeNull();
    });

    it("generates a new preview when the block check has expired", async () => {
      store.displayedFilteringCounts = { blockCheckUnavailableCount: 1 };
      store.blockCheckExpired = true;
      store.blockRetryError = "expired";
      const element = await mountSettings();
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
      expect(barText(element)).toEqual(["expired"]);

      retry(element);

      await vi.waitFor(() => {
        expect(store.preview).toHaveBeenCalledOnce();
      });
      expect(store.retryBlockCheck).not.toHaveBeenCalled();
    });

    it("re-reads the same preview while the block check has not expired", async () => {
      store.displayedFilteringCounts = { blockCheckUnavailableCount: 1 };
      const element = await mountSettings();

      retry(element);

      await vi.waitFor(() => {
        expect(store.retryBlockCheck).toHaveBeenCalledOnce();
      });
      expect(store.preview).not.toHaveBeenCalled();
    });

    it("starts a new run when a re-read preview did not reach MySky", async () => {
      store.blockRetryError = "did not reach MySky";
      const element = await mountSettings();
      vi.spyOn(feedOf(element), "animateTo").mockResolvedValue(undefined);
      expect(barText(element)).toEqual(["did not reach MySky"]);

      retry(element);

      await vi.waitFor(() => {
        expect(store.preview).toHaveBeenCalledOnce();
      });
      expect(store.retryBlockCheck).not.toHaveBeenCalled();
    });

    it("shows one bar when the new run for an expired block check fails", async () => {
      store.displayedFilteringCounts = { blockCheckUnavailableCount: 1 };
      store.blockCheckExpired = true;
      store.blockRetryError = "expired";
      store.preview.mockImplementationOnce(() => {
        store.error = "still unavailable";
        return Promise.resolve(null);
      });
      const element = await mountSettings();

      retry(element);

      await vi.waitFor(() => {
        expect(barText(element)).toEqual(["still unavailable"]);
      });
    });

    it("keeps the block check warning beside a different failure", async () => {
      store.displayedFilteringCounts = { blockCheckUnavailableCount: 1 };
      store.error = "preview unavailable";

      const element = await mountSettings();

      expect(barText(element)).toEqual([
        expect.stringContaining(BLOCK_WARNING),
        "preview unavailable",
      ]);
    });
  });

  describe("automatic updates", () => {
    const store = testState.rootStore.settingsPreviewStore;
    const preferences = testState.rootStore.preferencesStore;
    const generated = { items: [{ atUri: "at://did:plc:author/app.bsky.feed.post/new" }] };
    const UPDATE_FAILED = "Settings could not be updated. Please try again.";

    beforeEach(() => {
      vi.useFakeTimers();
      preferences.waitForPendingSaves.mockReset();
      preferences.waitForPendingSaves.mockResolvedValue(true);
      preferences.presetsFor.mockImplementation(() => [{ key: "calmer" }]);
      preferences.presetDefinition.mockReturnValue({
        key: "calmer",
        preferences: { purpose: 0.8 },
      });
      preferences.markLlmPromptResetApplied.mockImplementation(() => {
        preferences.llmPromptResetFresh = false;
      });
      store.preview.mockResolvedValue(generated);
    });

    afterEach(() => {
      preferences.presetsFor.mockImplementation(() => []);
      preferences.isRemovingLlmPrompt = false;
      preferences.llmPromptResetFresh = false;
    });

    const after = async (milliseconds: number): Promise<void> => {
      await vi.advanceTimersByTimeAsync(milliseconds);
    };
    const runs = (): number => store.preview.mock.calls.length;
    const find = (element: SettingsElement, selector: string): HTMLButtonElement => {
      const found = element.shadowRoot?.querySelector<HTMLButtonElement>(selector);
      if (!found) throw new Error(`${selector} was not rendered`);
      return found;
    };
    const undo = (element: SettingsElement): void => {
      find(element, '[aria-label="Undo last settings change"]').click();
    };
    const redo = (element: SettingsElement): void => {
      find(element, '[aria-label="Redo last settings change"]').click();
    };
    const settingsError = (element: SettingsElement): string | undefined =>
      element.shadowRoot?.querySelector(".settings-error")?.textContent;
    const previewErrors = (element: SettingsElement): number =>
      element.shadowRoot?.querySelectorAll(".preview-error").length ?? 0;

    async function rerender(element: SettingsElement): Promise<void> {
      element.requestUpdate();
      await after(0);
    }
    async function mount(): Promise<SettingsElement> {
      const element = await mountSettings();
      await openVarietyView(element);
      const feed = element.shadowRoot?.querySelector("settings-feed-preview");
      if (!feed) throw new Error("Settings feed preview was not rendered");
      vi.spyOn(feed, "animateTo").mockResolvedValue(undefined);
      return element;
    }
    async function changeWindow(element: SettingsElement, value: number): Promise<void> {
      changeSlider(slider(element, "Show posts from"), value);
      await after(0);
    }
    // Tone is on the main page, so the Variety screen closes for it.
    async function changeTone(element: SettingsElement, value: number): Promise<void> {
      if (element.shadowRoot?.querySelector(".variety-view")) {
        find(element, ".variety-back-btn").click();
        await after(0);
      }
      changeSlider(purposeSlider(element), value);
      await after(0);
    }

    // Saves the test finishes itself. A failed one puts its values back, and
    // waiting for them gives false when any failed, as the real store does.
    function controlSaves(): { finish: (index: number, succeeded: boolean) => Promise<void> } {
      const pending = new Set<Promise<boolean>>();
      const finishers: ((succeeded: boolean) => void)[] = [];
      preferences.savePatch.mockImplementation(
        (_feedName: string, patch: Partial<typeof testState.values>) => {
          const before = Object.fromEntries(
            Object.keys(patch).map((key) => [
              key,
              testState.values[key as keyof typeof testState.values],
            ]),
          );
          Object.assign(testState.values, patch);
          const save = new Promise<boolean>((resolve) => {
            finishers.push((succeeded) => {
              if (!succeeded) Object.assign(testState.values, before);
              resolve(succeeded);
            });
          });
          pending.add(save);
          void save.then(() => pending.delete(save));
          return save;
        },
      );
      preferences.waitForPendingSaves.mockImplementation(async () => {
        let succeeded = true;
        while (pending.size > 0) {
          const results = await Promise.all([...pending]);
          succeeded = succeeded && results.every(Boolean);
        }
        return succeeded;
      });
      return {
        finish: async (index, succeeded) => {
          finishers[index]?.(succeeded);
          await after(0);
        },
      };
    }

    const ENTRY_POINTS: [string, (element: SettingsElement) => Promise<void>][] = [
      ["a slider", (element) => changeWindow(element, 2)],
      [
        "Undo",
        async (element) => {
          await changeWindow(element, 2);
          await after(SOURCING_PAUSE_MS);
          store.preview.mockClear();
          undo(element);
          await after(0);
        },
      ],
      [
        "Redo",
        async (element) => {
          await changeWindow(element, 2);
          undo(element);
          await after(SOURCING_PAUSE_MS);
          store.preview.mockClear();
          redo(element);
          await after(0);
        },
      ],
      [
        "Reset",
        async (element) => {
          testState.values.freshness = 2;
          await rerender(element);
          resetLink(element).click();
          await after(0);
        },
      ],
      [
        "a preset",
        async (element) => {
          find(element, ".variety-back-btn").click();
          await after(0);
          find(element, '.preset-tile[data-preset="calmer"]').click();
          await after(0);
        },
      ],
      [
        "a fitted prompt",
        async (element) => {
          testState.values.sourceWeights = mix(0.24, 0.16, 0.2, 0.2, 0.2);
          preferences.llmPromptFitted = true;
          preferences.llmPromptFresh = true;
          await rerender(element);
        },
      ],
      [
        "a removed prompt",
        async (element) => {
          preferences.llmPromptResetFresh = true;
          await rerender(element);
        },
      ],
    ];

    it.each(ENTRY_POINTS)("updates once after %s at desktop width", async (_name, change) => {
      const element = await mount();

      await change(element);
      await after(5000);

      expect(runs()).toBe(1);
      // Nothing is left to preview.
      await after(5000);
      expect(runs()).toBe(1);
    });

    it.each(ENTRY_POINTS)("updates once after %s below 1024 px", async (_name, change) => {
      usePhoneWidth();
      const element = await mount();

      await change(element);
      await after(5000);

      expect(runs()).toBe(1);
    });

    it("counts the short pause from the last of several ranking changes", async () => {
      const element = await mount();

      await changeTone(element, 0.6);
      await after(RANKING_PAUSE_MS - 1);
      await changeTone(element, 0.7);
      await after(RANKING_PAUSE_MS - 1);
      expect(runs()).toBe(0);

      await after(1);
      expect(runs()).toBe(1);
      expect(store.preview).toHaveBeenLastCalledWith(expect.objectContaining({ purpose: 0.7 }));
    });

    it("keeps the long pause while a time window change waits, then drops it", async () => {
      const element = await mount();

      await changeWindow(element, 2);
      await after(100);
      await changeTone(element, 0.7);
      await after(SOURCING_PAUSE_MS - 1);
      expect(runs()).toBe(0);
      await after(1);
      expect(runs()).toBe(1);

      await changeTone(element, 0.9);
      await after(RANKING_PAUSE_MS);
      expect(runs()).toBe(2);
    });

    it("pauses an Undo by the settings it changes", async () => {
      const element = await mount();
      await changeTone(element, 0.7);
      await after(RANKING_PAUSE_MS);

      undo(element);
      await after(RANKING_PAUSE_MS);
      expect(runs()).toBe(2);

      await openVarietyView(element);
      await changeWindow(element, 2);
      await after(SOURCING_PAUSE_MS);
      undo(element);
      await after(SOURCING_PAUSE_MS - 1);
      expect(runs()).toBe(3);
      await after(1);
      expect(runs()).toBe(4);
    });

    it("leaves the next run to a pending pause when a stale run ends", async () => {
      let finishRun: ((value: typeof generated) => void) | undefined;
      store.preview.mockReturnValueOnce(
        new Promise((resolve) => {
          finishRun = resolve;
        }),
      );
      const element = await mount();
      await changeTone(element, 0.6);
      await after(RANKING_PAUSE_MS);

      await changeTone(element, 0.7);
      finishRun?.(generated);
      await after(0);
      expect(runs()).toBe(1);

      await after(RANKING_PAUSE_MS);
      expect(runs()).toBe(2);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
    });

    it("runs once when Retry is pressed during the pause", async () => {
      store.error = "earlier failure";
      store.preview.mockImplementation(() => {
        store.error = null;
        return Promise.resolve(generated);
      });
      const element = await mount();

      await changeTone(element, 0.7);
      find(element, ".preview-error button").click();
      await after(5000);

      expect(runs()).toBe(1);
    });

    // A layout whose width the test changes.
    function resizable(desktop: boolean): (next: boolean) => Promise<void> {
      let isDesktop = desktop;
      const listeners: (() => void)[] = [];
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return query.includes("min-width") ? isDesktop : !isDesktop;
        },
        media: query,
        addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
        removeEventListener: vi.fn(),
      }));
      return async (next) => {
        isDesktop = next;
        for (const listener of listeners) listener();
        await after(0);
      };
    }

    it("runs once for a change made before widening, and nothing without one", async () => {
      const setDesktop = resizable(false);
      const element = await mount();
      await setDesktop(true);
      await after(5000);
      expect(runs()).toBe(0);

      await setDesktop(false);
      await changeWindow(element, 2);
      await setDesktop(true);
      await after(5000);
      expect(runs()).toBe(1);
    });

    it("keeps the pause when narrowed", async () => {
      const setDesktop = resizable(true);
      const element = await mount();

      await changeWindow(element, 2);
      await setDesktop(false);
      await after(5000);

      expect(runs()).toBe(1);
    });

    it.each([
      [
        "a feed switch",
        (element: SettingsElement) => {
          element.selectedAlgorithm = "best-of-friends";
        },
      ],
      [
        "leaving Settings",
        (element: SettingsElement) => {
          element.remove();
        },
      ],
    ])("cancels the pause on %s", async (_name, leave) => {
      const element = await mount();

      await changeWindow(element, 2);
      leave(element);
      await after(5000);

      expect(runs()).toBe(0);
    });

    it.each([
      ["succeeds", false],
      ["fails", true],
    ])("runs a follow-up held by a prompt removal that %s", async (_name, fails) => {
      let finishRun: ((value: typeof generated) => void) | undefined;
      store.preview.mockReturnValueOnce(
        new Promise((resolve) => {
          finishRun = resolve;
        }),
      );
      const element = await mount();
      await changeTone(element, 0.6);
      await after(RANKING_PAUSE_MS);
      await changeTone(element, 0.7);

      preferences.isRemovingLlmPrompt = true;
      await rerender(element);
      await after(RANKING_PAUSE_MS);
      finishRun?.(generated);
      await after(5000);
      expect(runs()).toBe(1);

      // A removal that worked resets the settings while still marked busy.
      preferences.llmPromptResetFresh = !fails;
      await rerender(element);
      preferences.isRemovingLlmPrompt = false;
      await rerender(element);
      await after(5000);

      expect(runs()).toBe(2);
      expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
    });

    it.each([
      ["during the pause", 100],
      ["while its run waits for it", SOURCING_PAUSE_MS],
    ])("requests nothing when the only save fails %s", async (_name, wait) => {
      const saves = controlSaves();
      const element = await mount();

      await changeWindow(element, 2);
      await after(wait);
      await saves.finish(0, false);
      await after(5000);

      expect(runs()).toBe(0);
      expect(settingsError(element)).toBe(UPDATE_FAILED);
      expect(previewErrors(element)).toBe(0);
      expect(find(element, ".preview-viewport").getAttribute("aria-busy")).toBe("false");
      await after(5000);
      expect(runs()).toBe(0);
    });

    it("runs for an earlier waiting change once saves finish", async () => {
      const saves = controlSaves();
      const element = await mount();
      await changeWindow(element, 2);
      await changeTone(element, 0.7);

      await saves.finish(1, false);
      expect(runs()).toBe(0);
      await saves.finish(0, true);

      expect(runs()).toBe(1);
      expect(store.preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ freshness: 2, purpose: 0.5 }),
      );
      expect(previewErrors(element)).toBe(0);
    });

    it("shows the error of an overtaken save and runs with the values in effect", async () => {
      const saves = controlSaves();
      const element = await mount();
      await changeWindow(element, 2);
      await changeTone(element, 0.7);

      await saves.finish(0, false);
      expect(settingsError(element)).toBe(UPDATE_FAILED);
      await saves.finish(1, true);
      await after(5000);

      expect(runs()).toBe(1);
      expect(store.preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ freshness: 5, purpose: 0.7 }),
      );
      expect(previewErrors(element)).toBe(0);
    });

    it("runs nothing when an older and then a newer save both fail", async () => {
      const saves = controlSaves();
      const element = await mount();
      await changeWindow(element, 2);
      await changeTone(element, 0.7);

      await saves.finish(0, false);
      await saves.finish(1, false);
      await after(5000);

      expect(runs()).toBe(0);
    });

    it("replaces a run dropped by a change that then fails to save", async () => {
      const saves = controlSaves();
      let finishRun: ((value: typeof generated) => void) | undefined;
      store.preview.mockReturnValueOnce(
        new Promise((resolve) => {
          finishRun = resolve;
        }),
      );
      const element = await mount();
      await changeWindow(element, 2);
      await saves.finish(0, true);
      await after(SOURCING_PAUSE_MS);
      await changeTone(element, 0.7);

      await saves.finish(1, false);
      finishRun?.(generated);
      await after(0);

      expect(runs()).toBe(2);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
      expect(store.preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ freshness: 2, purpose: 0.5 }),
      );
    });

    it("replaces a Retry run dropped by a change that then fails to save", async () => {
      const saves = controlSaves();
      let finishRun: ((value: typeof generated) => void) | undefined;
      store.error = "earlier failure";
      store.preview.mockImplementationOnce(() => {
        store.error = null;
        return new Promise((resolve) => {
          finishRun = resolve;
        });
      });
      const element = await mount();
      find(element, ".preview-error button").click();
      await after(0);
      expect(runs()).toBe(1);

      await changeTone(element, 0.7);
      await saves.finish(0, false);
      finishRun?.(generated);
      await after(5000);

      expect(runs()).toBe(2);
      expect(store.acceptGeneratedPreview).toHaveBeenCalledOnce();
      expect(store.preview).toHaveBeenLastCalledWith(
        expect.objectContaining({ freshness: 5, purpose: 0.5 }),
      );
    });

    it.each([
      ["Undo", "Undo could not be applied. Please try again."],
      ["Redo", "Redo could not be applied. Please try again."],
    ])("requests nothing when %s cannot be saved", async (action, message) => {
      const saves = controlSaves();
      const element = await mount();
      await changeWindow(element, 2);
      await saves.finish(0, true);
      await after(SOURCING_PAUSE_MS);
      if (action === "Redo") {
        undo(element);
        await saves.finish(1, true);
        await after(SOURCING_PAUSE_MS);
      }
      store.preview.mockClear();

      if (action === "Undo") undo(element);
      else redo(element);
      await saves.finish(action === "Undo" ? 1 : 2, false);
      await after(5000);

      expect(runs()).toBe(0);
      expect(settingsError(element)).toBe(message);
      expect(previewErrors(element)).toBe(0);
    });

    it("says nothing about a save that fails after the feed is switched", async () => {
      const saves = controlSaves();
      const element = await mount();
      await changeWindow(element, 2);

      element.selectedAlgorithm = "best-of-friends";
      await after(0);
      await saves.finish(0, false);

      expect(settingsError(element)).toBeUndefined();
    });

    it("gives up on a preview request that never answers and runs the next", async () => {
      const api = new FeedApiService("", () => Promise.resolve("token"));
      let answers = false;
      vi.stubGlobal("fetch", () =>
        answers
          ? Promise.resolve(
              new Response(JSON.stringify({ request_id: "p", feed_name: "your-feed" })),
            )
          : new Promise(() => undefined),
      );
      store.preview.mockImplementation(async () => {
        store.error = null;
        try {
          await api.createFeedPreview("your-feed", {});
          return generated;
        } catch (error) {
          store.error = (error as Error).message;
          return null;
        }
      });
      try {
        const element = await mount();
        await changeTone(element, 0.6);
        await after(RANKING_PAUSE_MS);

        await after(60_000);
        expect(find(element, ".preview-error").textContent).toContain(
          "Something went wrong. Please try again.",
        );
        expect(find(element, ".preview-error button").disabled).toBe(false);

        await changeTone(element, 0.7);
        await after(RANKING_PAUSE_MS);
        await changeTone(element, 0.8);
        await after(RANKING_PAUSE_MS);
        expect(runs()).toBe(2);
        answers = true;
        await after(60_000);

        expect(runs()).toBe(3);
        expect(store.acceptPreview).toHaveBeenCalledExactlyOnceWith(generated);
        expect(previewErrors(element)).toBe(0);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    describe("building and the status line", () => {
      const status = (element: SettingsElement): string =>
        element.shadowRoot?.querySelector(".preview-message")?.textContent.trim() ?? "";
      const announced = (element: SettingsElement): string =>
        (element.shadowRoot?.querySelector(".preview-announcer")?.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim();
      const BUILDING = "Building your new feed…";
      // The message, on screen and announced.
      const expectBuilding = (element: SettingsElement, building: boolean): void => {
        expect(status(element) === BUILDING).toBe(building);
        expect(announced(element) === BUILDING).toBe(building);
      };
      const animation = (element: SettingsElement) => {
        const feed = element.shadowRoot?.querySelector("settings-feed-preview");
        if (!feed) throw new Error("Settings feed preview was not rendered");
        return vi.mocked(feed.animateTo);
      };

      // A preview request the test answers itself. One left unanswered would
      // hold up the runs of later tests, which share the store.
      const held: (() => void)[] = [];
      function holdRun(): () => Promise<void> {
        let finish: (() => void) | undefined;
        store.preview.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = () => {
                resolve(generated);
              };
              held.push(finish);
            }),
        );
        return async () => {
          finish?.();
          await after(0);
        };
      }

      afterEach(async () => {
        document.body.replaceChildren();
        held.splice(0).forEach((finish) => {
          finish();
        });
        await after(0);
      });

      it("announces nothing before any change", async () => {
        const element = await mount();

        const region = element.shadowRoot?.querySelector(".preview-announcer");
        expect(region?.getAttribute("role")).toBe("status");
        expect(region?.closest(".preview-header")).not.toBeNull();
        expect(announced(element)).toBe("");
      });

      // The sliders that only re-rank the posts.
      const RANKING_CHANGES: typeof ENTRY_POINTS = [
        ["tone", (element) => changeTone(element, 0.6)],
        [
          "Politics",
          async (element) => {
            await closeVarietyView(element);
            changeSlider(politicsSlider(element), 1);
            await after(0);
          },
        ],
        [
          "the author setting",
          async (element) => {
            changeSlider(penaltySlider(element, "Same person again"), 0.2);
            await after(0);
          },
        ],
        [
          "the topic setting",
          async (element) => {
            changeSlider(penaltySlider(element, "Same topic again"), 0.2);
            await after(0);
          },
        ],
      ];

      it.each([...ENTRY_POINTS, ...RANKING_CHANGES])(
        "says it is building at once after %s",
        async (_name, change) => {
          const element = await mount();

          await change(element);

          expectBuilding(element, true);
        },
      );

      it.each(
        [
          ["desktop", false],
          ["phone", true],
        ].flatMap(([width, phone]) =>
          [
            [
              "a source change",
              SOURCING_PAUSE_MS,
              async (element: SettingsElement) => {
                await closeVarietyView(element);
                changeSlider(slider(element, "Source"), 1);
                await after(0);
              },
            ] as const,
            [
              "a Politics change",
              RANKING_PAUSE_MS,
              async (element: SettingsElement) => {
                await closeVarietyView(element);
                changeSlider(politicsSlider(element), 1);
                await after(0);
              },
            ] as const,
          ].map(([name, pause, change]) => ({ name, width, phone, pause, change })),
        ),
      )("shows the same steps for $name on $width", async ({ phone, pause, change }) => {
        if (phone) usePhoneWidth();
        const element = await mount();
        let finishMoving: (() => void) | undefined;
        animation(element).mockReturnValue(
          new Promise<void>((resolve) => {
            finishMoving = resolve;
          }),
        );

        await change(element);
        expectBuilding(element, true);
        await after(pause - 1);
        expect(runs()).toBe(0);
        await after(1);
        expect(runs()).toBe(1);
        expect(animation(element)).toHaveBeenCalledOnce();
        expectBuilding(element, true);

        finishMoving?.();
        await after(0);
        expectBuilding(element, false);
      });

      it("leaves the posts usable while a run is under way", async () => {
        const post = { atUri: "at://a", rankScore: 0.5, modelScores: [] };
        store.displayedItems = [post];
        // The list and the Why screen's content are not under test, and this post
        // is too bare to draw.
        const drawn = ["settings-feed-preview", "why-this-post"].map((tag) =>
          vi
            .spyOn(customElements.get(tag)?.prototype as { render: () => unknown }, "render")
            .mockReturnValue(""),
        );
        const focused = vi
          .spyOn(
            customElements.get("why-this-post")?.prototype as { focusBack: () => Promise<void> },
            "focusBack",
          )
          .mockResolvedValue(undefined);
        try {
          holdRun();
          const element = await mount();
          await changeWindow(element, 2);
          await after(SOURCING_PAUSE_MS);
          expect(find(element, ".feed-scroll").hasAttribute("inert")).toBe(false);
          expect(element.shadowRoot?.querySelector(".preview-badge")).not.toBeNull();

          element.shadowRoot
            ?.querySelector("settings-feed-preview")
            ?.dispatchEvent(
              new CustomEvent("open-why", {
                detail: { uri: "at://a" },
                bubbles: true,
                composed: true,
              }),
            );
          await after(0);

          expect(element.shadowRoot?.querySelector("why-this-post")).not.toBeNull();
          expect(element.shadowRoot?.querySelector(".preview-badge")).toBeNull();
          expectBuilding(element, true);
        } finally {
          // Let the list's last render happen while it is still stubbed.
          document.body.replaceChildren();
          await after(0);
          focused.mockRestore();
          drawn.forEach((spy) => {
            spy.mockRestore();
          });
        }
      });

      it("shows the butterfly with the status text", async () => {
        const element = await mount();

        await changeWindow(element, 2);

        expect(
          element.shadowRoot?.querySelector(".preview-message .preview-butterfly"),
        ).not.toBeNull();
      });

      it("a quick ranking change says it is building, then gives the result", async () => {
        const element = await mount();
        await changeTone(element, 0.6);
        expectBuilding(element, true);

        await after(RANKING_PAUSE_MS);

        expect(animation(element)).toHaveBeenCalledOnce();
        expectBuilding(element, false);
      });

      it("says it is building at once for Undo and Redo of a ranking change", async () => {
        const element = await mount();
        await changeTone(element, 0.6);
        await after(RANKING_PAUSE_MS);
        holdRun();

        undo(element);
        await after(0);
        expectBuilding(element, true);

        redo(element);
        await after(0);
        expectBuilding(element, true);
      });

      it("keeps the message for a newer change made during a run", async () => {
        const finish = holdRun();
        holdRun();
        const element = await mount();
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);

        await changeTone(element, 0.7);
        expectBuilding(element, true);
        await finish();
        await after(RANKING_PAUSE_MS);

        expectBuilding(element, true);
      });

      it("holds the message until the posts land", async () => {
        const element = await mount();
        let finishMoving: (() => void) | undefined;
        animation(element).mockReturnValue(
          new Promise<void>((resolve) => {
            finishMoving = resolve;
          }),
        );
        await changeWindow(element, 2);

        await after(SOURCING_PAUSE_MS);

        expect(animation(element)).toHaveBeenCalledOnce();
        expectBuilding(element, true);
        finishMoving?.();
        await after(0);
        expectBuilding(element, false);
      });

      it("keeps the message when a newer change waits as the posts land", async () => {
        const element = await mount();
        let finishMoving: (() => void) | undefined;
        animation(element).mockReturnValueOnce(
          new Promise<void>((resolve) => {
            finishMoving = resolve;
          }),
        );
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        await changeTone(element, 0.7);

        finishMoving?.();
        await after(0);
        expect(status(element)).toBe(BUILDING);

        await after(RANKING_PAUSE_MS);
        expect(runs()).toBe(2);
        expect(status(element)).not.toBe(BUILDING);
      });

      const badge = (element: SettingsElement) =>
        element.shadowRoot?.querySelector(".preview-badge") ?? null;
      const holdMove = (element: SettingsElement): (() => Promise<void>) => {
        let finish: (() => void) | undefined;
        animation(element).mockReturnValueOnce(
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
        );
        return async () => {
          finish?.();
          await after(0);
        };
      };

      it("shows the badge at once after a change, and not before", async () => {
        const element = await mount();
        expect(badge(element)).toBeNull();

        await changeTone(element, 0.6);

        expect(badge(element)?.parentElement?.classList).toContain("preview-viewport");
        expect(badge(element)?.getAttribute("aria-hidden")).toBe("true");
        expect(badge(element)?.classList).not.toContain("leaving");
        expect(badge(element)?.querySelector("img")?.getAttribute("alt")).toBe("");
      });

      it("fades the badge out while the posts move, then removes it", async () => {
        const element = await mount();
        const land = holdMove(element);
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);

        expect(badge(element)?.classList).toContain("leaving");

        await land();
        expect(badge(element)).toBeNull();
      });

      it("brings the badge back for a run that waited for the posts to land", async () => {
        const element = await mount();
        const land = holdMove(element);
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        holdRun();
        await changeTone(element, 0.7);
        await after(RANKING_PAUSE_MS);
        expect(runs()).toBe(2);
        expect(badge(element)?.classList).toContain("leaving");

        await land();

        expect(badge(element)).not.toBeNull();
        expect(badge(element)?.classList).not.toContain("leaving");
      });

      it("removes the badge when a run fails, and shows it again on Retry", async () => {
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        expect(badge(element)).toBeNull();
        holdRun();

        find(element, ".preview-error button").click();
        await after(0);

        expect(badge(element)).not.toBeNull();
      });

      it("removes the badge when the save fails", async () => {
        const saves = controlSaves();
        const element = await mount();
        await changeWindow(element, 2);
        expect(badge(element)).not.toBeNull();

        await saves.finish(0, false);

        expect(badge(element)).toBeNull();
      });

      it("keeps the badge out of the way of clicks, and still with reduced motion", () => {
        const css = settingsPageStyles.cssText;
        expect(css).toMatch(/\.preview-badge\s*\{[^}]*pointer-events:\s*none/);
        // The fade is on the way out only, so the badge appears and returns at once.
        expect(css).toMatch(
          /\.preview-badge\.leaving\s*\{\s*opacity:\s*0;\s*transition:\s*opacity 260ms/,
        );
        expect(/\.preview-badge\s*\{([^}]*)\}/.exec(css)?.[1]).not.toContain("transition");
        expect(css).toMatch(/\.preview-badge img\s*\{[^}]*preview-badge-breathe 900ms/);
        expect(css).toMatch(
          /prefers-reduced-motion: reduce[\s\S]*\.preview-badge img\s*\{\s*animation:\s*none/,
        );
      });

      it("goes back to the feed's message when the run fails", async () => {
        store.preview.mockRejectedValue(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);

        await after(SOURCING_PAUSE_MS);

        expectBuilding(element, false);
        expect(announced(element)).toBe("");
        expect(previewErrors(element)).toBe(1);
      });

      it("says it is building again for a change after a failed run", async () => {
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        expectBuilding(element, false);
        holdRun();

        await changeTone(element, 0.7);

        expectBuilding(element, true);
      });

      it("says it is building when a rejected change leaves an earlier one to preview", async () => {
        const saves = controlSaves();
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);
        await saves.finish(0, true);
        await after(SOURCING_PAUSE_MS);
        expectBuilding(element, false);
        holdRun();

        await changeTone(element, 0.7);
        await saves.finish(1, false);

        expect(runs()).toBe(2);
        expectBuilding(element, true);
      });

      it("goes back when the posts cannot be moved", async () => {
        const element = await mount();
        animation(element).mockRejectedValue(new Error("no animation"));
        await changeWindow(element, 2);

        await after(SOURCING_PAUSE_MS);

        expectBuilding(element, false);
        expect(announced(element)).toBe("");
      });

      it.each([
        ["during the pause", 100],
        ["while its run waits for it", SOURCING_PAUSE_MS],
      ])("goes back when the save fails %s", async (_name, wait) => {
        const saves = controlSaves();
        const element = await mount();
        await changeWindow(element, 2);
        await after(wait);

        await saves.finish(0, false);

        expectBuilding(element, false);
        expect(announced(element)).toBe("");
      });

      it("goes back at once when a ranking change cannot be saved", async () => {
        const saves = controlSaves();
        const element = await mount();
        await changeTone(element, 0.6);
        expectBuilding(element, true);

        await saves.finish(0, false);

        expectBuilding(element, false);
      });

      it("keeps the message while an earlier change still waits for a preview", async () => {
        const saves = controlSaves();
        holdRun();
        const element = await mount();
        await changeTone(element, 0.7);
        await openVarietyView(element);
        await changeWindow(element, 2);

        await saves.finish(1, false);
        await saves.finish(0, true);

        expect(runs()).toBe(1);
        expectBuilding(element, true);
      });

      it("says it is building at once on Retry", async () => {
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeTone(element, 0.6);
        await after(RANKING_PAUSE_MS);
        const finish = holdRun();

        find(element, ".preview-error button").click();
        await after(0);
        expectBuilding(element, true);

        await finish();
        expectBuilding(element, false);
      });

      it("shows the message below 1024 px too", async () => {
        usePhoneWidth();
        const element = await mount();

        await changeWindow(element, 2);

        expectBuilding(element, true);
      });

      // Only what the movement line counts: which posts, in what order.
      const posts = (...names: string[]) => names.map((name) => ({ atUri: `at://${name}` }));

      it.each([
        ["unchanged", ["a", "b", "c"], "Your top 10 posts are the same as before."],
        ["changed", ["c", "a", "b"], "Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down."],
      ])("announces the result again after a quick run: %s", async (_name, next, text) => {
        store.baselineItems = posts("a", "b", "c");
        store.displayedItems = posts("a", "b", "c");
        store.lastPreviewRequestId = "earlier-preview";
        store.acceptPreview.mockImplementation((preview: { items: { atUri: string }[] }) => {
          store.displayedItems = preview.items;
        });
        store.preview.mockResolvedValue({ items: posts(...next) });
        // The list itself is not under test, and these posts are too bare to draw.
        const drawn = vi.spyOn(
          customElements.get("settings-feed-preview")?.prototype as { render: () => unknown },
          "render",
        );
        drawn.mockReturnValue("");
        try {
          const element = await mount();
          await changeWindow(element, 2);

          await after(SOURCING_PAUSE_MS);

          expect(announced(element)).toBe(text);
          // A change takes the result away, so the same words are new again.
          await changeTone(element, 0.7);
          expect(announced(element)).toBe(BUILDING);
          await after(RANKING_PAUSE_MS);
          expect(announced(element)).toBe(text);
          expect(status(element)).not.toContain(BUILDING);
        } finally {
          drawn.mockRestore();
        }
      });
    });
  });
});
