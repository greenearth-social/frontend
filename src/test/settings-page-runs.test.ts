import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import {
  changeSlider,
  mountSettings,
  openVarietyView,
  passPause,
  type SettingsElement,
  slider,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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
});
