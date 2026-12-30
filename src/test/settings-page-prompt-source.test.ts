import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  expectNoRunAfterPause,
  expectRunAfterPause,
  mix,
  mountSettings,
  slider,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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
});
