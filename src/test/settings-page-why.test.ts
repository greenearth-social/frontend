import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import type { IconRangeSlider } from "../components/icon-range-slider";
import {
  changeSlider,
  mountSettings,
  openSourcesView,
  openVarietyView,
  passPause,
  type SettingsElement,
  slider,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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
      expect(element.shadowRoot?.querySelector(".preview-moves")?.hasAttribute("inert")).toBe(
        false,
      );
      expect(feedOf(element).shadowRoot?.querySelectorAll(".card").length).toBe(3);
    });

    it("covers the whole screen on a phone, header and line included", async () => {
      const element = await mountWithPosts(false);
      await openWhy(element, "a");

      for (const selector of [".feed-scroll", ".preview-header", ".preview-moves"]) {
        expect(element.shadowRoot?.querySelector(selector)?.hasAttribute("inert")).toBe(true);
      }
      expect(element.shadowRoot?.querySelector(".preview-moves-hint")?.hasAttribute("inert")).toBe(
        true,
      );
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
      element.shadowRoot?.querySelector(".preview-update-status")?.textContent.trim();

    it("stays open through an update, which skips the movement", async () => {
      const next = [post("c", 0.8), post("b", 0.6)];
      const { element, animateTo } = await mountWithUpdate(next);
      await openWhy(element, "b");

      await passPause();
      await settle(element);

      expect(store.acceptPreview).toHaveBeenCalledOnce();
      expect(animateTo).not.toHaveBeenCalled();
      expect(whyOf(element)?.item).toBe(next[1]);
      expect(statusOf(element)).not.toBe("Updating preview");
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
      expect(statusOf(element)).not.toBe("Updating preview");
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
});
