import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeedApiService } from "../services/api/feed-api-service";

vi.mock("../main", async () => {
  const { testState } = await import("./settings-page-test-state");
  return { getRootStore: () => testState.rootStore };
});

import "../pages/settings-page";
import {
  RANKING_LOADING_DELAY_MS,
  RANKING_PAUSE_MS,
  SOURCING_PAUSE_MS,
} from "../pages/settings-page";
import { settingsPageStyles } from "../pages/settings-page.styles";
import {
  changeSlider,
  mix,
  mountSettings,
  openVarietyView,
  purposeSlider,
  resetLink,
  type SettingsElement,
  slider,
  usePhoneWidth,
} from "./settings-page-test-helpers";
import { setUpSettingsPage, tearDownSettingsPage, testState } from "./settings-page-test-state";

describe("SettingsPage", () => {
  beforeEach(setUpSettingsPage);
  afterEach(tearDownSettingsPage);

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

    describe("loading and the status line", () => {
      const overlay = (element: SettingsElement): boolean =>
        element.shadowRoot?.querySelector(".preview-generation-overlay") !== null;
      const status = (element: SettingsElement): string =>
        element.shadowRoot?.querySelector(".preview-update-status")?.textContent.trim() ?? "";
      const expectLoading = (element: SettingsElement, loading: boolean): void => {
        expect(overlay(element)).toBe(loading);
        expect(
          find(element, ".preview-viewport").classList.contains("is-generating"),
        ).toBe(loading);
        expect(status(element) === "Updating preview").toBe(loading);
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

      it("has an empty status line before any change", async () => {
        const element = await mount();

        const line = element.shadowRoot?.querySelector(".preview-update-status");
        expect(line?.getAttribute("role")).toBe("status");
        expect(line?.closest(".preview-header")).not.toBeNull();
        expect(status(element)).toBe("");
        expect(overlay(element)).toBe(false);
      });

      // Every one of these changes a source, the time window, a preset or a prompt.
      it.each(ENTRY_POINTS)("loads at once, pause included, after %s", async (_name, change) => {
        const element = await mount();

        await change(element);

        expectLoading(element, true);
      });

      it("shows the butterfly with the status text", async () => {
        const element = await mount();

        await changeWindow(element, 2);

        expect(
          element.shadowRoot?.querySelector(".preview-update-status .preview-butterfly"),
        ).not.toBeNull();
      });

      it("loads for a ranking change only a second after the last one", async () => {
        holdRun();
        const element = await mount();
        await changeTone(element, 0.6);
        await after(500);
        await changeTone(element, 0.7);

        await after(RANKING_LOADING_DELAY_MS - 1);
        expectLoading(element, false);

        await after(1);
        expectLoading(element, true);
      });

      it("never loads for a ranking change whose posts move in time", async () => {
        const element = await mount();
        await changeTone(element, 0.6);

        await after(RANKING_PAUSE_MS);
        expect(animation(element)).toHaveBeenCalledOnce();
        await after(5000);

        expectLoading(element, false);
      });

      it("goes by the settings Undo and Redo change", async () => {
        const element = await mount();
        await changeTone(element, 0.6);
        await after(RANKING_PAUSE_MS);
        holdRun();

        undo(element);
        await after(0);
        expectLoading(element, false);

        redo(element);
        await after(0);
        expectLoading(element, false);
      });

      it("loads at once when both kinds are waiting", async () => {
        const element = await mount();
        await changeTone(element, 0.6);
        expectLoading(element, false);

        await openVarietyView(element);
        await changeWindow(element, 2);

        expectLoading(element, true);
      });

      it("stays on for a newer ranking change", async () => {
        const finish = holdRun();
        holdRun();
        const element = await mount();
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);

        await changeTone(element, 0.7);
        expectLoading(element, true);
        await finish();
        await after(RANKING_PAUSE_MS);

        expectLoading(element, true);
      });

      it("ends when the posts start moving, not when they stop", async () => {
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
        expectLoading(element, false);
        expect(status(element)).toBe("");
        finishMoving?.();
        await after(0);
        expect(status(element)).toBe("Preview updated");
      });

      it("counts a ranking change made while posts move from that change", async () => {
        const element = await mount();
        animation(element).mockReturnValueOnce(new Promise<void>(() => undefined));
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        holdRun();

        await changeTone(element, 0.7);
        await after(RANKING_LOADING_DELAY_MS - 1);
        expectLoading(element, false);
        await after(1);
        expectLoading(element, true);
      });

      it("ends when the run fails", async () => {
        store.preview.mockRejectedValue(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);

        await after(SOURCING_PAUSE_MS);

        expectLoading(element, false);
        expect(status(element)).toBe("");
        expect(previewErrors(element)).toBe(1);
      });

      it("loads at once for a ranking change while a failed window change waits", async () => {
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeWindow(element, 2);
        await after(SOURCING_PAUSE_MS);
        expectLoading(element, false);
        holdRun();

        await changeTone(element, 0.7);

        expectLoading(element, true);
      });

      it("ends when the posts cannot be moved", async () => {
        const element = await mount();
        animation(element).mockRejectedValue(new Error("no animation"));
        await changeWindow(element, 2);

        await after(SOURCING_PAUSE_MS);

        expectLoading(element, false);
        expect(status(element)).toBe("");
      });

      it.each([
        ["during the pause", 100],
        ["while its run waits for it", SOURCING_PAUSE_MS],
      ])("ends when the save fails %s", async (_name, wait) => {
        const saves = controlSaves();
        const element = await mount();
        await changeWindow(element, 2);
        await after(wait);

        await saves.finish(0, false);

        expectLoading(element, false);
        expect(status(element)).toBe("");
      });

      it("does not count a rejected ranking change after all", async () => {
        const saves = controlSaves();
        const element = await mount();
        await changeTone(element, 0.6);

        await saves.finish(0, false);
        await after(RANKING_LOADING_DELAY_MS);

        expectLoading(element, false);
      });

      it("stays on while an earlier change still waits for a preview", async () => {
        const saves = controlSaves();
        holdRun();
        const element = await mount();
        await changeTone(element, 0.7);
        await openVarietyView(element);
        await changeWindow(element, 2);

        await saves.finish(1, false);
        await saves.finish(0, true);

        expect(runs()).toBe(1);
        expectLoading(element, true);
      });

      it("loads at once for a run started by Retry", async () => {
        store.preview.mockRejectedValueOnce(new Error("network failed"));
        const element = await mount();
        await changeTone(element, 0.6);
        await after(RANKING_PAUSE_MS);
        const finish = holdRun();

        find(element, ".preview-error button").click();
        await after(0);
        expectLoading(element, true);

        await finish();
        expectLoading(element, false);
      });

      it("shows the status line and loading below 1024 px too", async () => {
        usePhoneWidth();
        const element = await mount();

        await changeWindow(element, 2);

        expect(
          element.shadowRoot?.querySelector(".preview-update-status")?.textContent.trim(),
        ).toBe("Updating preview");
        expect(overlay(element)).toBe(true);
      });

      it("keeps the status line under no overlay, and the Why screen above it", () => {
        const css = settingsPageStyles.cssText;
        expect(css).toMatch(/\.preview-generation-overlay\s*\{[^}]*z-index:\s*2/s);
        expect(css).toMatch(/\.why-layer\s*\{[^}]*z-index:\s*3/s);
      });

      // Only what the movement line counts: which posts, in what order.
      const posts = (...names: string[]) => names.map((name) => ({ atUri: `at://${name}` }));

      it.each([
        ["unchanged", ["a", "b", "c"], "Preview updated"],
        ["changed", ["c", "a", "b"], ""],
      ])("when the movement line is %s, the status line reads right", async (_name, next, text) => {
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

          expect(status(element)).toBe(text);
          await changeTone(element, 0.7);
          expect(status(element)).toBe("");
        } finally {
          drawn.mockRestore();
        }
      });
    });
  });
});
