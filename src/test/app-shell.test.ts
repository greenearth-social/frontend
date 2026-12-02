import { beforeEach, describe, expect, it, vi } from "vitest";

const testState = vi.hoisted(() => ({
  rootStore: {
    authStore: {
      isInitialized: true,
      isSignedIn: true,
      currentUser: { uid: "did:plc:alice" },
      signInWithCustomToken: vi.fn<() => Promise<void>>(),
      signOut: vi.fn<() => Promise<void>>(),
    },
    accountStore: {
      activeAccount: {
        displayName: "Alice",
        handle: "alice.test",
      },
    },
    feedStore: {
      feedList: [
        {
          requestId: "r1",
          generatedAt: new Date().toISOString(),
          feedName: "your-feed",
          generatorDiagnostics: [],
        },
        {
          requestId: "r2",
          generatedAt: new Date().toISOString(),
          feedName: "best-of-friends",
          generatorDiagnostics: [],
        },
      ],
      items: [],
      feedListLoadState: "loading",
      isLoading: true,
      error: null,
      currentRequestId: null,
      currentApiReleaseSha: null,
      filteringCountsByRequest: {},
      currentPage: 1,
      totalPages: 1,
      totalCount: 0,
      postsPerPage: 20,
      loadFeedList: vi.fn(),
      loadFeedDetail: vi.fn(),
      clearFeedDetail: vi.fn(),
    },
    uiStore: {
      selectedItemUri: null,
      selectedAlgorithm: "your-feed" satisfies "your-feed" | "best-of-friends" | "random",
      setSelectedAlgorithm: vi.fn(),
      clearSelectedAlgorithm: vi.fn(),
    },
    preferencesStore: {
      values: {
        sourceWeights: {
          following: 0.3,
          networkLikes: 0.2,
          authorsTopics: 0.25,
          popular: 0.25,
          llm: 0,
        },
        freshness: 5,
        politics: 1,
        purpose: 0.5,
      },
      valuesFor() {
        return this.values;
      },
      supportsControl(
        feedName: "your-feed" | "best-of-friends" | "random",
        control: "source_weights" | "freshness" | "politics" | "purpose",
      ) {
        if (control === "source_weights") return feedName === "your-feed";
        if (control === "purpose" || control === "politics") return feedName !== "random";
        return true;
      },
      engagingWeightFor() {
        return 1 - this.values.purpose;
      },
      constructiveWeightFor() {
        return this.values.purpose;
      },
      load: vi.fn().mockResolvedValue(undefined),
    },
    feedbackStore: {
      mode: "test",
      unavailableReason: null,
      unavailableReasonFor: vi.fn().mockReturnValue(null),
    },
    services: {
      feedApiService: {
        markSettingsVisited: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      },
      analyticsService: {
        identify: vi.fn(),
        capture: vi.fn(),
      },
    },
  },
}));

vi.mock("../main", () => ({
  getRootStore: () => testState.rootStore,
}));

import { AppShell } from "../components/app-shell";
import { ALGORITHMS } from "../constants/algorithms";

describe("AppShell authentication UI", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    window.location.hash = "/feed";
    testState.rootStore.authStore.isSignedIn = true;
    testState.rootStore.authStore.isInitialized = true;
    testState.rootStore.authStore.signOut.mockReset();
    testState.rootStore.authStore.signOut.mockResolvedValue(undefined);
    testState.rootStore.authStore.signInWithCustomToken.mockReset();
    testState.rootStore.authStore.signInWithCustomToken.mockResolvedValue(undefined);
    testState.rootStore.services.analyticsService.capture.mockReset();
    testState.rootStore.services.feedApiService.markSettingsVisited.mockReset();
    testState.rootStore.services.feedApiService.markSettingsVisited.mockResolvedValue(undefined);
    testState.rootStore.feedStore.feedListLoadState = "loading";
    testState.rootStore.feedStore.isLoading = true;
    testState.rootStore.feedStore.loadFeedList.mockReset();
  });

  it("centers the completing-sign-in state without relying on global utility styles", async () => {
    let finishSignIn: (() => void) | undefined;
    testState.rootStore.authStore.signInWithCustomToken.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishSignIn = resolve;
        }),
    );
    window.location.hash = "/auth/finish?token=test-token";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".auth-progress")?.textContent).toContain(
      "Completing sign in",
    );
    expect(AppShell.styles.cssText).toMatch(
      /\.auth-progress\s*\{[^}]*align-items:\s*center[^}]*justify-content:\s*center/s,
    );
    finishSignIn?.();
  });

  it("returns OAuth cancellation to the login form with a bounded message", async () => {
    testState.rootStore.authStore.isSignedIn = false;
    window.location.hash =
      "/auth/finish?error=access_denied&error_description=raw-provider-description";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(window.location.hash).toBe("#/feed");
      const feedPage = element.shadowRoot?.querySelector("feed-page");
      expect(feedPage?.shadowRoot?.querySelector("[role=alert]")?.textContent).toContain(
        "Sign in was canceled",
      );
    });
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "signInFailed",
      { failure_stage: "callback", error_category: "access_denied" },
    );
    expect(window.location.href).not.toContain("raw-provider-description");
  });

  it.each(["provider_error", "callback_failed", "unknown_error"])(
    "shows the generic login error for %s",
    async (error) => {
      testState.rootStore.authStore.isSignedIn = false;
      window.location.hash = `/auth/finish?error=${error}`;
      const element = document.createElement("app-shell");
      document.body.appendChild(element);

      await vi.waitFor(() => {
        const feedPage = element.shadowRoot?.querySelector("feed-page");
        expect(feedPage?.shadowRoot?.querySelector("[role=alert]")?.textContent).toContain(
          "We couldn't sign you in",
        );
      });
      expect(window.location.hash).toBe("#/feed");
    },
  );

  it("recovers a callback with no token instead of spinning forever", async () => {
    testState.rootStore.authStore.isSignedIn = false;
    window.location.hash = "/auth/finish";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(window.location.hash).toBe("#/feed");
      const feedPage = element.shadowRoot?.querySelector("feed-page");
      expect(feedPage?.shadowRoot?.querySelector("[role=alert]")?.textContent).toContain(
        "We couldn't sign you in",
      );
    });
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "signInFailed",
      { failure_stage: "callback", error_category: "missing_token" },
    );
  });

  it("preserves a direct route while persisted authentication is initializing", async () => {
    window.location.hash = "/settings/random";
    testState.rootStore.authStore.isInitialized = false;
    testState.rootStore.authStore.isSignedIn = false;
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe("#/settings/random");
    expect(element.shadowRoot?.querySelector(".auth-progress")?.textContent).toContain(
      "Loading your account",
    );

    testState.rootStore.authStore.isInitialized = true;
    testState.rootStore.authStore.isSignedIn = true;
    element.requestUpdate();
    await vi.waitFor(() => {
      expect(element.shadowRoot?.querySelector("settings-page")).not.toBeNull();
    });
    expect(window.location.hash).toBe("#/settings/your-feed");
  });

  it("preserves a Settings deep link while signed out", async () => {
    window.location.hash = "/settings/your-feed";
    testState.rootStore.authStore.isSignedIn = false;
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe("#/settings/your-feed");
    expect(element.shadowRoot?.querySelector("feed-page")).not.toBeNull();
    expect(element.shadowRoot?.querySelector("settings-page")).toBeNull();
  });

  it("routes desktop sidebar wheel gestures to the content panel", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const center = element.shadowRoot?.querySelector<HTMLElement>(".center-column");
    const sidebar = element.shadowRoot?.querySelector<HTMLElement>(".left-sidebar-desktop");
    if (!center || !sidebar) throw new Error("App shell columns did not render");
    center.scrollTop = 20;
    const sidebarWheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      composed: true,
      deltaY: 120,
    });

    sidebar.dispatchEvent(sidebarWheel);

    expect(center.scrollTop).toBe(140);
    expect(sidebarWheel.defaultPrevented).toBe(true);

    const contentWheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      composed: true,
      deltaY: 120,
    });
    center.dispatchEvent(contentWheel);
    expect(center.scrollTop).toBe(140);
    expect(contentWheel.defaultPrevented).toBe(false);

    const gutterWheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: -40,
    });
    element.dispatchEvent(gutterWheel);
    expect(center.scrollTop).toBe(100);
    expect(gutterWheel.defaultPrevented).toBe(true);

    const feedPage = element.shadowRoot?.querySelector("feed-page");
    await feedPage?.updateComplete;
    feedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;
    const drawerWheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 120,
    });
    element.dispatchEvent(drawerWheel);
    expect(center.scrollTop).toBe(100);
    expect(drawerWheel.defaultPrevented).toBe(false);
  });

  it("keeps navigation collapse state across pages and exposes compact logout", async () => {
    window.location.hash = "/feed/your-feed";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const shell = element.shadowRoot?.querySelector(".shell-container");
    const toggle = element.shadowRoot?.querySelector<HTMLButtonElement>(".desktop-sidebar-toggle");
    expect(toggle?.getAttribute("aria-label")).toBe("Collapse navigation");
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(shell?.classList.contains("sidebar-collapsed")).toBe(false);
    expect(AppShell.styles.cssText).toMatch(
      /\.desktop-sidebar-toggle\s*\{[^}]*top:\s*50%[^}]*height:\s*52px[^}]*border-radius:\s*6px[^}]*transform:\s*translateY\(-50%\)/s,
    );

    toggle?.click();
    await element.updateComplete;

    expect(shell?.classList.contains("sidebar-collapsed")).toBe(true);
    expect(toggle?.getAttribute("aria-label")).toBe("Expand navigation");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");

    element.shadowRoot
      ?.querySelector<HTMLAnchorElement>('.left-sidebar-desktop a[href="#/feedback/your-feed"]')
      ?.click();
    await vi.waitFor(() => {
      expect(window.location.hash).toBe("#/feedback/your-feed");
    });
    await element.updateComplete;
    expect(shell?.classList.contains("sidebar-collapsed")).toBe(true);
    expect(
      element.shadowRoot?.querySelector(".desktop-sidebar-toggle")?.getAttribute("aria-label"),
    ).toBe("Expand navigation");

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>(".left-sidebar-desktop .more-btn")
      ?.click();
    await element.updateComplete;
    const compactLogout = element.shadowRoot?.querySelector<HTMLButtonElement>(
      ".left-sidebar-desktop .logout-btn.compact",
    );
    expect(compactLogout?.getAttribute("aria-label")).toBe("Log out");
    expect(compactLogout?.querySelector("wa-icon")?.getAttribute("name")).toBe("lock");
    expect(AppShell.styles.cssText).toMatch(
      /\.logout-btn\s*\{[^}]*color:\s*var\(--bluesky-danger\)/s,
    );
  });

  it("closes the mobile drawer before signing out", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const feedPage = element.shadowRoot?.querySelector("feed-page");
    await feedPage?.updateComplete;
    feedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".drawer")?.classList.contains("open")).toBe(true);

    element.shadowRoot?.querySelector<HTMLButtonElement>(".drawer .more-btn")?.click();
    await element.updateComplete;
    testState.rootStore.authStore.signOut.mockImplementation(() => {
      expect(element.shadowRoot?.querySelector(".drawer")?.classList.contains("open")).toBe(false);
      return Promise.resolve();
    });
    element.shadowRoot?.querySelector<HTMLButtonElement>(".drawer .logout-btn")?.click();

    await vi.waitFor(() => {
      expect(testState.rootStore.authStore.signOut).toHaveBeenCalledOnce();
    });
  });

  it("keeps the mobile drawer open for feed selection and closes it for subpages", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const feedPage = element.shadowRoot?.querySelector("feed-page");
    await feedPage?.updateComplete;
    feedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;

    const drawer = element.shadowRoot?.querySelector<HTMLElement>(".drawer");
    expect(drawer?.classList.contains("open")).toBe(true);

    const drawerPages = drawer?.querySelector<HTMLElement>("#drawer-your-feed-pages");
    const drawerFeed = drawer?.querySelector<HTMLButtonElement>('.algo-btn[aria-label="MySky"]');
    drawerFeed?.click();
    await element.updateComplete;
    expect(drawerPages?.hidden).toBe(true);
    expect(drawer?.classList.contains("open")).toBe(true);
    drawerFeed?.click();
    await element.updateComplete;
    expect(drawerPages?.hidden).toBe(false);
    expect(window.location.hash).toBe("#/feed/your-feed");
    expect(drawer?.classList.contains("open")).toBe(true);

    element.shadowRoot
      ?.querySelector<HTMLAnchorElement>('.drawer a[href="#/settings/your-feed"]')
      ?.click();
    await element.updateComplete;
    expect(window.location.hash).toBe("#/settings/your-feed");
    expect(drawer?.classList.contains("open")).toBe(false);

    const settingsPage = element.shadowRoot?.querySelector("settings-page");
    await settingsPage?.updateComplete;
    settingsPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;
    expect(drawer?.classList.contains("open")).toBe(true);

    element.shadowRoot
      ?.querySelector<HTMLAnchorElement>('.drawer a[href="#/feedback/your-feed"]')
      ?.click();
    await element.updateComplete;
    expect(window.location.hash).toBe("#/feedback/your-feed");
    expect(drawer?.classList.contains("open")).toBe(false);

    const feedbackPage = element.shadowRoot?.querySelector("feedback-page");
    await feedbackPage?.updateComplete;
    feedbackPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;
    expect(drawer?.classList.contains("open")).toBe(true);

    element.shadowRoot
      ?.querySelector<HTMLAnchorElement>('.drawer a[href="#/feed/your-feed"]')
      ?.click();
    await element.updateComplete;
    expect(window.location.hash).toBe("#/feed/your-feed");
    expect(drawer?.classList.contains("open")).toBe(false);

    const reopenedFeedPage = element.shadowRoot?.querySelector("feed-page");
    await reopenedFeedPage?.updateComplete;
    reopenedFeedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;

    const viewFeed = drawer?.querySelector<HTMLAnchorElement>(
      ".feed-group.active-feed .view-feed-link",
    );
    expect(viewFeed?.getAttribute("href")).toBe(ALGORITHMS["your-feed"].blueskyUrl);
    viewFeed?.addEventListener("click", (event) => {
      event.preventDefault();
    });
    viewFeed?.click();
    await element.updateComplete;
    expect(drawer?.classList.contains("open")).toBe(false);

    reopenedFeedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;
    expect(drawer?.classList.contains("open")).toBe(true);

    drawer?.querySelector<HTMLButtonElement>(".drawer-close")?.click();
    await element.updateComplete;
    expect(drawer?.classList.contains("open")).toBe(false);
  });

  it.each(["/settings", "/feedback"])(
    "returns signed-out users from %s to the sign-in landing page",
    async (route) => {
      window.location.hash = route;
      testState.rootStore.authStore.signOut.mockImplementation(() => {
        testState.rootStore.authStore.isSignedIn = false;
        return Promise.resolve();
      });
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      element.shadowRoot
        ?.querySelector<HTMLButtonElement>(".left-sidebar-desktop .more-btn")
        ?.click();
      await element.updateComplete;
      element.shadowRoot
        ?.querySelector<HTMLButtonElement>(".left-sidebar-desktop .logout-btn")
        ?.click();

      await vi.waitFor(() => {
        expect(window.location.hash).toBe("#/feed");
        expect(element.shadowRoot?.querySelector(".left-sidebar-desktop")).toBeNull();
      });
      const feedPage = element.shadowRoot?.querySelector("feed-page");
      await feedPage?.updateComplete;
      expect(feedPage?.shadowRoot?.querySelector(".logged-out-page")).not.toBeNull();
      const logo = feedPage?.shadowRoot?.querySelector<HTMLImageElement>(".logged-out-logo");
      expect(logo?.getAttribute("src")).toBe("/assets/mysky-large.png");
      expect(logo?.getAttribute("width")).toBe("764");
      expect(logo?.getAttribute("height")).toBe("764");
      expect(feedPage?.shadowRoot?.querySelector("style")?.textContent).toContain(
        "width: min(52vw, 190px)",
      );
      expect(AppShell.styles.toString()).toMatch(
        /wa-icon\[name\^="algo-"\][^}]*width:\s*2\.25rem/s,
      );
    },
  );

  it("does not reload a successfully loaded empty feed list on later updates", async () => {
    testState.rootStore.feedStore.feedListLoadState = "idle";
    testState.rootStore.feedStore.isLoading = false;
    testState.rootStore.feedStore.loadFeedList.mockImplementation(() => {
      testState.rootStore.feedStore.feedListLoadState = "loaded";
      return Promise.resolve();
    });
    const element = document.createElement("app-shell");

    document.body.appendChild(element);
    await element.updateComplete;
    element.requestUpdate();
    await element.updateComplete;

    expect(testState.rootStore.feedStore.loadFeedList).toHaveBeenCalledOnce();
  });

  it("routes signed-in users to the Feedback page from the shared navigation", async () => {
    window.location.hash = "/feedback";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(
      Array.from(element.shadowRoot?.querySelectorAll(".nav-label") ?? []).map(
        (label) => label.textContent,
      ),
    ).toContain("Feedback");
    const page = element.shadowRoot?.querySelector("feedback-page");
    await page?.updateComplete;
    const form = page?.shadowRoot?.querySelector("feedback-form");

    expect(form?.prompt).toBe("We'd love to know what you think of MySky");
    expect(form?.selectedFeed).toBe("your-feed");
  });

  it("captures one Settings view when entering the route", async () => {
    window.location.hash = "/settings";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledOnce();
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "settingsViewed",
      {
        feed_name: "your-feed",
        feed_label: "GreenEarth",
      },
    );
    await vi.waitFor(() => {
      expect(
        testState.rootStore.services.feedApiService.markSettingsVisited,
      ).toHaveBeenCalledOnce();
    });

    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledOnce();
    expect(testState.rootStore.services.feedApiService.markSettingsVisited).toHaveBeenCalledOnce();
  });

  it("retries a failed Settings-visit signal after the user re-enters Settings", async () => {
    testState.rootStore.services.feedApiService.markSettingsVisited
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    window.location.hash = "/settings/your-feed";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;
    await vi.waitFor(() => {
      expect(
        testState.rootStore.services.feedApiService.markSettingsVisited,
      ).toHaveBeenCalledTimes(1);
    });

    window.location.hash = "/feed/your-feed";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await element.updateComplete;
    window.location.hash = "/settings/your-feed";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await element.updateComplete;

    await vi.waitFor(() => {
      expect(
        testState.rootStore.services.feedApiService.markSettingsVisited,
      ).toHaveBeenCalledTimes(2);
    });
  });

  it.each(["/controls", "/how-it-works"])(
    "redirects the legacy %s route to Settings",
    async (route) => {
      window.location.hash = route;
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      expect(window.location.hash).toBe("#/settings/your-feed");
      expect(element.shadowRoot?.querySelector("settings-page")).not.toBeNull();
      expect(
        Array.from(element.shadowRoot?.querySelectorAll(".nav-label") ?? []).map(
          (label) => label.textContent,
        ),
      ).toContain("Settings");
    },
  );

  it("captures a completed sign-in without exposing the callback token", async () => {
    window.location.hash = "/auth/finish?token=secret-token&return_url=/controls";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(testState.rootStore.authStore.signInWithCustomToken).toHaveBeenCalledWith(
        "secret-token",
      );
      expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
        "signInCompleted",
        {
          auth_method: "bluesky_oauth",
          return_route: "/settings/your-feed",
        },
      );
    });
    expect(
      JSON.stringify(testState.rootStore.services.analyticsService.capture.mock.calls),
    ).not.toContain("secret-token");
  });

  it("returns a sign-in aimed at a hidden feed to your feed", async () => {
    window.location.hash = "/auth/finish?token=secret-token&return_url=/settings/random";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
        "signInCompleted",
        {
          auth_method: "bluesky_oauth",
          return_route: "/settings/your-feed",
        },
      );
    });
    expect(window.location.hash).toBe("#/settings/your-feed");
  });

  it("captures a bounded callback failure", async () => {
    testState.rootStore.authStore.isSignedIn = false;
    testState.rootStore.authStore.signInWithCustomToken.mockRejectedValue(
      new Error("raw provider failure"),
    );
    window.location.hash = "/auth/finish?token=secret-token";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
        "signInFailed",
        {
          failure_stage: "callback",
          error_category: "token_exchange_failed",
        },
      );
    });
    expect(
      JSON.stringify(testState.rootStore.services.analyticsService.capture.mock.calls),
    ).not.toContain("raw provider failure");
    const feedPage = element.shadowRoot?.querySelector("feed-page");
    expect(feedPage?.shadowRoot?.querySelector("[role=alert]")?.textContent).toContain(
      "We couldn't sign you in",
    );
  });

  it("does not process the same in-flight callback twice", async () => {
    let finishSignIn: (() => void) | undefined;
    testState.rootStore.authStore.signInWithCustomToken.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishSignIn = resolve;
        }),
    );
    window.location.hash = "/auth/finish?token=secret-token";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await vi.waitFor(() => {
      expect(testState.rootStore.authStore.signInWithCustomToken).toHaveBeenCalledOnce();
    });

    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(testState.rootStore.authStore.signInWithCustomToken).toHaveBeenCalledOnce();
    finishSignIn?.();
  });
});

describe("AppShell algorithm selector", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    window.location.hash = "/feed";
    testState.rootStore.authStore.isSignedIn = true;
    testState.rootStore.authStore.isInitialized = true;
    testState.rootStore.uiStore.selectedAlgorithm = "your-feed";
    testState.rootStore.uiStore.setSelectedAlgorithm.mockReset();
    testState.rootStore.feedStore.loadFeedDetail.mockReset();
    testState.rootStore.feedStore.feedListLoadState = "loading";
    testState.rootStore.feedStore.isLoading = true;
    testState.rootStore.feedStore.loadFeedList.mockReset();
  });

  it("shows only your feed in the desktop sidebar and the drawer", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const root = element.shadowRoot;
    for (const surface of [".left-sidebar-desktop", ".drawer"]) {
      const buttons = Array.from(root?.querySelectorAll(`${surface} .algo-btn`) ?? []);
      expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["MySky"]);
      expect(root?.querySelectorAll(`${surface} .feed-group`)).toHaveLength(1);
    }
    expect(
      root?.querySelectorAll(
        '[href*="/best-of-friends"], [href*="/random"], [id*="best-of-friends"], [id*="random"]',
      ),
    ).toHaveLength(0);
    const ids = Array.from(root?.querySelectorAll<HTMLElement>("[id$='-pages']") ?? []).map(
      (node) => node.id,
    );
    expect(ids.sort()).toEqual(["desktop-your-feed-pages", "drawer-your-feed-pages"]);
  });

  it("renders a Bluesky View Feed link first in your feed group", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const groups = Array.from(
      element.shadowRoot?.querySelectorAll<HTMLElement>(".left-sidebar-desktop .feed-group") ?? [],
    );
    expect(groups).toHaveLength(1);

    const links = Array.from(
      groups[0]?.querySelectorAll<HTMLAnchorElement>(".feed-subnav > a") ?? [],
    );
    const viewFeed = links[0];

    expect(viewFeed?.classList.contains("view-feed-link")).toBe(true);
    expect(viewFeed?.textContent.trim()).toBe("View Feed");
    expect(viewFeed?.getAttribute("href")).toBe(ALGORITHMS["your-feed"].blueskyUrl);
    expect(viewFeed?.getAttribute("target")).toBe("_blank");
    expect(viewFeed?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(viewFeed?.querySelector("wa-icon:first-child")?.getAttribute("name")).toBe("bluesky");
    expect(viewFeed?.querySelector(".external-link-icon")?.getAttribute("name")).toBe(
      "external-link",
    );
    expect(links[1]?.textContent.trim()).toBe("Why Am I Seeing This?");
  });

  it("marks the active algorithm button", async () => {
    testState.rootStore.uiStore.selectedAlgorithm = "best-of-friends";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    // query within the desktop sidebar to avoid double-counting the drawer
    const active = element.shadowRoot?.querySelectorAll(
      ".left-sidebar-desktop .algo-row.active .algo-btn",
    );
    expect(active?.length).toBe(1);
    expect(active?.[0]?.getAttribute("aria-label")).toBe("MySky");
    expect(window.location.hash).toBe("#/feed/your-feed");
    expect(AppShell.styles.toString()).toMatch(
      /\.algo-row\.active\s*\{[^}]*background:\s*var\(--color-background-nav-current\)/s,
    );
    expect(AppShell.styles.toString()).toMatch(
      /\.algo-row\.active \.algo-label\s*\{[^}]*font-weight:\s*700/s,
    );
    expect(AppShell.styles.toString()).toMatch(
      /\.algo-btn\s*\{[^}]*gap:\s*0\.375rem[^}]*padding:\s*0\.625rem 0 0\.625rem 0\.375rem/s,
    );
  });

  it("opens your feed when the remembered feed is Best of Friends", async () => {
    testState.rootStore.uiStore.selectedAlgorithm = "best-of-friends";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe("#/feed/your-feed");
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).toHaveBeenCalledWith("your-feed");
    expect(testState.rootStore.feedStore.loadFeedDetail).toHaveBeenCalledWith("r1");
  });

  it.each(
    (["feed", "settings", "feedback"] as const).flatMap((page) =>
      (["best-of-friends", "random"] as const).map((feed) => ({ page, feed })),
    ),
  )("replaces #/$page/$feed with the your-feed URL", async ({ page, feed }) => {
    window.location.hash = `/${page}/${feed}`;
    testState.rootStore.uiStore.selectedAlgorithm = feed;
    const replaceState = vi.spyOn(window.history, "replaceState");
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe(`#/${page}/your-feed`);
    expect(replaceState).toHaveBeenCalledWith(
      window.history.state,
      "",
      expect.stringContaining(`#/${page}/your-feed`),
    );
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).toHaveBeenCalledWith("your-feed");
    expect(
      element.shadowRoot
        ?.querySelector('.left-sidebar-desktop .nav-link[aria-current="page"]')
        ?.getAttribute("href"),
    ).toBe(`#/${page}/your-feed`);
    replaceState.mockRestore();
  });

  it("does not render a Latest button in the algo selector", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const latestButtons = [...(element.shadowRoot?.querySelectorAll(".algo-btn") ?? [])].filter(
      (btn) => btn.textContent.includes("Latest"),
    );

    element.remove();
    expect(latestButtons).toHaveLength(0);
  });

  it("uses the canonical URL as the selected feed and page", async () => {
    window.location.hash = "/settings/your-feed";
    testState.rootStore.uiStore.selectedAlgorithm = "random";
    testState.rootStore.uiStore.setSelectedAlgorithm.mockImplementation(
      (id: "your-feed" | "best-of-friends" | "random") => {
        testState.rootStore.uiStore.selectedAlgorithm = id;
      },
    );
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const page = element.shadowRoot?.querySelector("settings-page");
    const activeLink = element.shadowRoot?.querySelector<HTMLAnchorElement>(
      '.left-sidebar-desktop .nav-link[aria-current="page"]',
    );
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).toHaveBeenCalledWith("your-feed");
    expect(page?.selectedAlgorithm).toBe("your-feed");
    expect(activeLink?.getAttribute("href")).toBe("#/settings/your-feed");
    expect(activeLink?.classList.contains("active")).toBe(true);
  });

  it("falls back to GreenEarth for an invalid canonical feed", async () => {
    window.location.hash = "/feedback/removed-feed";
    testState.rootStore.uiStore.setSelectedAlgorithm.mockImplementation(
      (id: "your-feed" | "best-of-friends" | "random") => {
        testState.rootStore.uiStore.selectedAlgorithm = id;
      },
    );
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe("#/feedback/your-feed");
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).not.toHaveBeenCalled();
    expect(element.shadowRoot?.querySelector("feedback-page")?.selectedAlgorithm).toBe("your-feed");
  });

  it("collapses the selected feed from its title on desktop and mobile", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const desktopPages = element.shadowRoot?.querySelector<HTMLElement>("#desktop-your-feed-pages");
    const drawerPages = element.shadowRoot?.querySelector<HTMLElement>("#drawer-your-feed-pages");
    const desktopFeed = element.shadowRoot?.querySelector<HTMLButtonElement>(
      '.left-sidebar-desktop .algo-btn[aria-label="MySky"]',
    );

    expect(desktopPages?.hidden).toBe(false);
    expect(drawerPages?.hidden).toBe(false);
    desktopFeed?.click();
    await element.updateComplete;

    expect(desktopPages?.hidden).toBe(true);
    expect(drawerPages?.hidden).toBe(true);
    expect(window.location.hash).toBe("#/feed/your-feed");
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).not.toHaveBeenCalled();

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('.drawer .algo-toggle[aria-label="Expand MySky pages"]')
      ?.click();
    await element.updateComplete;
    expect(drawerPages?.hidden).toBe(false);

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('.drawer .algo-btn[aria-label="MySky"]')
      ?.click();
    await element.updateComplete;
    expect(desktopPages?.hidden).toBe(true);
    expect(drawerPages?.hidden).toBe(true);
  });

  it("toggles the active feed pages from its icon in collapsed desktop navigation", async () => {
    const feedLabel = ALGORITHMS["your-feed"].label;
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}#/feed/your-feed`,
    );
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const pages = element.shadowRoot?.querySelector<HTMLElement>("#desktop-your-feed-pages");
    const feedGroup = pages?.closest<HTMLElement>(".feed-group");
    expect(feedGroup?.classList.contains("active-feed")).toBe(true);
    expect(pages?.hidden).toBe(false);

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>(
        '.left-sidebar-desktop .desktop-sidebar-toggle[aria-label="Collapse navigation"]',
      )
      ?.click();
    await vi.waitFor(() => {
      expect(
        element.shadowRoot
          ?.querySelector(".shell-container")
          ?.classList.contains("sidebar-collapsed"),
      ).toBe(true);
      const collapseFeed = feedGroup?.querySelector<HTMLButtonElement>(".algo-btn");
      expect(collapseFeed).not.toBeNull();
      expect(collapseFeed?.getAttribute("aria-label")).toBe(`Collapse ${feedLabel} pages`);
      expect(collapseFeed?.getAttribute("aria-expanded")).toBe("true");
      expect(collapseFeed?.getAttribute("aria-controls")).toBe("desktop-your-feed-pages");
    });

    const collapseFeed = feedGroup?.querySelector<HTMLButtonElement>(".algo-btn");

    collapseFeed?.click();
    await vi.waitFor(() => {
      expect(pages?.hidden).toBe(true);
      const expandFeed = feedGroup?.querySelector<HTMLButtonElement>(".algo-btn");
      expect(expandFeed).not.toBeNull();
      expect(expandFeed?.getAttribute("aria-label")).toBe(`Expand ${feedLabel} pages`);
      expect(expandFeed?.getAttribute("aria-expanded")).toBe("false");
    });

    const expandFeed = feedGroup?.querySelector<HTMLButtonElement>(".algo-btn");
    expandFeed?.click();
    await vi.waitFor(() => {
      expect(pages?.hidden).toBe(false);
    });
  });

  it("selects the most recent feed when multiple feeds have the same feedName", async () => {
    // Simulate a scenario where the same feed was run twice.
    // The most recent run should be first (index 0).
    testState.rootStore.feedStore.feedList = [
      {
        requestId: "r1-recent",
        generatedAt: new Date().toISOString(),
        feedName: "your-feed",
        generatorDiagnostics: [],
      },
      {
        requestId: "r1-old",
        generatedAt: new Date(Date.now() - 3600000).toISOString(), // 1 hour ago
        feedName: "your-feed",
        generatorDiagnostics: [],
      },
    ];
    testState.rootStore.uiStore.selectedAlgorithm = "best-of-friends";
    testState.rootStore.uiStore.setSelectedAlgorithm.mockReset();
    testState.rootStore.feedStore.loadFeedDetail.mockReset();
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    // Should load the most recent one (r1-recent, which is at index 0)
    expect(testState.rootStore.uiStore.setSelectedAlgorithm).toHaveBeenCalledWith("your-feed");
    expect(testState.rootStore.feedStore.loadFeedDetail).toHaveBeenCalledWith("r1-recent");
  });
});
