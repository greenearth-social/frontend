import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  changeSlider,
  clickAndSettle,
  closeVarietyView,
  expectRunAfterPause,
  mountSettings,
  openVarietyView,
  purposeSlider,
  RESET_ORIGINS,
  resetLink,
  type SettingsElement,
  slider,
  usePhoneWidth,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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
});
