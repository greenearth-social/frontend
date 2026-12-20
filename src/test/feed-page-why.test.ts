import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sampleFixture from "./fixtures/sample-feed-debug.json";
import {
  transformFeedItems,
  type ApiFeedItem,
  type FeedItemView,
  type GeneratorDiagnostic,
} from "../models/feed-debug-snapshot";

const PREFERENCES = {
  sourceWeights: { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
  freshness: 5,
  purpose: 0.5,
  politics: 1,
  authorPenalty: 0.7,
  topicPenalty: 0.7,
};

const testState = vi.hoisted(() => ({
  rootStore: {
    authStore: { isSignedIn: true },
    accountStore: { activeAccount: { did: "did:plc:test" } },
    feedStore: {
      isLoading: false,
      feedListLoadState: "loaded",
      feedList: [] as Array<{ requestId: string; generatedAt: string; feedName: string }>,
      currentRequestId: null as string | null,
      currentFilteringCounts: null,
      currentGeneratorDiagnostics: [] as GeneratorDiagnostic[],
      filteringCountsByRequest: {},
      error: null as string | null,
      items: [] as FeedItemView[],
      allItems: [] as FeedItemView[],
      topRankScore: null as number | null,
      currentPage: 1,
      totalPages: 0,
      totalCount: 0,
      postsPerPage: 20,
      itemByUri(uri: string): FeedItemView | null {
        return this.allItems.find((item) => item.atUri === uri) ?? null;
      },
      loadFeedList: vi.fn(),
      refreshFeedIfNew: vi.fn(),
      loadFeedDetail: vi.fn(),
      retryBlockCheck: vi.fn(),
      goToPage: vi.fn(),
      setPostsPerPage: vi.fn(),
    },
    uiStore: {
      selectedAlgorithm: "your-feed",
      selectedItemUri: null,
      setSelectedAlgorithm: vi.fn(),
      clearSelectedAlgorithm: vi.fn(),
      toggleSelectedItem: vi.fn(),
    },
    preferencesStore: {
      valuesFor: vi.fn(),
      supportsControl: vi.fn(),
    },
    services: { analyticsService: { capture: vi.fn() } },
  },
}));

vi.mock("../main", () => ({
  getRootStore: () => testState.rootStore,
}));

import "../pages/feed-page";
import type { FeedPage } from "../pages/feed-page";

const ITEMS = transformFeedItems((sampleFixture as unknown as { items: ApiFeedItem[] }).items);
const DIAGNOSTICS: GeneratorDiagnostic[] = [
  { name: "followed_users", weight: 0.3 } as GeneratorDiagnostic,
];

function firstItem(): FeedItemView {
  const item = ITEMS[0];
  if (!item) throw new Error("Fixture has no posts");
  return item;
}

async function mountPage(whyUri: string | null, parent?: HTMLElement): Promise<FeedPage> {
  const element = document.createElement("feed-page");
  element.whyUri = whyUri;
  (parent ?? document.body).appendChild(element);
  if (parent) document.body.appendChild(parent);
  await element.updateComplete;
  return element;
}

describe("FeedPage: Why am I seeing this post?", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    window.location.hash = "";
    window.history.replaceState(null, "");
    const { feedStore, uiStore, preferencesStore, services } = testState.rootStore;
    feedStore.isLoading = false;
    feedStore.feedListLoadState = "loaded";
    feedStore.feedList = [
      { requestId: "request-1", generatedAt: "2026-12-10T10:00:00Z", feedName: "your-feed" },
    ];
    feedStore.currentRequestId = "request-1";
    feedStore.currentGeneratorDiagnostics = DIAGNOSTICS;
    feedStore.items = ITEMS.slice(0, 2);
    feedStore.allItems = ITEMS;
    feedStore.topRankScore = 2.5;
    feedStore.refreshFeedIfNew.mockReset();
    feedStore.refreshFeedIfNew.mockResolvedValue(false);
    uiStore.selectedAlgorithm = "your-feed";
    preferencesStore.valuesFor.mockReset();
    preferencesStore.valuesFor.mockReturnValue(PREFERENCES);
    preferencesStore.supportsControl.mockReset();
    preferencesStore.supportsControl.mockReturnValue(true);
    services.analyticsService.capture.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    window.location.hash = "";
    window.history.replaceState(null, "");
  });

  it("opens the screen from a card's Full explanation", async () => {
    const element = await mountPage(null);
    const item = firstItem();

    element.shadowRoot
      ?.querySelector("feed-view")
      ?.dispatchEvent(
        new CustomEvent("open-why", { bubbles: true, composed: true, detail: { uri: item.atUri } }),
      );

    expect(window.location.hash).toBe(`#/feed/your-feed?why=${encodeURIComponent(item.atUri)}`);
  });

  describe("history", () => {
    function pressBack(element: FeedPage): void {
      const screen = element.shadowRoot?.querySelector("why-this-post");
      if (screen) {
        screen.dispatchEvent(new CustomEvent("back", { bubbles: true, composed: true }));
      } else {
        element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn")?.click();
      }
    }

    it("marks the entry of a screen opened from the list, keeping other state", async () => {
      window.history.replaceState({ other: 1 }, "");
      const element = await mountPage(null);
      element.shadowRoot
        ?.querySelector("feed-view")
        ?.dispatchEvent(
          new CustomEvent("open-why", {
            bubbles: true,
            composed: true,
            detail: { uri: firstItem().atUri },
          }),
        );

      expect(window.history.state).toEqual({ other: 1, whyFromList: true });
    });

    it("steps back in history when the screen was opened from the list", async () => {
      const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
      window.history.replaceState({ whyFromList: true }, "");
      window.location.hash = "#/feed/your-feed?why=x";
      window.history.replaceState({ whyFromList: true }, "");
      const element = await mountPage(firstItem().atUri);

      pressBack(element);

      expect(back).toHaveBeenCalledTimes(1);
      expect(window.location.hash).toBe("#/feed/your-feed?why=x");
    });

    it("sets the list route for a deep link or a reload, adding no history step back", async () => {
      const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
      const element = await mountPage(firstItem().atUri);

      pressBack(element);

      expect(back).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("#/feed/your-feed");
    });

    it("uses the same two paths from the not-found state", async () => {
      const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
      const missing = "at://did:plc:gone/app.bsky.feed.post/1";

      const deepLink = await mountPage(missing);
      pressBack(deepLink);
      expect(back).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("#/feed/your-feed");
      deepLink.remove();

      window.history.replaceState({ whyFromList: true }, "");
      const fromList = await mountPage(missing);
      pressBack(fromList);
      expect(back).toHaveBeenCalledTimes(1);
    });

    it("keeps the marker when the page is rebuilt after a trip to Tune and back", async () => {
      const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
      const first = await mountPage(null);
      first.shadowRoot
        ?.querySelector("feed-view")
        ?.dispatchEvent(
          new CustomEvent("open-why", {
            bubbles: true,
            composed: true,
            detail: { uri: firstItem().atUri },
          }),
        );
      first.remove();

      // Tune replaced the page; browser Back builds a fresh one on the same entry.
      const rebuilt = await mountPage(firstItem().atUri);
      pressBack(rebuilt);

      expect(back).toHaveBeenCalledTimes(1);
    });
  });

  it("shows the screen instead of the header, tabs and list, with the load's data", async () => {
    const item = firstItem();
    const element = await mountPage(item.atUri);

    const screen = element.shadowRoot?.querySelector("why-this-post");
    expect(screen).not.toBeNull();
    expect(screen?.item).toBe(item);
    expect(screen?.topRankScore).toBe(2.5);
    expect(screen?.generatorDiagnostics).toBe(DIAGNOSTICS);
    expect(screen?.algorithmId).toBe("your-feed");
    expect(screen?.preferences).toBe(PREFERENCES);
    expect(screen?.supportsPolitics).toBe(true);
    expect(testState.rootStore.preferencesStore.supportsControl).toHaveBeenCalledWith(
      "your-feed",
      "politics",
    );
    expect(element.shadowRoot?.querySelector(".sticky-header-wrapper")).toBeNull();
    expect(element.shadowRoot?.querySelector("feed-tabs")).toBeNull();
    expect(element.shadowRoot?.querySelector("feed-view")).toBeNull();
    expect(element.shadowRoot?.querySelector("pagination-control")).toBeNull();
  });

  it("passes a feed without a Politics control through", async () => {
    testState.rootStore.preferencesStore.supportsControl.mockReturnValue(false);
    const element = await mountPage(firstItem().atUri);
    expect(element.shadowRoot?.querySelector("why-this-post")?.supportsPolitics).toBe(false);
  });

  it("finds a post that is on a later page of the list", async () => {
    const later = ITEMS[ITEMS.length - 1];
    if (!later || ITEMS.length < 3) throw new Error("Fixture needs at least three posts");
    const element = await mountPage(later.atUri);
    expect(element.shadowRoot?.querySelector("why-this-post")?.item).toBe(later);
  });

  it("goes back to the list route", async () => {
    const element = await mountPage(firstItem().atUri);
    element.shadowRoot
      ?.querySelector("why-this-post")
      ?.dispatchEvent(new CustomEvent("back", { bubbles: true, composed: true }));
    expect(window.location.hash).toBe("#/feed/your-feed");
  });

  it.each(["source", "tone", "politics", "author", "topic"] as const)(
    "opens Tune at the %s control",
    async (control) => {
      const element = await mountPage(firstItem().atUri);
      element.shadowRoot
        ?.querySelector("why-this-post")
        ?.dispatchEvent(
          new CustomEvent("open-setting", { bubbles: true, composed: true, detail: { control } }),
        );
      expect(window.location.hash).toBe(`#/settings/your-feed?tune=${control}`);
    },
  );

  it("captures Open in Bluesky with the card's event and no post content", async () => {
    const item = firstItem();
    const element = await mountPage(item.atUri);
    element.shadowRoot
      ?.querySelector("why-this-post")
      ?.dispatchEvent(
        new CustomEvent("bluesky-opened", { bubbles: true, composed: true, detail: { item } }),
      );

    const { capture } = testState.rootStore.services.analyticsService;
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("postOpenedInBluesky", {
      item_uri: item.atUri,
      feed_name: "your-feed",
      final_position: item.finalPosition,
    });
    expect(JSON.stringify(capture.mock.calls)).not.toContain(item.content);
  });

  it.each([
    ["the load is running", { isLoading: true, feedListLoadState: "loaded" as const }],
    ["the feed list has not started", { isLoading: false, feedListLoadState: "idle" as const }],
    ["the feed list is loading", { isLoading: false, feedListLoadState: "loading" as const }],
  ])("shows the loader with Back while %s", async (_label, state) => {
    const { feedStore } = testState.rootStore;
    feedStore.isLoading = state.isLoading;
    feedStore.feedListLoadState = state.feedListLoadState;
    feedStore.allItems = [];
    const element = await mountPage(firstItem().atUri);

    expect(element.shadowRoot?.querySelector("why-this-post")).toBeNull();
    expect(element.shadowRoot?.querySelector(".loader-container")?.textContent).toContain(
      "Loading feed",
    );
    expect(element.shadowRoot?.querySelector(".why-missing-text")).toBeNull();
    element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn")?.click();
    expect(window.location.hash).toBe("#/feed/your-feed");
  });

  it.each(["loaded", "error"] as const)(
    "says the post is gone once the list is %s without it, with Back",
    async (feedListLoadState) => {
      testState.rootStore.feedStore.feedListLoadState = feedListLoadState;
      const element = await mountPage("at://did:plc:gone/app.bsky.feed.post/1");

      expect(element.shadowRoot?.querySelector("why-this-post")).toBeNull();
      expect(element.shadowRoot?.querySelector(".loader-container")).toBeNull();
      expect(element.shadowRoot?.querySelector(".why-missing-text")?.textContent.trim()).toBe(
        "This post isn’t in your latest feed any more.",
      );
      const back = element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn");
      expect(back?.getAttribute("aria-label")).toBe("Back from Why am I seeing this post?");
      back?.click();
      expect(window.location.hash).toBe("#/feed/your-feed");
    },
  );

  it("starts the screen at the top and puts the list back where it was", async () => {
    const scrollContainer = document.createElement("main");
    const element = await mountPage(null, scrollContainer);
    scrollContainer.scrollTop = 600;

    element.whyUri = firstItem().atUri;
    await element.updateComplete;
    expect(scrollContainer.scrollTop).toBe(0);

    element.whyUri = null;
    await element.updateComplete;
    await vi.waitFor(() => {
      expect(scrollContainer.scrollTop).toBe(600);
    });
    expect(element.shadowRoot?.querySelector("feed-view")).not.toBeNull();
  });

  describe("heading", () => {
    it("has one h1, the Back button, in the loading and not-found notes", async () => {
      const { feedStore } = testState.rootStore;
      feedStore.allItems = [];
      for (const state of [
        { isLoading: true, feedListLoadState: "loading" as const },
        { isLoading: false, feedListLoadState: "loaded" as const },
      ]) {
        feedStore.isLoading = state.isLoading;
        feedStore.feedListLoadState = state.feedListLoadState;
        const element = await mountPage("at://did:plc:gone/app.bsky.feed.post/1");

        const h1s = element.shadowRoot?.querySelectorAll("h1") ?? [];
        expect(h1s).toHaveLength(1);
        expect(h1s[0]?.querySelector("button.why-back-btn")).not.toBeNull();
        expect(h1s[0]?.textContent.replace(/\s+/g, " ").trim()).toBe("Why am I seeing this post?");
        element.remove();
      }
    });

    it("gives the note's title the full width, so it wraps only when it can't fit", () => {
      const ctor = customElements.get("feed-page") as typeof FeedPage;
      const css = ctor.styles.toString();
      const match = /(?:^|[},\s])\.why-title\s*\{([^}]*)\}/.exec(css);
      if (!match?.[1]) throw new Error("No rule for .why-title");
      expect(match[1]).toMatch(/align-self:\s*stretch/);
      expect(match[1]).toMatch(/min-width:\s*0/);
      expect(match[1]).not.toMatch(/align-self:\s*flex-start/);
      expect(match[1]).not.toMatch(/max-width/);
    });

    it("leaves the list's own h1 alone", async () => {
      const element = await mountPage(null);
      expect(element.shadowRoot?.querySelector("h1.header-title")?.textContent).toBe(
        "Why am I seeing these posts?",
      );
    });
  });

  describe("focus", () => {
    function deepActive(root: ShadowRoot | null | undefined): Element | null {
      let active: Element | null = root?.activeElement ?? null;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active;
    }

    function secondItem(): FeedItemView {
      const item = ITEMS[1];
      if (!item) throw new Error("Fixture needs two posts");
      return item;
    }

    it("focuses the screen's Back button when it opens", async () => {
      const element = await mountPage(firstItem().atUri);
      await vi.waitFor(() => {
        expect(deepActive(element.shadowRoot)?.classList.contains("back-btn")).toBe(true);
      });
      expect(element.shadowRoot?.activeElement?.tagName).toBe("WHY-THIS-POST");
    });

    it("focuses Back in the loading state, and again when the screen replaces it", async () => {
      const { feedStore } = testState.rootStore;
      feedStore.allItems = [];
      feedStore.isLoading = true;
      const element = await mountPage(firstItem().atUri);
      await vi.waitFor(() => {
        expect(deepActive(element.shadowRoot)?.classList.contains("why-back-btn")).toBe(true);
      });

      feedStore.allItems = ITEMS;
      feedStore.isLoading = false;
      element.requestUpdate();
      await element.updateComplete;
      await vi.waitFor(() => {
        expect(deepActive(element.shadowRoot)?.classList.contains("back-btn")).toBe(true);
      });
    });

    it("focuses Back in the not-found state, and keeps it when loading ends", async () => {
      const { feedStore } = testState.rootStore;
      feedStore.allItems = [];
      feedStore.isLoading = true;
      const element = await mountPage("at://did:plc:gone/app.bsky.feed.post/1");
      const back = element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn");
      expect(element.shadowRoot?.activeElement).toBe(back);

      feedStore.isLoading = false;
      element.requestUpdate();
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector(".why-missing-text")).not.toBeNull();
      expect(element.shadowRoot?.activeElement).toBe(back);
    });

    it("returns focus to that post's Full explanation button after Back", async () => {
      const post = secondItem();
      const element = await mountPage(null);
      element.whyUri = post.atUri;
      await element.updateComplete;

      element.shadowRoot
        ?.querySelector("why-this-post")
        ?.dispatchEvent(new CustomEvent("back", { bubbles: true, composed: true }));
      element.whyUri = null; // the route change that Back causes
      await element.updateComplete;

      await vi.waitFor(() => {
        const active = deepActive(element.shadowRoot);
        expect(active?.classList.contains("why-btn")).toBe(true);
        const card = element.shadowRoot
          ?.querySelector("feed-view")
          ?.shadowRoot?.querySelectorAll("feed-item-card")[1];
        expect(card?.item?.atUri).toBe(post.atUri);
        expect(card?.shadowRoot?.activeElement).toBe(active);
      });
    });

    it("restores the scroll position before it focuses, and does not scroll to the button", async () => {
      const scrollContainer = document.createElement("main");
      const element = await mountPage(null, scrollContainer);
      scrollContainer.scrollTop = 450;
      element.whyUri = secondItem().atUri;
      await element.updateComplete;
      const focus = vi.spyOn(HTMLElement.prototype, "focus");

      element.shadowRoot
        ?.querySelector("why-this-post")
        ?.dispatchEvent(new CustomEvent("back", { bubbles: true, composed: true }));
      element.whyUri = null;
      await element.updateComplete;

      const focusedWhyButton = (): number =>
        focus.mock.contexts.findIndex(
          (target) => target instanceof HTMLElement && target.classList.contains("why-btn"),
        );
      await vi.waitFor(() => {
        expect(focusedWhyButton()).toBeGreaterThanOrEqual(0);
      });
      expect(scrollContainer.scrollTop).toBe(450);
      expect(focus.mock.calls[focusedWhyButton()]?.[0]).toEqual({ preventScroll: true });
    });

    it("focuses the list's h1 when that post's card isn't on the page", async () => {
      const element = await mountPage(null);
      const gone = "at://did:plc:gone/app.bsky.feed.post/1";
      element.whyUri = gone;
      await element.updateComplete;

      element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn")?.click();
      element.whyUri = null;
      await element.updateComplete;

      await vi.waitFor(() => {
        expect(deepActive(element.shadowRoot)?.classList.contains("header-title")).toBe(true);
      });
      expect(element.shadowRoot?.querySelector(".header-title")?.getAttribute("tabindex")).toBe(
        "-1",
      );
    });

    it("focuses the list's h1 after Back from a deep link that isn't in the load", async () => {
      testState.rootStore.feedStore.allItems = [];
      const element = await mountPage("at://did:plc:gone/app.bsky.feed.post/1");
      element.shadowRoot?.querySelector<HTMLButtonElement>(".why-back-btn")?.click();
      element.whyUri = null;
      await element.updateComplete;

      await vi.waitFor(() => {
        expect(deepActive(element.shadowRoot)?.classList.contains("header-title")).toBe(true);
      });
    });

    it("leaves focus alone when the screen closes for any other reason", async () => {
      const element = await mountPage(null);
      element.whyUri = secondItem().atUri;
      await element.updateComplete;

      element.whyUri = null; // a menu link, say, not the Back button
      await element.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(deepActive(element.shadowRoot)).toBeNull();
    });
  });
});
