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
      presetsFor: () => [],
      presetFor: () => null,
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
import iconLibrarySource from "../components/icon-library.ts?raw";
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

  it("passes ?tune= to Settings and ?why= to the feed page, and drops them on the next route", async () => {
    const uri = "at://did:plc:abc/app.bsky.feed.post/3k?x=1";
    window.location.hash = "/settings/your-feed?tune=tone";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const settings = () =>
      element.shadowRoot?.querySelector<HTMLElement & { tuneControl: string | null }>(
        "settings-page",
      );
    const feed = () =>
      element.shadowRoot?.querySelector<HTMLElement & { whyUri: string | null }>("feed-page");
    expect(settings()?.tuneControl).toBe("tone");
    // The query doesn't change which route is shown.
    expect(window.location.hash).toBe("#/settings/your-feed?tune=tone");

    window.location.hash = `/feed/your-feed?why=${encodeURIComponent(uri)}`;
    await vi.waitFor(() => {
      expect(feed()?.whyUri).toBe(uri);
    });
    expect(settings()).toBeNull();

    window.location.hash = "/feed/your-feed";
    await vi.waitFor(() => {
      expect(feed()?.whyUri).toBeNull();
    });

    window.location.hash = "/settings/your-feed?tune=sparkle";
    await vi.waitFor(() => {
      expect(settings()).not.toBeNull();
    });
    expect(settings()?.tuneControl).toBeNull();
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

  it("keeps navigation collapse state across pages and keeps Sign out reachable", async () => {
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

    // No "…" popup: Sign out is always in the menu, as an icon when collapsed.
    expect(element.shadowRoot?.querySelector(".more-btn, .logout-menu, .logout-btn")).toBeNull();
    const signOut = element.shadowRoot?.querySelector<HTMLButtonElement>(
      ".left-sidebar-desktop .signout-btn",
    );
    expect(signOut?.getAttribute("aria-label")).toBe("Sign out");
    expect(signOut?.getAttribute("title")).toBe("Sign out");
    expect(signOut?.querySelector("wa-icon")?.getAttribute("name")).toBe("sign-out");
    expect(AppShell.styles.cssText).toMatch(
      /\.shell-container\.sidebar-collapsed \.nav-label,[^{]*\{[^}]*display:\s*none/s,
    );
    // Normal item colour, the same as the other menu items: not the danger red.
    const signOutRule = /\.signout-btn\s*\{([^}]*)\}/s.exec(AppShell.styles.cssText)?.[1] ?? "";
    const navLinkRule = /\.nav-link\s*\{([^}]*)\}/s.exec(AppShell.styles.cssText)?.[1] ?? "";
    expect(signOutRule).toMatch(/color:\s*var\(--bluesky-text\)/);
    expect(navLinkRule).toMatch(/color:\s*var\(--bluesky-text\)/);
    expect(AppShell.styles.cssText).not.toContain("--bluesky-danger");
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

    testState.rootStore.authStore.signOut.mockImplementation(() => {
      expect(element.shadowRoot?.querySelector(".drawer")?.classList.contains("open")).toBe(false);
      return Promise.resolve();
    });
    element.shadowRoot?.querySelector<HTMLButtonElement>(".drawer .signout-btn")?.click();

    await vi.waitFor(() => {
      expect(testState.rootStore.authStore.signOut).toHaveBeenCalledOnce();
    });
  });

  it("closes the mobile drawer when a menu item is chosen", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const feedPage = element.shadowRoot?.querySelector("feed-page");
    await feedPage?.updateComplete;
    feedPage?.shadowRoot?.querySelector<HTMLButtonElement>(".hamburger-btn")?.click();
    await element.updateComplete;

    const drawer = element.shadowRoot?.querySelector<HTMLElement>(".drawer");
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

    const openInBluesky = drawer?.querySelector<HTMLAnchorElement>(".open-bluesky-link");
    expect(openInBluesky?.getAttribute("href")).toBe(ALGORITHMS["your-feed"].blueskyUrl);
    openInBluesky?.addEventListener("click", (event) => {
      event.preventDefault();
    });
    openInBluesky?.click();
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
        ?.querySelector<HTMLButtonElement>(".left-sidebar-desktop .signout-btn")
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
      expect(logo?.getAttribute("alt")).toBe("MySky");
      expect(feedPage?.shadowRoot?.querySelector("h1")?.textContent).toBe(
        "Sign in to tune your feed",
      );
      expect(feedPage?.shadowRoot?.querySelector("style")?.textContent).toContain("width: 56px");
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
    ).toContain("Send feedback");
    const page = element.shadowRoot?.querySelector("feedback-page");
    await page?.updateComplete;
    const form = page?.shadowRoot?.querySelector("feedback-form");

    await form?.updateComplete;

    expect(page?.shadowRoot?.querySelector("h1")?.textContent).toBe("Tell us");
    expect(form?.shadowRoot?.querySelector("label")?.textContent).toBe(
      "Something off in your feed, or a control you wish existed? The team reads every note.",
    );
    expect(form?.shadowRoot?.querySelector("textarea")?.placeholder).toBe("Write anything…");
    expect(form?.shadowRoot?.textContent).toContain("Your current settings are included.");
    expect(form?.shadowRoot?.querySelector('button[type="submit"]')?.textContent.trim()).toBe(
      "Send",
    );
    expect(form?.shadowRoot?.querySelector('input[type="checkbox"]')).toBeNull();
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
      ).toContain("Tune your feed");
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

  it.each([
    ["/settings/your-feed?preset=calmer", "#/settings/your-feed?preset=calmer"],
    ["/settings?preset=ideas&other=1", "#/settings/your-feed?preset=ideas"],
    ["/settings/your-feed?preset=nope", "#/settings/your-feed"],
    ["/feed/your-feed?preset=calmer", "#/feed/your-feed"],
  ])("returns a sign-in aimed at %s to %s", async (returnUrl, expected) => {
    window.location.hash = `/auth/finish?token=t&return_url=${encodeURIComponent(returnUrl)}`;
    const element = document.createElement("app-shell");
    document.body.appendChild(element);

    await vi.waitFor(() => {
      expect(window.location.hash).toBe(expected);
    });
    // Analytics gets the path only.
    expect(testState.rootStore.services.analyticsService.capture).toHaveBeenCalledWith(
      "signInCompleted",
      { auth_method: "bluesky_oauth", return_route: expected.slice(1).split("?")[0] },
    );
  });

  it.each([true, false])(
    "keeps a valid preset when completing a short settings path (signed in: %s)",
    async (signedIn) => {
      testState.rootStore.authStore.isSignedIn = signedIn;
      window.location.hash = "/settings?preset=people&other=1";
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      expect(window.location.hash).toBe("#/settings/your-feed?preset=people");
    },
  );

  it("passes a valid ?preset= to Settings and ignores an unknown one", async () => {
    window.location.hash = "/settings/your-feed?preset=people";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;
    const settings = () =>
      element.shadowRoot?.querySelector<HTMLElement & { presetLink: string | null }>(
        "settings-page",
      );

    expect(settings()?.presetLink).toBe("people");

    window.location.hash = "/settings/your-feed?preset=nope";
    await vi.waitFor(() => {
      expect(settings()?.presetLink).toBeNull();
    });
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
      // One flat menu: no feed group, feed button or expand control.
      expect(root?.querySelectorAll(`${surface} .feed-group, ${surface} .algo-btn`)).toHaveLength(
        0,
      );
      expect(
        root?.querySelectorAll(`${surface} .algo-toggle, ${surface} .feed-subnav`),
      ).toHaveLength(0);
      expect(root?.querySelectorAll(`${surface} .menu-items`)).toHaveLength(1);
    }
    expect(
      root?.querySelectorAll(
        '[href*="/best-of-friends"], [href*="/random"], [id*="best-of-friends"], [id*="random"]',
      ),
    ).toHaveLength(0);
    const ids = Array.from(root?.querySelectorAll<HTMLElement>(".menu-items") ?? []).map(
      (node) => node.id,
    );
    expect(ids.sort()).toEqual(["desktop-navigation", "drawer-navigation"]);
    expect(root?.querySelectorAll("[id$='-pages']")).toHaveLength(0);
  });

  describe("menu", () => {
    const itemsOf = (element: HTMLElement, surface: ".left-sidebar-desktop" | ".drawer") =>
      Array.from(
        element.shadowRoot?.querySelectorAll<HTMLAnchorElement>(`${surface} .menu-items > a`) ?? [],
      );

    it.each([".left-sidebar-desktop", ".drawer"] as const)(
      "puts the user first, then the four items in order, then Sign out last (%s)",
      async (surface) => {
        const element = document.createElement("app-shell");
        document.body.appendChild(element);
        await element.updateComplete;

        const wrapper = element.shadowRoot?.querySelector(`${surface} .sidebar-nav-wrapper`);
        expect(
          Array.from(wrapper?.children ?? []).map((child) => child.className.split(" ")[0]),
        ).toEqual(["user-section", "sidebar-scroll", "signout-section"]);
        const user = wrapper?.querySelector(".user-section");
        expect(user?.querySelector(".user-details-name")?.textContent.trim()).toBe("Alice");
        expect(user?.querySelector(".user-details-handle")?.textContent.trim()).toBe("@alice.test");
        expect(user?.querySelector("button, a")).toBeNull();

        const items = itemsOf(element, surface);
        expect(items.map((item) => item.querySelector(".nav-label")?.textContent.trim())).toEqual([
          "Tune your feed",
          "Why am I seeing these posts?",
          "Send feedback",
          "Open MySky in Bluesky",
        ]);
        expect(items.slice(0, 3).map((item) => item.getAttribute("href"))).toEqual([
          "#/settings/your-feed",
          "#/feed/your-feed",
          "#/feedback/your-feed",
        ]);
        expect(items.map((item) => item.querySelector("wa-icon")?.getAttribute("name"))).toEqual([
          "controls",
          "activity",
          "chat",
          "external-link",
        ]);
        // Each item names itself when the sidebar shows icons only.
        for (const item of items) {
          expect(item.getAttribute("title")).toBeTruthy();
          expect(item.getAttribute("aria-label")).toBeTruthy();
        }
      },
    );

    it("opens MySky in Bluesky from the configured URL in a new tab", async () => {
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      const link = element.shadowRoot?.querySelector<HTMLAnchorElement>(
        ".left-sidebar-desktop .open-bluesky-link",
      );
      expect(link?.getAttribute("href")).toBe(ALGORITHMS["your-feed"].blueskyUrl);
      expect(link?.getAttribute("href")).toMatch(/\/profile\/mysky\.social\/feed\/your-feed$/);
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
      expect(link?.getAttribute("aria-label")).toBe("Open MySky in Bluesky (opens in a new tab)");
      expect(element.shadowRoot?.querySelector("a[href*='/feed/mysky']")).toBeNull();
    });

    it.each([".left-sidebar-desktop", ".drawer"] as const)(
      "ends with Sign out and the line Your settings stay saved (%s)",
      async (surface) => {
        const element = document.createElement("app-shell");
        document.body.appendChild(element);
        await element.updateComplete;

        const button = element.shadowRoot?.querySelector<HTMLButtonElement>(
          `${surface} .signout-section .signout-btn`,
        );
        expect(button?.getAttribute("aria-label")).toBe("Sign out");
        expect(button?.querySelector(".nav-label")?.firstChild?.textContent?.trim()).toBe(
          "Sign out",
        );
        const note = button?.querySelector(".signout-note");
        expect(note?.textContent.trim()).toBe("Your settings stay saved");
        expect(button?.getAttribute("aria-describedby")).toBe(note?.id);
        expect(button?.querySelector("wa-icon")?.getAttribute("name")).toBe("sign-out");
        expect(element.shadowRoot?.querySelector(`${surface} wa-icon[name="lock"]`)).toBeNull();
        expect(element.shadowRoot?.querySelector(".more-btn")).toBeNull();
      },
    );

    it("draws the sign-out icon with the prototype's path", () => {
      expect(iconLibrarySource).toContain('"sign-out"');
      expect(iconLibrarySource).toContain('d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"');
    });

    it("lets menu labels wrap in the sidebar as they do in the drawer", () => {
      const css = AppShell.styles.cssText;
      expect(/\.nav-label\s*\{([^}]*)\}/s.exec(css)?.[1]).toMatch(/white-space:\s*normal/);
      // No rule, at any width, sets nowrap on .nav-label.
      expect(css).not.toMatch(/\.nav-label\s*\{[^}]*white-space:\s*nowrap/s);
    });

    it("registers wa-avatar so the user's avatar draws", async () => {
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      expect(customElements.get("wa-avatar")).toBeDefined();
      const avatar = element.shadowRoot?.querySelector(".user-section wa-avatar");
      expect(avatar).not.toBeNull();
      // This Web Awesome version reads --size (default 3rem), not --wa-avatar-size.
      expect(avatar?.getAttribute("style")).toContain("--size: 38px");
    });

    it("gives Sign out the same colours as the other items, with a muted line", () => {
      const css = AppShell.styles.cssText;
      expect(/\.signout-btn\s*\{([^}]*)\}/s.exec(css)?.[1]).toMatch(
        /color:\s*var\(--bluesky-text\)/,
      );
      expect(/\.signout-note\s*\{([^}]*)\}/s.exec(css)?.[1]).toMatch(
        /color:\s*var\(--bluesky-text-secondary\)[^}]*font-size:\s*0\.75rem/s,
      );
      expect(css).toMatch(
        /\.signout-btn:hover\s*\{[^}]*background:\s*var\(--color-background-nav-hover\)/s,
      );
      expect(css).toMatch(
        /\.nav-link\.active\s*\{[^}]*background:\s*var\(--color-background-nav-current\)/s,
      );
    });

    it.each([
      ["/feed", 1],
      ["/settings", 0],
      ["/feedback", 2],
    ] as const)("marks the current page's item with aria-current (%s)", async (route, index) => {
      window.location.hash = route;
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      const items = itemsOf(element, ".left-sidebar-desktop");
      const current = items.filter((item) => item.getAttribute("aria-current") === "page");
      expect(current).toHaveLength(1);
      expect(current[0]).toBe(items[index]);
      expect(current[0]?.classList.contains("active")).toBe(true);
      // The external link is never the current page.
      expect(items[3]?.hasAttribute("aria-current")).toBe(false);
    });

    it("shows icons only when collapsed, with every item still named", async () => {
      const element = document.createElement("app-shell");
      document.body.appendChild(element);
      await element.updateComplete;

      element.shadowRoot?.querySelector<HTMLButtonElement>(".desktop-sidebar-toggle")?.click();
      await element.updateComplete;

      expect(
        element.shadowRoot
          ?.querySelector(".shell-container")
          ?.classList.contains("sidebar-collapsed"),
      ).toBe(true);
      expect(AppShell.styles.cssText).toMatch(
        /\.sidebar-collapsed \.nav-link,\s*\.shell-container\.sidebar-collapsed \.signout-btn\s*\{[^}]*justify-content:\s*center/s,
      );
      const names = Array.from(
        element.shadowRoot?.querySelectorAll(
          ".left-sidebar-desktop .menu-items > a, .left-sidebar-desktop .signout-btn",
        ) ?? [],
      ).map((item) => item.getAttribute("title"));
      expect(names).toEqual([
        "Tune your feed",
        "Why am I seeing these posts?",
        "Send feedback",
        "Open MySky in Bluesky",
        "Sign out",
      ]);
    });
  });

  it("marks the current page and sends a remembered Best of Friends to your feed", async () => {
    testState.rootStore.uiStore.selectedAlgorithm = "best-of-friends";
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    expect(window.location.hash).toBe("#/feed/your-feed");
    // query within the desktop sidebar to avoid double-counting the drawer
    const active = element.shadowRoot?.querySelectorAll(
      '.left-sidebar-desktop .nav-link[aria-current="page"]',
    );
    expect(active).toHaveLength(1);
    expect(active?.[0]?.getAttribute("href")).toBe("#/feed/your-feed");
    expect(AppShell.styles.toString()).toMatch(
      /\.nav-link\.active\s*\{[^}]*background:\s*var\(--color-background-nav-current\)[^}]*font-weight:\s*700/s,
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

  it("does not render a Latest item in the menu", async () => {
    const element = document.createElement("app-shell");
    document.body.appendChild(element);
    await element.updateComplete;

    const links = [...(element.shadowRoot?.querySelectorAll(".menu-items .nav-link") ?? [])];
    const latestLinks = links.filter((link) => link.textContent.includes("Latest"));

    element.remove();
    // The query must find the menu, or the check below proves nothing.
    expect(links.length).toBeGreaterThan(0);
    expect(latestLinks).toHaveLength(0);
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
