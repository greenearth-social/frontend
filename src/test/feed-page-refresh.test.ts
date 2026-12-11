import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItemView, FilteringCounts } from "../models/feed-debug-snapshot";

const testState = vi.hoisted(() => ({
  loadFeedList: vi.fn(),
  rootStore: {
    authStore: { isSignedIn: true },
    accountStore: { activeAccount: { did: "did:plc:test" } },
    feedStore: {
      isLoading: false,
      feedList: [] as Array<{
        requestId: string;
        generatedAt: string;
        feedName: "your-feed" | "best-of-friends" | "random";
      }>,
      currentRequestId: null as string | null,
      currentFilteringCounts: null as FilteringCounts | null,
      filteringCountsByRequest: {},
      error: null as string | null,
      items: [] as FeedItemView[],
      currentPage: 1,
      totalPages: 0,
      totalCount: 0,
      postsPerPage: 20,
      allItems: [] as FeedItemView[],
      topRankScore: null as number | null,
      currentGeneratorDiagnostics: [],
      loadFeedList: vi.fn(),
      refreshFeedIfNew: vi.fn(),
      loadFeedDetail: vi.fn(),
      retryBlockCheck: vi.fn(),
      goToPage: vi.fn(),
      setPostsPerPage: vi.fn(),
    },
    uiStore: {
      selectedAlgorithm: "random",
      selectedItemUri: null,
      setSelectedAlgorithm: vi.fn(),
      clearSelectedAlgorithm: vi.fn(),
      toggleSelectedItem: vi.fn(),
    },
    preferencesStore: {
      supportsControl: vi.fn(() => true),
      valuesFor: vi.fn(() => ({
        sourceWeights: {
          following: 0.3,
          networkLikes: 0.2,
          authorsTopics: 0.25,
          popular: 0.25,
          llm: 0,
        },
        freshness: 5,
        purpose: 0.5,
        politics: 1,
      })),
    },
    services: { analyticsService: { capture: vi.fn() } },
  },
}));

vi.mock("../main", () => ({
  getRootStore: () => testState.rootStore,
}));

import "../pages/feed-page";

function touchEvent(type: "touchstart" | "touchmove" | "touchend", x: number, y: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", {
    value: type === "touchend" ? [] : [{ clientX: x, clientY: y }],
  });
  return event;
}

describe("FeedPage pull to refresh", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    vi.stubGlobal("innerWidth", 375);
    testState.rootStore.feedStore.isLoading = false;
    testState.rootStore.feedStore.feedList = [];
    testState.rootStore.feedStore.items = [];
    testState.rootStore.feedStore.allItems = [];
    testState.rootStore.feedStore.totalCount = 0;
    testState.rootStore.feedStore.currentGeneratorDiagnostics = [];
    testState.rootStore.feedStore.currentRequestId = null;
    testState.rootStore.feedStore.currentFilteringCounts = null;
    testState.rootStore.feedStore.error = null;
    testState.rootStore.authStore.isSignedIn = true;
    testState.rootStore.accountStore.activeAccount.did = "did:plc:test";
    testState.rootStore.uiStore.selectedAlgorithm = "random";
    testState.rootStore.feedStore.loadFeedList.mockReset();
    testState.rootStore.feedStore.refreshFeedIfNew.mockReset();
    testState.rootStore.feedStore.refreshFeedIfNew.mockResolvedValue(false);
    testState.rootStore.feedStore.retryBlockCheck.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("offers a block-check retry for a snapshot with zero verified posts", async () => {
    const { feedStore } = testState.rootStore;
    feedStore.currentRequestId = "r1";
    feedStore.currentFilteringCounts = {
      storedItemCount: 2,
      displayedItemCount: 0,
      publiclyFilteredCount: 0,
      unavailableCount: 0,
      blockCheckUnavailableCount: 2,
    };
    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;

    const warning = element.shadowRoot?.querySelector(".block-check-warning");
    expect(warning?.textContent).toContain("Bluesky’s block check couldn’t finish.");
    warning?.querySelector<HTMLButtonElement>("button")?.click();
    expect(feedStore.retryBlockCheck).toHaveBeenCalledOnce();
  });

  describe("title, subtitle and column", () => {
    async function render() {
      const element = document.createElement("feed-page");
      document.body.appendChild(element);
      await element.updateComplete;
      return element;
    }
    const clean = (text: string | null | undefined): string =>
      (text ?? "").replace(/\s+/g, " ").trim();

    it("puts the approved subtitle under the title, above the tabs", async () => {
      const root = (await render()).shadowRoot;
      const header = root?.querySelector(".sticky-header-wrapper .column");
      expect(clean(header?.querySelector("h1.header-title")?.textContent)).toBe(
        "Why am I seeing these posts?",
      );
      expect(clean(header?.querySelector(".header-subtitle")?.textContent)).toBe(
        "Your recent MySky feed loads. Pick one to see where its posts came from.",
      );
      const order = Array.from(
        header?.querySelectorAll("h1.header-title, .header-subtitle, feed-tabs") ?? [],
      ).map((node) => node.tagName.toLowerCase() + (node.className ? `.${node.className}` : ""));
      expect(order).toEqual(["h1.header-title", "p.header-subtitle", "feed-tabs"]);
    });

    it("holds the title, subtitle, tabs, mix card and list in one centred column each", async () => {
      const { feedStore } = testState.rootStore;
      testState.rootStore.uiStore.selectedAlgorithm = "your-feed";
      const items = [
        {
          atUri: "at://1",
          generators: [{ name: "popularity", score: 1 }],
        } as unknown as FeedItemView,
      ];
      feedStore.allItems = items;
      feedStore.items = items;
      feedStore.totalCount = 1;
      const root = (await render()).shadowRoot;
      const columns = Array.from(root?.querySelectorAll(".column") ?? []);
      expect(columns).toHaveLength(2);
      expect(columns[0]?.querySelector("feed-tabs")).not.toBeNull();
      expect(columns[1]?.querySelector("source-mix-card")).not.toBeNull();
      expect(columns[1]?.querySelector("feed-view")).not.toBeNull();
      expect(columns[1]?.querySelector("pagination-control")).not.toBeNull();
    });

    it("limits the column to 720px, centred, and lets it shrink at 320px", async () => {
      const element = await render();
      const css = (element.constructor as unknown as { styles: { cssText: string } }).styles
        .cssText;
      const rule = /\.column\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
      expect(rule).toMatch(/max-width:\s*720px/);
      expect(rule).toMatch(/margin-inline:\s*auto/);
      expect(rule).toMatch(/width:\s*100%/);
      expect(rule).toMatch(/min-width:\s*0/);
      expect(rule).toMatch(/box-sizing:\s*border-box/);
      const subtitle = /\.header-subtitle\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
      expect(subtitle).toMatch(/overflow-wrap:\s*anywhere/);
      expect(subtitle).toMatch(/color:\s*var\(--color-text-muted\)/);
    });

    // happy-dom has no layout, so the wrapping is checked in the stylesheet.
    function rulesFor(selector: string, css: string): string {
      const pattern = new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "g");
      return Array.from(css.matchAll(pattern), (match) => match[1] ?? "").join("\n");
    }

    it("lets the title wrap onto two lines instead of cutting it with an ellipsis", async () => {
      const element = await render();
      const css = (element.constructor as unknown as { styles: { cssText: string } }).styles
        .cssText;
      const title = rulesFor(".header-title", css);
      expect(title).toMatch(/-webkit-line-clamp:\s*2/);
      expect(title).toMatch(/(?<!-webkit-)line-clamp:\s*2/);
      expect(title).toMatch(/display:\s*-webkit-box/);
      expect(title).toMatch(/-webkit-box-orient:\s*vertical/);
      expect(title).toMatch(/overflow:\s*hidden/);
      expect(title).toMatch(/overflow-wrap:\s*anywhere/);
      expect(title).not.toMatch(/white-space:\s*nowrap/);
      expect(title).not.toMatch(/text-overflow/);
    });

    it("keeps the menu button on the first line by aligning the row to the top", async () => {
      const element = await render();
      const css = (element.constructor as unknown as { styles: { cssText: string } }).styles
        .cssText;
      const row = rulesFor(".header-row", css);
      expect(row).toMatch(/align-items:\s*flex-start/);
      expect(row).not.toMatch(/align-items:\s*center/);
    });
  });

  describe("source breakdown button", () => {
    const BUTTON = 'button[aria-label="View source breakdown"]';

    async function render() {
      testState.rootStore.uiStore.selectedAlgorithm = "your-feed";
      testState.rootStore.feedStore.currentRequestId = "r1";
      const element = document.createElement("feed-page");
      document.body.appendChild(element);
      await element.updateComplete;
      return element;
    }

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("shows in development for a feed that has a breakdown", async () => {
      // Vitest runs with import.meta.env.DEV true.
      const element = await render();
      expect(element.shadowRoot?.querySelector(BUTTON)).not.toBeNull();
    });

    it("is not rendered outside development", async () => {
      vi.stubEnv("DEV", false);
      const element = await render();
      expect(element.shadowRoot?.querySelector(BUTTON)).toBeNull();
    });

    it("is not rendered for the Random feed, even in development", async () => {
      const element = document.createElement("feed-page");
      testState.rootStore.uiStore.selectedAlgorithm = "random";
      testState.rootStore.feedStore.currentRequestId = "r1";
      document.body.appendChild(element);
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(BUTTON)).toBeNull();
    });
  });

  describe("Where these posts came from card", () => {
    function post(uri: string, generator: string): FeedItemView {
      return {
        atUri: uri,
        postUrl: null,
        finalPosition: 1,
        author: "@author.test",
        displayName: "Author",
        avatarUrl: null,
        createdAt: "",
        content: "Post",
        mediaLabels: [],
        imageUrls: [],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCard: null,
        generators: [{ name: generator, score: 1 }],
        rankPosition: null,
        rankScore: null,
        afterRankPosition: null,
        modelScores: [],
        diversification: null,
        replyCount: 0,
        repostCount: 0,
        likeCount: 0,
      };
    }

    function load(algorithm: string, items: FeedItemView[]): void {
      const { feedStore, uiStore } = testState.rootStore;
      uiStore.selectedAlgorithm = algorithm;
      feedStore.allItems = items;
      feedStore.items = items;
      feedStore.totalCount = items.length;
      feedStore.currentRequestId = "r1";
      feedStore.currentGeneratorDiagnostics = [
        {
          name: "followed_users",
          weight: 0.5,
          requestedCount: 50,
          returnedCount: 20,
          contributedCount: 2,
          status: "success",
          reason: null,
          mode: "primary",
        },
      ] as never[];
    }

    async function render() {
      const element = document.createElement("feed-page");
      document.body.appendChild(element);
      await element.updateComplete;
      return element;
    }

    it("shows the mix of the whole load above the list", async () => {
      // Every post of the load counts, not only the posts on this page.
      const all = [
        post("at://1", "followed_users"),
        post("at://2", "followed_users"),
        post("at://3", "popularity"),
        post("at://4", "popularity"),
      ];
      load("your-feed", all);
      testState.rootStore.feedStore.items = all.slice(0, 1);

      const element = await render();
      const card = element.shadowRoot?.querySelector("source-mix-card");
      expect(card).not.toBeNull();
      const root = card?.shadowRoot;
      expect(root?.querySelector(".sentence")?.textContent).toContain(
        "MySky found about 20 posts and showed you the best 4. Share of those 4 by source:",
      );
      expect(
        Array.from(root?.querySelectorAll(".legend-row") ?? []).map((row) =>
          row.textContent.replace(/\s+/g, " ").trim(),
        ),
      ).toEqual(["Following 50%", "Popular 50%"]);
      const order = Array.from(element.shadowRoot?.querySelectorAll("source-mix-card, feed-view") ?? []).map(
        (node) => node.tagName.toLowerCase(),
      );
      expect(order).toEqual(["source-mix-card", "feed-view"]);
    });

    it("is not shown on Random", async () => {
      load("random", [post("at://1", "random_posts")]);
      const element = await render();
      expect(element.shadowRoot?.querySelector("source-mix-card")).toBeNull();
      expect(element.shadowRoot?.querySelector("feed-view")).not.toBeNull();
    });

    it("is not shown for an empty load", async () => {
      load("your-feed", []);
      const element = await render();
      expect(element.shadowRoot?.querySelector("source-mix-card")).toBeNull();
    });

    it("is not shown while the first load is coming in", async () => {
      load("your-feed", []);
      testState.rootStore.feedStore.isLoading = true;
      const element = await render();
      expect(element.shadowRoot?.querySelector("source-mix-card")).toBeNull();
    });
  });

  it("keeps a pending empty-to-populated feed switch in the loading state", async () => {
    vi.useFakeTimers();
    try {
      testState.rootStore.feedStore.isLoading = true;
      testState.rootStore.feedStore.items = [];
      const element = document.createElement("feed-page");
      document.body.appendChild(element);
      await element.updateComplete;

      await vi.advanceTimersByTimeAsync(1_500);
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector(".loader-container")?.textContent).toContain(
        "Loading feed",
      );
      expect(element.shadowRoot?.textContent).not.toContain("No posts found");
      expect(element.shadowRoot?.querySelector("feed-view")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refreshes the feed selected by the current route after a downward pull", async () => {
    let finishRefresh: (() => void) | undefined;
    testState.rootStore.feedStore.loadFeedList.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    const scrollContainer = document.createElement("main");
    const element = document.createElement("feed-page");
    scrollContainer.appendChild(element);
    document.body.appendChild(scrollContainer);
    await element.updateComplete;

    const header = element.shadowRoot?.querySelector(".sticky-header-wrapper");
    const gestureSurface = header?.parentElement;
    if (!gestureSurface) throw new Error("Feed gesture surface did not render");

    gestureSurface.dispatchEvent(touchEvent("touchstart", 100, 10));
    gestureSurface.dispatchEvent(touchEvent("touchmove", 102, 140));
    gestureSurface.dispatchEvent(touchEvent("touchend", 102, 140));
    await element.updateComplete;

    expect(testState.rootStore.feedStore.loadFeedList).toHaveBeenCalledWith({
      feedName: "random",
      force: true,
    });
    expect(element.shadowRoot?.querySelector(".pull-refresh")?.textContent).toContain(
      "Refreshing snapshots",
    );

    finishRefresh?.();
    await vi.waitFor(() => {
      expect(element.shadowRoot?.querySelector<HTMLElement>(".pull-refresh")?.style.height).toBe(
        "0px",
      );
    });
  });

  it("checks for a newer served snapshot when the WAIST route mounts", async () => {
    testState.rootStore.feedStore.feedList = [
      {
        requestId: "random-current",
        generatedAt: "2026-08-24T12:00:00Z",
        feedName: "random",
      },
    ];
    testState.rootStore.feedStore.refreshFeedIfNew.mockResolvedValue(false);

    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await vi.waitFor(() => {
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledWith(
        "random",
        "random-current",
      );
    });
  });

  it("treats an in-progress activation load as the initial sync", async () => {
    vi.useFakeTimers();
    testState.rootStore.feedStore.isLoading = true;
    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await vi.advanceTimersByTimeAsync(0);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).not.toHaveBeenCalled();

    testState.rootStore.feedStore.isLoading = false;
    element.requestUpdate();
    await element.updateComplete;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("removes the manual refresh button and preserves visible posts during lifecycle sync", async () => {
    testState.rootStore.feedStore.items = [
      {
        atUri: "at://visible",
        postUrl: null,
        finalPosition: 1,
        author: "@author.test",
        displayName: "Author",
        avatarUrl: null,
        createdAt: "",
        content: "Visible post",
        mediaLabels: [],
        imageUrls: [],
        videoUrl: null,
        videoThumbnailUrl: null,
        linkCard: null,
        generators: [],
        rankPosition: null,
        rankScore: null,
        afterRankPosition: null,
        modelScores: [],
        diversification: null,
        replyCount: 0,
        repostCount: 0,
        likeCount: 0,
      },
    ];
    testState.rootStore.feedStore.currentRequestId = "random-old";
    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;

    await vi.waitFor(() => {
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledWith("random", null);
      expect(element.shadowRoot?.querySelector("feed-view")).not.toBeNull();
    });
    expect(
      element.shadowRoot?.querySelector('button[aria-label="Refresh feed history"]'),
    ).toBeNull();
    expect(element.shadowRoot?.querySelector(".refresh-status")).toBeNull();
  });

  it("coalesces lifecycle events and never starts periodic polling", async () => {
    vi.useFakeTimers();
    const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      const element = document.createElement("feed-page");
      document.body.appendChild(element);
      await element.updateComplete;
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new PageTransitionEvent("pageshow"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(2);

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(2);

      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(3);
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, "visibilityState", originalVisibility);
      } else {
        Reflect.deleteProperty(document, "visibilityState");
      }
      vi.useRealTimers();
    }
  });

  it("queues one trailing lifecycle sync while another sync is running", async () => {
    vi.useFakeTimers();
    let finishFirst: ((value: boolean) => void) | undefined;
    testState.rootStore.feedStore.refreshFeedIfNew.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finishFirst = resolve;
        }),
    );
    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await vi.advanceTimersByTimeAsync(0);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new PageTransitionEvent("pageshow"));
    await vi.advanceTimersByTimeAsync(0);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(1);

    finishFirst?.(false);
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("synchronizes again when the selected feed or account changes", async () => {
    testState.rootStore.feedStore.feedList = [
      {
        requestId: "random-current",
        generatedAt: "2026-08-24T12:00:00Z",
        feedName: "random",
      },
      {
        requestId: "mysky-current",
        generatedAt: "2026-08-25T12:00:00Z",
        feedName: "your-feed",
      },
    ];
    const element = document.createElement("feed-page");
    document.body.appendChild(element);
    await element.updateComplete;
    await vi.waitFor(() => {
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledWith(
        "random",
        "random-current",
      );
    });

    testState.rootStore.feedStore.refreshFeedIfNew.mockClear();
    testState.rootStore.uiStore.selectedAlgorithm = "your-feed";
    element.requestUpdate();
    await element.updateComplete;
    await vi.waitFor(() => {
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledWith(
        "your-feed",
        "mysky-current",
      );
    });

    testState.rootStore.feedStore.refreshFeedIfNew.mockClear();
    testState.rootStore.accountStore.activeAccount.did = "did:plc:other";
    element.requestUpdate();
    await element.updateComplete;
    await vi.waitFor(() => {
      expect(testState.rootStore.feedStore.refreshFeedIfNew).toHaveBeenCalledWith(
        "your-feed",
        "mysky-current",
      );
    });
  });
});
