import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import { SOURCING_PAUSE_MS } from "../pages/settings-page";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  changeSlider,
  expectRunAfterPause,
  mountSettings,
  openVarietyView,
  passPause,
  type SettingsElement,
  slider,
  usePhoneWidth,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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

    const status = element.shadowRoot?.querySelector<HTMLElement>(".preview-update-status");
    const butterfly = status?.querySelector<HTMLImageElement>(".preview-butterfly");

    expect(element.shadowRoot?.querySelector(".preview-viewport")?.getAttribute("aria-busy")).toBe(
      "true",
    );
    expect(status?.textContent.trim()).toBe("Updating preview");
    expect(butterfly?.getAttribute("src")).toBe("/assets/slider/butterfly-slider.png");
    expect(butterfly?.getAttribute("aria-hidden")).toBe("true");
    expect(butterfly?.width).toBe(16);
    expect(butterfly?.height).toBe(16);
    expect(settingsPageStyles.cssText).toContain("@keyframes preview-butterfly-breathe");
    expect(settingsPageStyles.cssText).toMatch(
      /\.preview-update-status\s*\{[^}]*white-space:\s*nowrap/s,
    );
    expect(settingsPageStyles.cssText).toMatch(
      /\.preview-butterfly\s*\{[^}]*position:\s*absolute/s,
    );
    expect(settingsPageStyles.cssText).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.preview-butterfly\s*\{[^}]*animation:\s*none/s,
    );
    expect(
      element.shadowRoot?.querySelector(".preview-generation-overlay wa-spinner"),
    ).not.toBeNull();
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

    expect(element.shadowRoot?.querySelector(".preview-update-status")?.textContent.trim()).toBe(
      "",
    );
    expect(element.shadowRoot?.querySelector(".preview-generation-overlay")).toBeNull();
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
      element.shadowRoot?.querySelector(".preview-update-status")?.textContent.trim();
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

    expect(status()).toBe("Updating preview");
    expect(
      element.shadowRoot?.querySelector(".preview-generation-overlay wa-spinner"),
    ).not.toBeNull();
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
    // Loading ends as the posts start to move.
    expect(element.shadowRoot?.querySelector(".preview-generation-overlay")).toBeNull();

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

      expect(live(element).getAttribute("aria-live")).toBe("polite");
      expect(live(element).textContent).toBe("");
      expect(hint(element)).toBe(CHANGE);
      expect(element.shadowRoot?.querySelector(".preview-moves-hint")?.hasAttribute("aria-live")).toBe(
        false,
      );
    });

    it("sits right under the preview header, in the one column both layouts use", async () => {
      store.baselineItems = posts("a", "b");
      const element = await mountSettings();
      await settleTwice(element);

      const header = element.shadowRoot?.querySelector(".feed-column > .preview-header");
      expect(header?.nextElementSibling?.classList).toContain("preview-moves-hint");
      expect(header?.nextElementSibling?.nextElementSibling).toBe(live(element));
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

        expect(hint(element)).toBe(CHANGE);
        expect(live(element).textContent).toBe("");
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
      expect(hint(element)).toBe(CHANGE);

      await runPreview(element, posts("c", "a", "b"));
      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledTimes(1);
      });
      await settleTwice(element);

      expect(liveText(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");
      expect(hint(element)).toBeUndefined();
      expect(live(element).getAttribute("aria-live")).toBe("polite");
    });

    it("changes nothing while a run is in progress, and replaces the text when it finishes", async () => {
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
      expect(hint(element)).toBe(CHANGE);
      finishFirst?.();
      await vi.waitFor(() => {
        expect(store.acceptPreview).toHaveBeenCalledTimes(1);
      });
      await settleTwice(element);
      expect(liveText(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");

      // Second run: the text stays while it is held, then follows the new feed.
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
      expect(liveText(element)).toBe("Your top 10 posts: ↑ 1 moved up, ↓ 2 moved down.");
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
});
