import { expect, vi } from "vitest";
import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { SOURCING_PAUSE_MS } from "../pages/settings-page";
import { testState } from "./settings-page-test-state";

export const POLITICS_FEEDS = ["your-feed", "best-of-friends"] as const;

// A reset tags every control in the patch.
export const RESET_ORIGINS = {
  source_weights: "reset_defaults",
  freshness: "reset_defaults",
  purpose: "reset_defaults",
  politics: "reset_defaults",
  author_penalty: "reset_defaults",
  topic_penalty: "reset_defaults",
};

// Only Your Feed has a preset for a save to send.
export const presetArgs = (feedName: string): string[] => (feedName === "your-feed" ? ["balanced"] : []);

export function politicsSlider(element: HTMLElement): IconRangeSlider {
  const slider = element.shadowRoot?.querySelector<IconRangeSlider>(
    ".politics-card icon-range-slider",
  );
  if (!slider) throw new Error("Politics slider was not rendered");
  return slider;
}

export function purposeSlider(element: HTMLElement): IconRangeSlider {
  const slider = element.shadowRoot?.querySelector<IconRangeSlider>(
    ".tone-card icon-range-slider",
  );
  if (!slider) throw new Error("Tone slider was not rendered");
  return slider;
}

export function penaltySlider(element: HTMLElement, ariaLabel: string): IconRangeSlider {
  const slider = Array.from(
    element.shadowRoot?.querySelectorAll<IconRangeSlider>(".penalty-card icon-range-slider") ?? [],
  ).find((candidate) => candidate.ariaLabel === ariaLabel);
  if (!slider) throw new Error(`${ariaLabel} slider was not rendered`);
  return slider;
}

export function changeSlider(slider: IconRangeSlider, value: number, type = "slider-change"): void {
  slider.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail: { value } }));
}

export type SettingsElement = HTMLElementTagNameMap["settings-page"];

export function slider(element: HTMLElement, ariaLabel: string): IconRangeSlider {
  const found = Array.from(
    element.shadowRoot?.querySelectorAll<IconRangeSlider>("icon-range-slider") ?? [],
  ).find((candidate) => candidate.ariaLabel === ariaLabel);
  if (!found) throw new Error(`${ariaLabel} slider was not rendered`);
  return found;
}

// The visible value in the label row above a slider.
export function labelValue(target: IconRangeSlider): HTMLElement {
  const value = target
    .closest(".control-card, .tune-row, .source-row")
    ?.querySelector(".control-value");
  if (!(value instanceof HTMLElement)) throw new Error(`${target.ariaLabel} has no label value`);
  return value;
}

export function resetLink(element: HTMLElement): HTMLButtonElement {
  const link = element.shadowRoot?.querySelector<HTMLButtonElement>(".reset-link");
  if (!link) throw new Error("Reset link was not rendered");
  return link;
}

export async function mountSettings(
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

export async function clickAndSettle(element: SettingsElement, selector: string): Promise<void> {
  const button = element.shadowRoot?.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`${selector} was not rendered`);
  button.click();
  await element.updateComplete;
  // Focus moves after the page's own wait for the same render.
  await Promise.resolve();
}

export async function openVarietyView(element: SettingsElement): Promise<void> {
  if (element.shadowRoot?.querySelector(".variety-view")) return;
  await clickAndSettle(element, ".variety-edit-btn");
}

export async function closeVarietyView(element: SettingsElement): Promise<void> {
  await clickAndSettle(element, ".variety-back-btn");
}

export async function openSourcesView(element: SettingsElement): Promise<void> {
  if (element.shadowRoot?.querySelector(".sources-view")) return;
  await clickAndSettle(element, ".source-value-link");
}

export async function closeSourcesView(element: SettingsElement): Promise<void> {
  await clickAndSettle(element, ".sources-view .variety-back-btn");
}

// The four rows on "Where posts come from", by their slider names.
export const SOURCE_ROW_NAMES = [
  "People you follow",
  "Liked by them",
  "Your interests",
  "Popular",
] as const;

export function sourceShares(element: HTMLElement): number[] {
  return SOURCE_ROW_NAMES.map((name) => slider(element, `${name} amount`).value);
}

export function mix(
  following: number,
  networkLikes: number,
  authorsTopics: number,
  popular: number,
  llm = 0,
) {
  return { following, networkLikes, authorsTopics, popular, llm };
}

// What the mock store's savePatch was last asked to save for source weights.
export function lastSavedWeights(): Record<string, number> {
  const calls = testState.rootStore.preferencesStore.savePatch.mock.calls;
  const call = calls[calls.length - 1] as [string, { sourceWeights?: Record<string, number> }];
  const weights = call[1].sourceWeights;
  if (!weights) throw new Error("The last save had no source weights");
  return weights;
}

// Lets the pause before an automatic run pass. Needs fake timers.
export async function passPause(): Promise<void> {
  await vi.advanceTimersByTimeAsync(SOURCING_PAUSE_MS);
}

// A change still needs a preview: one request goes out after the pause.
export async function expectRunAfterPause(): Promise<void> {
  await vi.waitFor(
    () => {
      expect(testState.rootStore.settingsPreviewStore.preview).toHaveBeenCalledOnce();
    },
    { timeout: 3 * SOURCING_PAUSE_MS },
  );
}

// Nothing needs a preview, or one can't run: no request goes out, also after
// the pause. With fake timers, use `passPause` instead.
export async function expectNoRunAfterPause(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, SOURCING_PAUSE_MS + 50));
  expect(testState.rootStore.settingsPreviewStore.preview).not.toHaveBeenCalled();
}

// Below 1024 px, until the test ends.
export function usePhoneWidth(): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}
