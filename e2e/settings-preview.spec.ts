import { expect, test, type Locator, type Page } from "@playwright/test";
import type { RootStore } from "../src/stores/root-store";

async function openSettings(page: Page): Promise<void> {
  await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });
  await page.waitForURL(/#\/feed(?:\/your-feed)?$/);
  await page.evaluate(() => {
    window.location.hash = "/settings/your-feed";
  });
  await expect(page).toHaveURL(/#\/settings\/your-feed$/);
  await expect(page.locator("settings-page settings-feed-preview")).toBeAttached();
}

async function openVarietyView(page: Page): Promise<void> {
  const view = page.locator("settings-page .variety-view");
  if ((await view.count()) === 0) {
    await page.getByRole("button", { name: "Edit Variety & time window" }).click();
  }
  await expect(view).toBeVisible();
}

async function releaseFreshness(page: Page, value: string): Promise<void> {
  await openVarietyView(page);
  await page.getByRole("slider", { name: "Show posts from" }).evaluate((input, next) => {
    if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

/** Opens "Where posts come from" from the Source dial's value link. */
async function openSourcesView(page: Page): Promise<void> {
  const view = page.locator("settings-page .sources-view");
  if ((await view.count()) === 0) {
    await page.locator("settings-page .source-value-link").click();
  }
  await expect(view).toBeVisible();
}

async function setSourcePercentage(page: Page, label: string, value: string): Promise<void> {
  await openSourcesView(page);
  await page
    .getByRole("slider", { name: `${label} amount`, exact: true })
    .evaluate((input, next) => {
      if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
      input.value = String(Number(next) / 100);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
}

type FeedPhase = { name: string; skeletons: number; at: number };

/**
 * Notes each step the preview list takes from now on. Some are too short to
 * poll for.
 */
async function recordFeedPhases(settings: Locator): Promise<void> {
  await settings.locator("settings-feed-preview").evaluate((host) => {
    const feed = host.shadowRoot?.querySelector(".feed");
    if (!feed) throw new Error("Expected the preview list");
    const phases: FeedPhase[] = [];
    Object.assign(window, { feedPhases: phases });
    new MutationObserver(() => {
      const name = ["fade-out", "move", "fade-in", "idle"].find((phase) =>
        feed.classList.contains(phase),
      );
      if (!name || phases.at(-1)?.name === name) return;
      const skeletons = feed.querySelectorAll(".card .bones").length;
      phases.push({ name, skeletons, at: performance.now() });
    }).observe(feed, { attributes: true, attributeFilter: ["class"] });
  });
}

function feedPhases(page: Page): Promise<FeedPhase[]> {
  return page.evaluate(() => Reflect.get(window, "feedPhases") as FeedPhase[]);
}

/** Serves the mock posts' remote images locally. Call before opening a page. */
async function stubPostImages(page: Page): Promise<void> {
  await page.route("https://picsum.photos/**", async (route) => {
    await route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#bde6f4"/></svg>`,
    });
  });
}

async function publishNewServedSlate(page: Page, requestId: string): Promise<void> {
  await page.evaluate(async (nextRequestId) => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            listFeeds: () => Promise<unknown>;
            getFeedDetail: (requestId: string) => Promise<Record<string, unknown>>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const originalGetDetail = service.getFeedDetail.bind(service);
    const generatedAt = new Date(Date.now() + 1_000).toISOString();
    service.listFeeds = () =>
      Promise.resolve({
        feeds: [
          {
            requestId: nextRequestId,
            generatedAt,
            feedName: "your-feed",
            apiReleaseSha: "served-api-sha",
            generatorDiagnostics: [],
          },
        ],
      });
    service.getFeedDetail = async (detailRequestId: string) => {
      const current = await originalGetDetail(detailRequestId);
      const rawItems = current["items"];
      const items = Array.isArray(rawItems)
        ? (rawItems as unknown[])
            .filter(
              (item): item is Record<string, unknown> => typeof item === "object" && item !== null,
            )
            .map((item) => ({ ...item }))
        : [];
      const first = items[1];
      if (first) {
        first["author"] = {
          handle: "served-from-bluesky.test",
          displayName: "Served from Bluesky",
          avatarUrl: null,
        };
      }
      return {
        ...current,
        requestId: nextRequestId,
        generatedAt,
        items: first ? [first, ...items.filter((item) => item !== first)] : items,
      };
    };
  }, requestId);
}

/** The movement line's text with whitespace normalised. */
function normalise(text: string | null): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

/** Waits for the movement line to read `expected`; returns the text found. */
async function expectMoves(settings: Locator, expected: string): Promise<string> {
  const moves = settings.locator(".preview-moves");
  await expect
    .poll(async () => normalise(await moves.textContent()), { timeout: 15_000 })
    .toBe(expected);
  return normalise(await moves.textContent());
}

// The mock opens with post1, post3, post6, post2, post4, post5. Freshness 2
// previews post6, post1, a new post, post4, post3, post5, then 39 extra posts
// (post2 is not among them), so by position: post6 up 2, post1 down 1, the new
// post New, post4 up 1, post3 down 3, post5 unchanged, post2 left.
const FRESHNESS_2_LINE = "Your top 10 posts: ✕ 1 left, ↑ 2 moved up, ↓ 2 moved down.";

/** Opens Tune at `width`, sets freshness to 2 and waits until the preview is done. */
async function runFreshness2Preview(page: Page, width: number, height = 800): Promise<Locator> {
  await page.setViewportSize({ width, height });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  await releaseFreshness(page, "2");
  await expectMoves(settings, FRESHNESS_2_LINE);
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
    timeout: 12_000,
  });
  return settings;
}

test("desktop keeps posts visible at 1280px with the divider chevron", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await expect(page).toHaveTitle("MySky Settings");

  const sidebar = page.locator(".left-sidebar-desktop");
  const sidebarToggle = sidebar.getByRole("button", { name: "Collapse navigation" });
  await expect(sidebarToggle).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Tune your feed" })).toBeVisible();
  await expect(sidebarToggle.locator('wa-icon[name="chevron-left"]')).toBeVisible();
  const dividerGeometry = await sidebarToggle.evaluate((element) => {
    const sidebarBox = element.closest("aside")?.getBoundingClientRect();
    const toggleBox = element.getBoundingClientRect();
    return {
      dividerOffset: sidebarBox
        ? Math.abs(toggleBox.left + toggleBox.width / 2 - sidebarBox.right)
        : Number.POSITIVE_INFINITY,
      verticalOffset: sidebarBox
        ? Math.abs(toggleBox.top + toggleBox.height / 2 - (sidebarBox.top + sidebarBox.height / 2))
        : Number.POSITIVE_INFINITY,
      width: toggleBox.width,
      height: toggleBox.height,
      borderRadius: getComputedStyle(element).borderRadius,
    };
  });
  expect(dividerGeometry.dividerOffset).toBeLessThanOrEqual(1);
  expect(dividerGeometry.verticalOffset).toBeLessThanOrEqual(1);
  expect(dividerGeometry).toMatchObject({ width: 28, height: 52, borderRadius: "6px" });

  const settings = page.locator("settings-page");
  await expect(settings.locator(".feed-column")).toBeVisible();
  await expect(settings.locator(".preview-moves")).toBeAttached();
  await expect(settings.locator(".preview-moves")).toBeEmpty();
  await expect(settings.locator(".preview-moves-hint")).toHaveText(
    "Change a setting and watch it move.",
  );
  // Desktop updates by itself: no Preview button.
  await expect(settings.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);
  await expect(settings.getByRole("button", { name: "Show post color legend" })).toHaveCount(0);
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  const previewCard = settings.locator("settings-feed-preview .card").first();
  const cardLink = previewCard.locator(".card-link");
  await expect(cardLink).toHaveAttribute("href", /^https:\/\/bsky\.app\/profile\//);
  await expect(cardLink).toHaveAttribute("target", "_blank");
  await expect(
    settings.locator("settings-feed-preview").locator(".source-pill, .candidate-pill"),
  ).toHaveCount(0);
  await expect(previewCard.locator(".engagement .count")).toHaveCount(3);
  await expect(previewCard.locator(".movement")).toHaveCount(0);
  await expect(previewCard.getByRole("button", { name: /^Why\?/ })).toBeVisible();
  await expect(settings.locator("settings-feed-preview .content-pill")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Save|Discard/ })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /Review|Save your settings/ })).toHaveCount(0);

  expect(
    await settings.evaluate((element) => {
      const controls = element.shadowRoot?.querySelector(".controls-column");
      const feed = element.shadowRoot?.querySelector(".feed-scroll");
      return {
        controls: controls ? getComputedStyle(controls).overflowY : "",
        feed: feed ? getComputedStyle(feed).overflowY : "",
      };
    }),
  ).toEqual({ controls: "auto", feed: "auto" });
});

test("preview cards show images, both video variants, a link card and counts", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const feed = page.locator("settings-page settings-feed-preview");
  const card = (rkey: string) => feed.locator(`.card[data-uri$="/${rkey}"]`);

  await expect(card("post1").locator(".avatar-placeholder")).toHaveText("A");
  await expect(card("post1").locator(".handle")).toHaveText("@alice.bsky.social");
  await expect(card("post1").locator(".post-image")).toHaveCount(2);
  await expect(card("post1").locator(".engagement .count")).toHaveText(["5", "12", "47"]);

  await expect(card("post4").locator(".video-thumbnail")).toHaveCount(1);
  await expect(card("post3").locator(".video-box img")).toHaveCount(0);
  for (const rkey of ["post3", "post4"]) {
    await expect(card(rkey).locator(".video-label")).toHaveText("Watch on Bluesky");
    const box = await card(rkey).locator(".video-box").boundingBox();
    if (!box) throw new Error("Expected a video box");
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  }
  await expect(feed.locator("video, .video-box button, .video-box wa-icon")).toHaveCount(0);

  await expect(card("post2").locator(".link-image img")).toHaveCount(1);
  await expect(card("post2").locator(".link-title")).toHaveText("Algorithmic Transparency Report");
  await expect(card("post2").locator(".link-site")).toHaveText("example.com");
  await expect(card("post2").locator(".media-gallery")).toHaveCount(0);
});

for (const width of [1280, 320]) {
  test(`a new preview of tall cards keeps the scroll position and settles at ${String(width)}px`, async ({
    page,
  }) => {
    const isMobile = width < 1024;
    await page.setViewportSize({ width, height: 640 });
    await stubPostImages(page);
    await openSettings(page);
    const settings = page.locator("settings-page");
    const feed = settings.locator("settings-feed-preview .feed");
    const scroller = settings.locator(".feed-scroll");

    await releaseFreshness(page, "2");
    await expectMoves(settings, FRESHNESS_2_LINE);
    await expect(feed).toHaveClass(/idle/, { timeout: 12_000 });
    // At desktop width, a position the shorter list can also scroll to.
    await scroller.evaluate(
      (element, mobile) => {
        element.scrollTop = mobile ? element.scrollHeight : 150;
      },
      isMobile,
    );
    const scrolled = await scroller.evaluate((element) => element.scrollTop);
    expect(scrolled).toBeGreaterThan(0);

    await releaseFreshness(page, "5");
    await expectMoves(settings, "Your top 10 posts are the same as before.");
    await expect(feed).toHaveClass(/idle/, { timeout: 12_000 });
    await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
    // A shorter list can pull the view up: the browser can't scroll past its end.
    const reachable = await scroller.evaluate(
      (element) => element.scrollHeight - element.clientHeight,
    );
    expect(await scroller.evaluate((element) => element.scrollTop)).toBe(
      isMobile ? Math.min(scrolled, reachable) : 150,
    );

    const overflowing = await settings
      .locator("settings-feed-preview .card")
      .evaluateAll((cards) => cards.filter((card) => card.scrollWidth > card.clientWidth).length);
    expect(overflowing).toBe(0);
    expect(
      await scroller.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(0);
  });
}

test("100% Liked by them reaches Preview and preserves ranked fallback cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            patchPreferences: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<Record<string, unknown>>;
            createFeedPreview: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<{ requestId: string }>;
            getFeedPreview: (requestId: string) => Promise<Record<string, unknown>>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const originalPatch = service.patchPreferences.bind(service);
    const originalCreate = service.createFeedPreview.bind(service);
    const originalGet = service.getFeedPreview.bind(service);
    service.patchPreferences = async (feedName, patch) => {
      Reflect.set(window, "__myskySavedPatch", patch);
      return originalPatch(feedName, patch);
    };
    service.createFeedPreview = async (feedName, patch) => {
      Reflect.set(window, "__myskyPreviewPatch", patch);
      return originalCreate(feedName, patch);
    };
    service.getFeedPreview = async (requestId) => {
      const current = await originalGet(requestId);
      const items = Array.isArray(current["items"])
        ? (current["items"] as Array<Record<string, unknown>>).slice(0, 2).map((item) => ({
            ...item,
            isPartial: true,
          }))
        : [];
      return {
        ...current,
        items,
        filteringCounts: {
          storedItemCount: items.length,
          displayedItemCount: items.length,
          publiclyFilteredCount: 0,
          unavailableCount: items.length,
          partialItemCount: items.length,
        },
        generatorDiagnostics: [
          {
            name: "network_likes",
            weight: 1,
            requestedCount: 100,
            returnedCount: items.length,
            contributedCount: items.length,
            status: "success",
            reason: null,
            mode: "primary",
          },
        ],
      };
    };
  });

  await setSourcePercentage(page, "Liked by them", "100");
  await expect(page.locator("settings-page settings-feed-preview .card.partial")).toHaveCount(2, {
    timeout: 12_000,
  });
  await expect(
    page.locator(
      "settings-page .feed-column .preview-warning, settings-page .feed-column .preview-sync-status, settings-page .feed-column .baseline-refresh-error",
    ),
  ).toHaveCount(0);
  // The opening feed has 6 posts; this preview keeps the first two in place, so
  // the other four left the top 10 and nothing moved up or down.
  await expect(page.locator("settings-page .feed-column .preview-moves")).toHaveText(
    "Your top 10 posts: ✕ 4 left.",
  );

  const payloads = await page.evaluate(() => ({
    saved: Reflect.get(window, "__myskySavedPatch") as Record<string, unknown>,
    preview: Reflect.get(window, "__myskyPreviewPatch") as Record<string, unknown>,
  }));
  expect(payloads.saved).toMatchObject({
    sourceWeights: { following: 0, networkLikes: 1, authorsTopics: 0, popular: 0 },
  });
  expect(payloads.preview).toMatchObject({
    sourceWeights: { following: 0, networkLikes: 1, authorsTopics: 0, popular: 0 },
  });
});

test("100% People you follow reaches persistence and Preview with every other source at zero", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            patchPreferences: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<Record<string, unknown>>;
            createFeedPreview: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<{ requestId: string }>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const originalPatch = service.patchPreferences.bind(service);
    const originalCreate = service.createFeedPreview.bind(service);
    service.patchPreferences = async (feedName, patch) => {
      Reflect.set(window, "__myskyFollowingSavedPatch", patch);
      return originalPatch(feedName, patch);
    };
    service.createFeedPreview = async (feedName, patch) => {
      Reflect.set(window, "__myskyFollowingPreviewPatch", patch);
      return originalCreate(feedName, patch);
    };
  });

  await setSourcePercentage(page, "People you follow", "100");
  await expect
    .poll(() => page.evaluate(() => Boolean(Reflect.get(window, "__myskyFollowingPreviewPatch"))))
    .toBe(true);

  const payloads = await page.evaluate(() => ({
    saved: Reflect.get(window, "__myskyFollowingSavedPatch") as Record<string, unknown>,
    preview: Reflect.get(window, "__myskyFollowingPreviewPatch") as Record<string, unknown>,
  }));
  const expectedWeights = { following: 1, networkLikes: 0, authorsTopics: 0, popular: 0 };
  expect(payloads.saved).toMatchObject({ sourceWeights: expectedWeights });
  expect(payloads.preview).toMatchObject({ sourceWeights: expectedWeights });
});

test("1024px is desktop: the populated post pane remains beside settings without overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await openSettings(page);

  const settings = page.locator("settings-page");
  await expect(settings.locator(".controls-column")).toBeVisible();
  await expect(settings.locator(".feed-column")).toBeVisible();
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  await expect(settings.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);
  const overflow = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
});

test("changes persist immediately and each displayed Preview is accepted exactly once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            acceptFeedPreview: (
              feedName: string,
              requestId: string,
              patch: Record<string, unknown>,
              displayedItemUris: string[],
            ) => Promise<unknown>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const browserWindow = window as Window & {
      acceptPreviewCalls?: Array<{
        feedName: string;
        requestId: string;
        patch: Record<string, unknown>;
        displayedItemUris: string[];
      }>;
    };
    browserWindow.acceptPreviewCalls = [];
    const original = service.acceptFeedPreview.bind(service);
    service.acceptFeedPreview = (feedName, requestId, patch, displayedItemUris) => {
      browserWindow.acceptPreviewCalls?.push({
        feedName,
        requestId,
        patch,
        displayedItemUris: [...displayedItemUris],
      });
      return original(feedName, requestId, patch, displayedItemUris);
    };
  });

  const settings = page.locator("settings-page");
  const accepted = () =>
    page.evaluate(
      () => (window as Window & { acceptPreviewCalls?: unknown[] }).acceptPreviewCalls?.length ?? 0,
    );
  expect(await accepted()).toBe(0);
  const freshness = page.getByRole("slider", { name: "Show posts from" });
  await releaseFreshness(page, "2");
  await expect(freshness).toHaveValue("2");
  await expect(settings.getByRole("button", { name: "Undo last settings change" })).toBeEnabled();
  // Two icon buttons: only the one that applies is on, and neither has visible text.
  await expect(settings.getByRole("button", { name: "Redo last settings change" })).toBeDisabled();
  await expect(settings.getByRole("button", { name: "Undo last settings change" })).toHaveText("");
  await expect(settings.getByRole("button", { name: "Redo last settings change" })).toHaveText("");

  await expect(settings.getByText(/shown of .* ranked/)).toHaveCount(0);
  await expect.poll(accepted, { timeout: 12_000 }).toBe(1);
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
    timeout: 12_000,
  });
  await expectMoves(settings, "Your top 10 posts: ✕ 1 left, ↑ 2 moved up, ↓ 2 moved down.");

  await recordFeedPhases(settings);
  await settings.getByRole("button", { name: "Undo last settings change" }).click();
  await expect(freshness).toHaveValue("5");
  await expect(settings.getByRole("button", { name: "Redo last settings change" })).toBeEnabled();
  await expect(settings.getByRole("button", { name: "Undo last settings change" })).toBeDisabled();
  // Undo updates by itself; until that run lands, the header says it is building.
  await expect(settings.locator(".preview-message")).toHaveText("Building your new feed…");
  await expect
    .poll(async () => (await feedPhases(page)).map((phase) => phase.name), { timeout: 12_000 })
    .toEqual(["fade-out", "move", "fade-in", "idle"]);
  // Freshness 5 gives the opening order back.
  await expectMoves(settings, "Your top 10 posts are the same as before.");
  await expect(settings.locator("settings-feed-preview .movement")).toHaveCount(0);
  await expect.poll(accepted, { timeout: 12_000 }).toBe(2);

  await settings.getByRole("button", { name: "Redo last settings change" }).click();
  await expect(freshness).toHaveValue("2");
  await expect(settings.getByRole("button", { name: "Undo last settings change" })).toBeEnabled();
  await expect(settings.getByRole("button", { name: "Redo last settings change" })).toBeDisabled();
  await expectMoves(settings, "Your top 10 posts: ✕ 1 left, ↑ 2 moved up, ↓ 2 moved down.");
  await expect.poll(accepted, { timeout: 12_000 }).toBe(3);
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
    timeout: 12_000,
  });
  const acceptanceCalls = await page.evaluate(
    () =>
      (
        window as Window & {
          acceptPreviewCalls?: Array<{
            feedName: string;
            requestId: string;
            patch: Record<string, unknown>;
            displayedItemUris: string[];
          }>;
        }
      ).acceptPreviewCalls ?? [],
  );
  // One for each change: the slider, Undo and Redo.
  expect(acceptanceCalls).toHaveLength(3);
  expect(acceptanceCalls[0]).toMatchObject({
    feedName: "your-feed",
    patch: { freshness: 2 },
  });
  expect(acceptanceCalls[1]).toMatchObject({
    feedName: "your-feed",
    patch: { freshness: 5 },
  });
  expect(acceptanceCalls[2]).toMatchObject({
    feedName: "your-feed",
    patch: { freshness: 2 },
  });
  for (const call of acceptanceCalls) {
    expect(call.requestId).toMatch(/^preview-/);
    expect(call.displayedItemUris.length).toBeGreaterThan(0);
    expect(new Set(call.displayedItemUris).size).toBe(call.displayedItemUris.length);
  }
});

test("Retry recovers a preview after every block check fails", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await expect(page.locator("settings-feed-preview .feed")).toBeVisible();
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const { getRootStore } = (await import(modulePath)) as { getRootStore(): RootStore };
    const service = getRootStore().services.feedApiService;
    const create = service.createFeedPreview.bind(service);
    const get = service.getFeedPreview.bind(service);
    const accept = service.acceptFeedPreview.bind(service);
    const events: string[] = [];
    (window as Window & { blockCheckEvents?: string[] }).blockCheckEvents = events;
    service.createFeedPreview = async (...args) => {
      const preview = await create(...args);
      events.push(`created ${preview.requestId}`);
      return preview;
    };
    service.getFeedPreview = async (requestId) => {
      const firstRead = !events.includes(`read ${requestId}`);
      events.push(`read ${requestId}`);
      const result = await get(requestId);
      if (!firstRead) return result;
      return {
        ...result,
        items: [],
        filteringCounts: {
          ...result.filteringCounts,
          displayedItemCount: 0,
          blockCheckUnavailableCount: result.items?.length ?? 0,
        },
      };
    };
    service.acceptFeedPreview = (...args) => {
      events.push(`accepted ${args[1]}`);
      return accept(...args);
    };
  });
  const events = () =>
    page.evaluate(
      () => (window as Window & { blockCheckEvents?: string[] }).blockCheckEvents ?? [],
    );
  const settings = page.locator("settings-page");
  await releaseFreshness(page, "2");
  const warning = settings.getByText(
    "Some posts may be missing because Bluesky’s block check couldn’t finish.",
  );
  await expect(warning).toBeVisible({ timeout: 12_000 });
  await expect(settings.locator("settings-feed-preview .feed")).toHaveCount(0);
  const beforeRetry = await events();
  const requestId = beforeRetry[0]?.replace("created ", "");
  if (!requestId) throw new Error("Expected a generated preview");
  expect(requestId).toMatch(/^preview-/);
  expect(beforeRetry).toEqual([`created ${requestId}`, `read ${requestId}`]);

  await settings.getByRole("button", { name: "Retry", exact: true }).click();

  await expect(warning).toHaveCount(0);
  await expect(settings.locator("settings-feed-preview .feed")).toBeVisible();
  expect(await events()).toEqual([...beforeRetry, `read ${requestId}`, `accepted ${requestId}`]);
});

test("a new edit after Undo replaces Redo and Reset is one undoable action", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  const settings = page.locator("settings-page");
  const freshness = page.getByRole("slider", { name: "Show posts from" });

  await releaseFreshness(page, "2");
  await settings.getByRole("button", { name: "Undo last settings change" }).click();
  await expect(freshness).toHaveValue("5");
  await releaseFreshness(page, "4");
  await expect(settings.getByRole("button", { name: "Redo last settings change" })).toBeDisabled();
  await expect(settings.getByRole("button", { name: "Undo last settings change" })).toBeEnabled();

  await settings.getByRole("button", { name: "Reset everything to defaults" }).click();
  await expect(freshness).toHaveValue("5");
  await settings.getByRole("button", { name: "Undo last settings change" }).click();
  await expect(freshness).toHaveValue("4");
});

test("the phone pager reads Prev and Next, and a new page starts at its top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await openSettings(page);
  const settings = page.locator("settings-page");
  await releaseFreshness(page, "2");
  const count = settings.getByText("Page 1 of 3", { exact: true });
  await expect(count).toBeVisible({ timeout: 6_000 });
  const content = (selector: string, pseudo: string) =>
    settings
      .locator(selector)
      .evaluate((node, part) => getComputedStyle(node, part).content, pseudo);
  expect(await content(".page-button.previous", "::after")).toBe('"Prev"');
  expect(await content(".page-button.next", "::before")).toBe('"Next"');
  await expect(settings.locator(".pagination")).not.toContainText("·");
  expect(await content(".pagination > span", "::before")).toBe("none");
  expect(await content(".pagination > span", "::after")).toBe("none");

  const scroller = settings.locator(".feed-scroll");
  const nextPage = settings.getByRole("button", { name: "Next preview page" });
  await nextPage.scrollIntoViewIfNeeded();
  expect(await scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await nextPage.click();
  await expect(settings.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  expect(await scroller.evaluate((node) => node.scrollTop)).toBe(0);
});

test("preview pagination remains available and the baseline refreshes automatically", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  const settings = page.locator("settings-page");

  await releaseFreshness(page, "2");
  await expect(settings.getByText("Page 1 of 3", { exact: true })).toBeVisible({ timeout: 6_000 });
  const nextPage = settings.getByRole("button", { name: "Next preview page" });
  await nextPage.click();
  await expect(settings.getByText("Page 2 of 3", { exact: true })).toBeVisible();

  // The update leaves the person on their page.
  const status = settings.locator(".preview-message");
  await releaseFreshness(page, "4");
  await expect(status).toHaveText("Building your new feed…");
  await expect(status).not.toHaveText("Building your new feed…", { timeout: 12_000 });
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
    timeout: 12_000,
  });
  await expect(settings.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  // The page button was disabled during the run and has its focus back.
  await expect(nextPage).toBeFocused();

  await publishNewServedSlate(page, "served-after-bluesky-refresh");
  await expect(settings.getByRole("button", { name: "Refresh current feed" })).toHaveCount(0);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pageshow"));
  });
  await expect(settings.getByText("Served from Bluesky", { exact: true })).toBeVisible();
});

for (const width of [320, 960]) {
  test(`the preview is the page, with the settings in a sheet over it, at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    await expect(settings.getByRole("heading", { name: "Feed Preview", level: 1 })).toBeVisible();
    await expect(
      settings.getByRole("heading", { name: "Tune your feed", level: 2 }),
    ).toBeVisible();
    await expect(settings.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);

    const layout = () =>
      settings.evaluate((host) => {
        const root = host.shadowRoot;
        const rect = (selector: string) => root?.querySelector(selector)?.getBoundingClientRect();
        const sheet = rect(".controls-column");
        const content = rect(".page-content");
        return {
          columns: [...(root?.querySelectorAll(".settings-layout > *") ?? [])].map(
            (column) => column.className,
          ),
          viewportWidth: document.documentElement.clientWidth,
          viewportHeight: window.innerHeight,
          sheetLeft: sheet?.left ?? 0,
          sheetRight: sheet?.right ?? 0,
          sheetTop: sheet?.top ?? 0,
          sheetBottom: sheet?.bottom ?? 0,
          sheetHeight: sheet?.height ?? 0,
          contentLeft: content?.left ?? 0,
          contentWidth: content?.width ?? 0,
          feedBottom: rect(".preview-viewport")?.bottom ?? 0,
          headerHeight: rect(".preview-header")?.height ?? 0,
          pageOverflow:
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

    const before = await layout();
    // The page order is the focus order: the preview, then its sheet.
    expect(before.columns).toEqual(["feed-column", "controls-column"]);
    expect(before.sheetLeft).toBeCloseTo(6, 0);
    expect(before.viewportWidth - before.sheetRight).toBeCloseTo(6, 0);
    expect(before.sheetBottom).toBeCloseTo(before.viewportHeight, 0);
    expect(before.sheetHeight).toBeCloseTo(before.viewportHeight * 0.62, 0);
    expect(before.contentWidth).toBeLessThanOrEqual(560);
    expect(
      Math.abs(before.contentLeft + before.contentWidth / 2 - before.viewportWidth / 2),
    ).toBeLessThanOrEqual(1);
    // The feed ends at the sheet's top edge.
    expect(before.feedBottom).toBeLessThanOrEqual(before.sheetTop + 1);
    expect(before.pageOverflow).toBeLessThanOrEqual(0);

    // A change updates by itself, and the header keeps its height.
    await releaseFreshness(page, "2");
    const status = settings.locator(".preview-message");
    await expect(status).toHaveText("Building your new feed…");
    expect((await layout()).headerHeight).toBe(before.headerHeight);
    await expectMoves(settings, FRESHNESS_2_LINE);
    await expect(status).not.toHaveText("Building your new feed…");
    await expect(settings.locator(".feed-scroll")).not.toHaveAttribute("inert", "");

    const back = settings.getByRole("link", { name: "Back to Bluesky (opens in a new tab)" });
    await expect(back).toHaveAttribute("href", /^https:\/\/bsky\.app\//);
    await expect(back).toHaveAttribute("target", "_blank");
    await expect(back).toHaveAttribute("rel", "noopener noreferrer");

    // Across the breakpoint the columns swap order and the sheet becomes a column.
    await page.setViewportSize({ width: 1280, height: 700 });
    await expect(back).toHaveCount(0);
    expect((await layout()).columns).toEqual(["controls-column", "feed-column"]);
    await page.setViewportSize({ width, height: 700 });
    await expect(back).toBeAttached();
    expect((await layout()).columns).toEqual(["feed-column", "controls-column"]);
  });
}

for (const width of [320, 960]) {
  test(`the sheet tucks and expands by button, tap, drag and keys at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    const sheet = settings.locator(".controls-column");
    const handle = settings.getByRole("button", { name: "Resize settings sheet" });
    const height = async () => (await sheet.boundingBox())?.height ?? 0;
    const feedBottom = async () => {
      const box = await settings.locator(".preview-viewport").boundingBox();
      return (box?.y ?? 0) + (box?.height ?? 0);
    };
    const open = 700 * 0.62;
    const tall = 700 - 60;
    await expect.poll(height).toBeCloseTo(open, 0);
    expect((await handle.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    // The header button: only the handle is left, and only it can take focus.
    await settings.getByRole("button", { name: "Hide settings" }).click();
    await expect.poll(height).toBeCloseTo(45, 0);
    await expect(settings.getByRole("button", { name: "Undo last settings change" })).toHaveCount(0);
    await expect(settings.locator(".page-content")).not.toBeVisible();
    await expect(settings.getByRole("link", { name: /Back to Bluesky/ })).toHaveCount(0);
    expect(await feedBottom()).toBeCloseTo(700 - 45, 0);

    // A tap on the handle brings it back.
    await handle.click();
    await expect.poll(height).toBeCloseTo(open, 0);

    // A drag moves it one height. The feed keeps its size under a tall sheet.
    const drag = async (by: number) => {
      const box = await handle.boundingBox();
      if (!box) throw new Error("Expected the handle");
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + by, { steps: 4 });
      await page.mouse.up();
    };
    await drag(-80);
    await expect.poll(height).toBeCloseTo(tall, 0);
    expect(await feedBottom()).toBeCloseTo(700 - open, 0);
    await drag(80);
    await expect.poll(height).toBeCloseTo(open, 0);
    await drag(80);
    await expect.poll(height).toBeCloseTo(45, 0);

    await handle.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(height).toBeCloseTo(open, 0);
    await page.keyboard.press("ArrowUp");
    await expect.poll(height).toBeCloseTo(tall, 0);
    await page.keyboard.press("Enter");
    await expect.poll(height).toBeCloseTo(45, 0);
    await page.keyboard.press("Space");
    await expect.poll(height).toBeCloseTo(open, 0);
    await page.keyboard.press("ArrowUp");
    await expect.poll(height).toBeCloseTo(tall, 0);

    // Focus moving into the feed brings a tall sheet down.
    await settings.locator("settings-feed-preview .why-btn").first().focus();
    await expect.poll(height).toBeCloseTo(open, 0);
  });
}

for (const width of [320, 960]) {
  test(`a tap anywhere on a preview post opens Why? at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    const post = settings.locator("settings-feed-preview .card").first();
    // No second link over the card: one tab stop for each post.
    await expect(post.locator(".card-link")).not.toBeVisible();

    // The top left corner, far from the "Why?" button.
    await post.click({ position: { x: 20, y: 20 } });
    await expect(settings.locator("why-this-post")).toBeVisible();
    expect(page.context().pages()).toHaveLength(1);
  });
}

test("the sheet's Undo and Redo keep their outline icons", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openSettings(page);
  const settings = page.locator("settings-page");
  await releaseFreshness(page, "2");
  const undoPaths = settings
    .getByRole("button", { name: "Undo last settings change" })
    .locator('wa-icon[name="undo"] path');
  // 1.5px border in the CSS; the browser may round it down to a whole pixel.
  const undoBorder = await settings
    .getByRole("button", { name: "Undo last settings change" })
    .evaluate((button) => Number.parseFloat(getComputedStyle(button).borderTopWidth));
  expect(undoBorder).toBeGreaterThanOrEqual(1);
  expect(undoBorder).toBeLessThanOrEqual(1.5);
  await expect(undoPaths).toHaveCount(2);
  await expect(undoPaths.nth(0)).toHaveAttribute("fill", "none");
  await expect(undoPaths.nth(1)).toHaveAttribute("fill", "none");
});

test("a phone keeps the update status when the layout widens during a run", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openSettings(page);
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            createFeedPreview: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<unknown>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    service.createFeedPreview = () => new Promise(() => undefined);
  });

  const settings = page.locator("settings-page");
  await releaseFreshness(page, "2");

  const status = settings.locator(".preview-message");
  await expect(status).toHaveText("Building your new feed…");
  await expect(settings.locator(".preview-generating")).toHaveCount(0);

  const mobileGeometry = await status.evaluate((element) => {
    const header = element.closest(".preview-header");
    const menu = header?.querySelector(".hamburger-btn")?.getBoundingClientRect();
    const progress = element.querySelector(".preview-progress")?.getBoundingClientRect();
    const butterfly = element.querySelector(".preview-butterfly")?.getBoundingClientRect();
    return {
      statusHeight: element.getBoundingClientRect().height,
      progressRight: progress?.right ?? 0,
      butterflyLeft: butterfly?.left ?? 0,
      menuRight: menu?.right ?? 0,
      headerOverflow: (header?.scrollWidth ?? 0) - (header?.clientWidth ?? 0),
    };
  });
  expect(mobileGeometry.statusHeight).toBeLessThanOrEqual(24);
  expect(mobileGeometry.butterflyLeft).toBeGreaterThanOrEqual(mobileGeometry.progressRight);
  expect(mobileGeometry.butterflyLeft).toBeGreaterThan(mobileGeometry.menuRight);
  expect(mobileGeometry.headerOverflow).toBeLessThanOrEqual(0);

  // At desktop width the run is still under way, with the posts fully visible.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(status).toHaveText("Building your new feed…");
  await expect(settings.locator(".preview-generation-overlay")).toHaveCount(0);
  await expect(settings.locator(".preview-surface")).toHaveCSS("opacity", "1");
  await expect(settings.locator(".preview-viewport")).toHaveAttribute("aria-busy", "true");
});

test("Settings never ellipsizes its titles", async ({ page }) => {
  for (const width of [280, 300, 320, 374, 375, 430, 479, 480, 600, 767, 768, 1023]) {
    await page.setViewportSize({ width, height: 720 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    await expect(settings.locator("h1")).toHaveText("Feed Preview");
    await expect(settings.locator(".header-row h2")).toHaveText("Tune your feed");
    for (const selector of ["h1", ".header-row h2"]) {
      const geometry = await settings.locator(selector).evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        titleOverflow: getComputedStyle(element).textOverflow,
        headerOverflow:
          (element.parentElement?.scrollWidth ?? 0) - (element.parentElement?.clientWidth ?? 0),
      }));
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
      expect(geometry.titleOverflow).not.toBe("ellipsis");
      expect(geometry.headerOverflow).toBeLessThanOrEqual(0);
    }
  }

  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    await expect(settings.getByRole("heading", { name: "Tune your feed" })).toBeVisible();
    await expect(settings.locator("h1")).toHaveText("Tune your feed");
    const header = await settings.locator(".header-row").evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      titleClientWidth: element.querySelector("h1")?.clientWidth ?? 0,
      titleScrollWidth: element.querySelector("h1")?.scrollWidth ?? 0,
    }));
    expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
    expect(header.titleScrollWidth).toBeLessThanOrEqual(header.titleClientWidth);
  }
});

test("the feed settings header keeps every action visible without overlap", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openSettings(page);
  const settings = page.locator("settings-page");
  const feeds = ["your-feed"];
  const widths = [280, 300, 320, 374, 375, 430, 479, 480, 600, 767, 768, 1023, 1024, 1280];
  const failures: Array<{ feed: string; width: number; issues: string[] }> = [];

  for (const feed of feeds) {
    await page.evaluate((nextFeed) => {
      window.location.hash = `/settings/${nextFeed}`;
    }, feed);
    await expect(page).toHaveURL(new RegExp(`#\\/settings\\/${feed}$`));

    for (const width of widths) {
      await page.setViewportSize({ width, height: 720 });
      const issues = await settings.evaluate((host) => {
        const root = host.shadowRoot;
        const header = root?.querySelector<HTMLElement>(".header-row");
        if (!header) return ["no header"];
        const viewportWidth = document.documentElement.clientWidth;
        const visibleElements = Array.from(
          root?.querySelectorAll<HTMLElement>(".hamburger-btn, h1, h2, .history-btn") ?? [],
        ).filter((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0;
        });
        const found: string[] = [];

        if (header.scrollWidth > header.clientWidth) found.push("header overflow");
        for (const element of visibleElements) {
          const rect = element.getBoundingClientRect();
          const name = element.className || element.tagName.toLowerCase();
          if (rect.left < -0.5 || rect.right > viewportWidth + 0.5) found.push(`${name} clipped`);
        }

        for (let first = 0; first < visibleElements.length; first += 1) {
          for (let second = first + 1; second < visibleElements.length; second += 1) {
            const firstElement = visibleElements[first];
            const secondElement = visibleElements[second];
            if (!firstElement || !secondElement) continue;
            const a = firstElement.getBoundingClientRect();
            const b = secondElement.getBoundingClientRect();
            const overlaps =
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
            if (overlaps)
              found.push(`${firstElement.className} overlaps ${secondElement.className}`);
          }
        }

        const title = header.querySelector<HTMLElement>("h1, h2");
        if (title && title.scrollWidth > title.clientWidth) found.push("title clipped");
        if (title && title.textContent.trim() !== "Tune your feed") found.push("wrong title");
        return found;
      });
      if (issues.length > 0) failures.push({ feed, width, issues });
    }
  }

  expect(failures).toEqual([]);
});

for (const width of [320, 960, 1600]) {
  test(`Tune your feed lays out its header, icons and columns at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    await expect(
      settings.getByRole("heading", { name: "Tune your feed", level: width >= 1024 ? 1 : 2 }),
    ).toBeVisible();
    await expect(settings.locator(".page-title-full, .page-title-short")).toHaveCount(0);

    const geometry = await settings.evaluate((host) => {
      const root = host.shadowRoot;
      const header = root?.querySelector(".header-row");
      const title = header?.querySelector("h1, h2");
      const buttons = Array.from(header?.querySelectorAll<HTMLElement>(".history-btn") ?? []);
      const hamburger = header?.querySelector<HTMLElement>(".hamburger-btn");
      const visible = (element: Element | null | undefined) =>
        !!element && element.getBoundingClientRect().width > 0;
      const centerY = (element: Element | null | undefined) => {
        const rect = element?.getBoundingClientRect();
        return rect ? rect.top + rect.height / 2 : 0;
      };
      const rowCenters = [title, ...buttons, ...(visible(hamburger) ? [hamburger] : [])].map(
        centerY,
      );
      const titleStyle = title ? getComputedStyle(title) : null;
      const hit = buttons.map((button) => {
        const before = getComputedStyle(button, "::before");
        const rect = button.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        // 21px, not 22: the two 44px areas meet in the 8px gap.
        const probes = [
          [cx - 21, cy],
          [cx + 21, cy],
          [cx, cy - 21],
          [cx, cy + 21],
        ] as const;
        return {
          width: Number.parseFloat(before.width),
          height: Number.parseFloat(before.height),
          probesHit: probes.map(([x, y]) => root?.elementFromPoint(x, y) === button),
        };
      });
      const controls = root?.querySelector(".controls-column")?.getBoundingClientRect();
      const feed = root?.querySelector(".feed-column")?.getBoundingClientRect();
      return {
        titleHeight: title?.getBoundingClientRect().height ?? 0,
        titleLineHeight: titleStyle ? Number.parseFloat(titleStyle.lineHeight) : 0,
        titleOverflow: (title?.scrollWidth ?? 0) - (title?.clientWidth ?? 0),
        rowSpread: Math.max(...rowCenters) - Math.min(...rowCenters),
        order: buttons.map((button) => button.getAttribute("aria-label")),
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        headerOverflow: (header?.scrollWidth ?? 0) - (header?.clientWidth ?? 0),
        hit,
        controlsRight: controls?.right ?? 0,
        feedLeft: feed?.left ?? 0,
        controlsTop: controls?.top ?? 0,
        feedTop: feed?.top ?? 0,
      };
    });

    // One line, level with the hamburger and the two icons, in Undo, Redo order.
    expect(geometry.titleHeight).toBeLessThan(geometry.titleLineHeight * 1.5);
    expect(geometry.titleOverflow).toBeLessThanOrEqual(0);
    expect(geometry.rowSpread).toBeLessThan(1);
    expect(geometry.order).toEqual(["Undo last settings change", "Redo last settings change"]);
    expect(geometry.headerOverflow).toBeLessThanOrEqual(0);
    expect(geometry.pageOverflow).toBeLessThanOrEqual(0);

    // Each icon keeps a 44px tap area that really answers to taps.
    expect(geometry.hit).toHaveLength(2);
    for (const button of geometry.hit) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      expect(button.probesHit).toEqual([true, true, true, true]);
    }

    if (width >= 1024) {
      // Two columns: controls on the left, the feed preview beside them.
      await expect(settings.locator(".feed-column")).toBeVisible();
      expect(geometry.feedLeft).toBeGreaterThanOrEqual(geometry.controlsRight - 1);
      expect(Math.abs(geometry.feedTop - geometry.controlsTop)).toBeLessThan(1);
    } else {
      // The feed is the page, with the controls in a sheet over its lower part.
      await expect(settings.locator(".feed-column")).toBeVisible();
      expect(geometry.controlsTop).toBeGreaterThan(geometry.feedTop);
    }
  });
}

for (const width of [1280, 320]) {
  test(`the Variety & time window screen works from the keyboard at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await openSettings(page);
    const settings = page.locator("settings-page");
    // Empty until a preview run has finished.
    const moves = settings.locator(".preview-moves");
    await page.evaluate(async () => {
      const modulePath = "/src/main.ts";
      const { getRootStore } = (await import(modulePath)) as { getRootStore(): RootStore };
      const service = getRootStore().services.feedApiService;
      const create = service.createFeedPreview.bind(service);
      Reflect.set(window, "__previewRequests", 0);
      service.createFeedPreview = (...args) => {
        Reflect.set(window, "__previewRequests", Number(Reflect.get(window, "__previewRequests")) + 1);
        return create(...args);
      };
    });
    const requests = () =>
      page.evaluate(() => Number(Reflect.get(window, "__previewRequests")));
    const edit = settings.getByRole("button", { name: "Edit Variety & time window" });
    const back = settings.getByRole("button", {
      name: "Back to settings from Variety & time window",
    });
    const reset = settings.getByRole("button", { name: "Reset everything to defaults" });
    const samePerson = settings.getByRole("slider", { name: "Same person again" });
    const horizontalOverflow = () =>
      settings
        .locator(".controls-column")
        .evaluate((column) =>
          Math.max(
            column.scrollWidth - column.clientWidth,
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        );

    await expect(edit).toBeVisible();
    // Politics is the row above Variety; the flat list keeps rows 16px apart.
    const politicsBox = await settings.locator(".politics-card").boundingBox();
    const rowBox = await settings.locator(".variety-row").boundingBox();
    if (!politicsBox || !rowBox) throw new Error("Expected the Politics row and the Variety row");
    expect(rowBox.y - (politicsBox.y + politicsBox.height)).toBeCloseTo(16, 0);
    expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

    await edit.focus();
    await page.keyboard.press("Enter");
    await expect(back).toBeFocused();
    await expect(
      settings.getByText("How far back to look, and how much variety.", { exact: true }),
    ).toBeVisible();
    // Nothing to preview yet: no request goes out, also after the pause.
    await page.waitForTimeout(900);
    expect(await requests()).toBe(0);
    await expect(moves).toBeEmpty();

    await samePerson.focus();
    // Right means "more often", so the slider runs opposite to the saved value.
    await samePerson.press("ArrowRight");
    await expect(samePerson).toHaveValue("0.4");
    await expect(samePerson).toHaveAttribute("aria-valuetext", "Sometimes");
    await expect(moves).not.toBeEmpty({ timeout: 12_000 });
    expect(await requests()).toBe(1);
    expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

    await back.focus();
    await page.keyboard.press("Enter");
    await expect(edit).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(samePerson).toHaveValue("0.4");
    await reset.focus();
    await page.keyboard.press("Enter");
    await expect(samePerson).toHaveValue("0.3");
    await expect(samePerson).toHaveAttribute("aria-valuetext", "Rarely");
    await expect(reset).toBeDisabled();
    await expect(back).toBeVisible();
  });
}

for (const width of [320, 960, 1600]) {
  test(`slider names and values share one line at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await openSettings(page);
    const settings = page.locator("settings-page");

    const expectLabelRows = async (names: string[]): Promise<void> => {
      const rows = settings.locator(".control-label-row");
      await expect(rows.locator(".component-title-text")).toHaveText(names);
      const geometry = await rows.evaluateAll((elements) =>
        elements.map((row) => {
          const name = row.querySelector(".component-title")?.getBoundingClientRect();
          const value = row.querySelector(".control-value")?.getBoundingClientRect();
          const slider = row.parentElement
            ?.querySelector("icon-range-slider")
            ?.getBoundingClientRect();
          if (!name || !value || !slider) throw new Error("Expected a name, value and slider");
          return {
            centreOffset: Math.abs(name.top + name.height / 2 - (value.top + value.height / 2)),
            gap: value.left - name.right,
            // 3px is where the thumb's outer edge stops at the slider's end.
            rightOffset: Math.abs(slider.right - 3 - value.right),
          };
        }),
      );
      for (const row of geometry) {
        expect(row.centreOffset).toBeLessThanOrEqual(1);
        expect(row.gap).toBeGreaterThanOrEqual(0);
        expect(row.rightOffset).toBeLessThanOrEqual(1);
      }
      const overflow = await settings
        .locator(".controls-column")
        .evaluate((column) =>
          Math.max(
            column.scrollWidth - column.clientWidth,
            document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        );
      expect(overflow).toBeLessThanOrEqual(0);
    };

    await expectLabelRows(["Source", "Tone", "Politics", "Prompt"]);
    await openVarietyView(page);
    await expectLabelRows(["Show posts from", "Same person again", "Same topic again"]);
  });
}

test("a long value wraps beside its name at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openSettings(page);
  await openVarietyView(page);
  const settings = page.locator("settings-page");

  for (const label of ["Same person again", "Same topic again"]) {
    const slider = page.getByRole("slider", { name: label });
    await slider.focus();
    await slider.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", "As often as they post");

    const row = settings.locator(".control-label-row").filter({
      has: page.getByRole("button", { name: `Learn more about ${label}`, exact: true }),
    });
    await expect(row.locator(".control-value")).toHaveText("As often as they post");
    const lines = await row.evaluate((element) => {
      const lineCount = (selector: string): number => {
        const target = element.querySelector(selector);
        if (!target) throw new Error(`Expected ${selector}`);
        const range = document.createRange();
        range.selectNodeContents(target);
        return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
      };
      return { name: lineCount(".component-title-text"), value: lineCount(".control-value") };
    });
    expect(lines.name).toBe(1);
    expect(lines.value).toBeGreaterThan(1);
  }

  const overflow = await settings
    .locator(".controls-column")
    .evaluate((column) =>
      Math.max(
        column.scrollWidth - column.clientWidth,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("navigation leaves Settings immediately without an unsaved-change dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await releaseFreshness(page, "2");
  await page.locator('.left-sidebar-desktop a[href="#/feedback/your-feed"]').click();
  await expect(page).toHaveURL(/#\/feedback\/your-feed$/);
  await expect(page.getByRole("dialog", { name: "Save your settings?" })).toHaveCount(0);
});

async function openHelpSheet(page: Page, label: string) {
  const info = page.getByRole("button", { name: `Learn more about ${label}`, exact: true });
  await info.click();
  const sheet = page.getByRole("dialog", { name: label, exact: true });
  await expect(sheet).toBeVisible();
  const gotIt = sheet.getByRole("button", { name: "Got it" });
  await expect(gotIt).toBeFocused();
  return { info, sheet, gotIt };
}

/** The sheet's box, with the size of the viewport it sits in. */
async function helpSheetGeometry(page: Page, label: string) {
  return page.getByRole("dialog", { name: label, exact: true }).evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      top: box.top,
      bottom: box.bottom,
      width: box.width,
      height: box.height,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: document.documentElement.clientHeight,
    };
  });
}

test("the help sheet closes by Escape, backdrop and Got it at 390px without saving", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            patchPreferences: (
              feedName: string,
              patch: Record<string, unknown>,
            ) => Promise<Record<string, unknown>>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const originalPatch = service.patchPreferences.bind(service);
    Reflect.set(window, "__myskyHelpSaveCount", 0);
    service.patchPreferences = async (feedName, patch) => {
      Reflect.set(
        window,
        "__myskyHelpSaveCount",
        Number(Reflect.get(window, "__myskyHelpSaveCount")) + 1,
      );
      return originalPatch(feedName, patch);
    };
  });

  const { info, sheet, gotIt } = await openHelpSheet(page, "Tone");
  const geometry = await helpSheetGeometry(page, "Tone");
  expect(geometry.left).toBeCloseTo(0, 0);
  expect(geometry.width).toBeCloseTo(geometry.viewportWidth, 0);
  expect(geometry.bottom).toBeCloseTo(geometry.viewportHeight, 0);
  expect((await gotIt.boundingBox())?.height).toBeGreaterThanOrEqual(44);

  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(info).toBeFocused();

  await openHelpSheet(page, "Tone");
  // Halfway between the top of the viewport and the top of the sheet.
  expect(geometry.top).toBeGreaterThan(20);
  await page.mouse.click(geometry.viewportWidth / 2, geometry.top / 2);
  await expect(sheet).toHaveCount(0);
  await expect(info).toBeFocused();

  await openHelpSheet(page, "Tone");
  await gotIt.click();
  await expect(sheet).toHaveCount(0);
  await expect(info).toBeFocused();

  expect(await page.evaluate(() => Number(Reflect.get(window, "__myskyHelpSaveCount")))).toBe(0);
});

test("the help sheet is 600px wide at the bottom at 800px", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 720 });
  await openSettings(page);
  await openHelpSheet(page, "Tone");

  const geometry = await helpSheetGeometry(page, "Tone");
  expect(geometry.width).toBeCloseTo(600, 0);
  expect(geometry.left + geometry.width / 2).toBeCloseTo(geometry.viewportWidth / 2, 0);
  expect(geometry.bottom).toBeCloseTo(geometry.viewportHeight, 0);
});

test("the help sheet is a centred dialog at 1280px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await openHelpSheet(page, "Tone");

  const geometry = await helpSheetGeometry(page, "Tone");
  expect(geometry.width).toBeCloseTo(420, 0);
  expect(geometry.left + geometry.width / 2).toBeCloseTo(geometry.viewportWidth / 2, 0);
  expect(geometry.top + geometry.height / 2).toBeCloseTo(geometry.viewportHeight / 2, 0);
  expect(geometry.bottom).toBeLessThan(geometry.viewportHeight);
});

test("the help sheet fits at 320px with Got it fully visible", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openSettings(page);

  const expectFits = async (label: string): Promise<void> => {
    const { sheet, gotIt } = await openHelpSheet(page, label);
    await expect(gotIt).toBeInViewport({ ratio: 1 });
    const overflow = await sheet.evaluate((element) => {
      const content = element.firstElementChild;
      if (!content) throw new Error("Expected the sheet content");
      return Math.max(
        content.scrollWidth - content.clientWidth,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
    });
    expect(overflow).toBeLessThanOrEqual(0);
    await gotIt.click();
    await expect(sheet).toHaveCount(0);
  };

  await expectFits("Tone");
  await openVarietyView(page);
  await expectFits("Same person again");
});

test("the first update leaves the top of the feed where it was", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  const feedTop = () =>
    settings.locator(".preview-viewport").evaluate((feed) => feed.getBoundingClientRect().top);
  const before = await feedTop();

  await releaseFreshness(page, "2");
  await expectMoves(settings, FRESHNESS_2_LINE);

  expect(await feedTop()).toBe(before);
});

test("the movement line matches the chips after a preview at 1280px", async ({ page }) => {
  const settings = await runFreshness2Preview(page, 1280, 720);
  const cards = settings.locator("settings-feed-preview .card");
  const keys = await cards.evaluateAll((elements) =>
    elements.slice(0, 7).map((card) => card.getAttribute("data-uri")?.split("/").pop() ?? ""),
  );
  expect(keys).toEqual(["post6", "post1", "preview-new", "post4", "post3", "post5", "extra-0"]);

  const chip = async (key: string): Promise<string> => {
    const movement = settings.locator(`settings-feed-preview .card[data-uri$="/${key}"] .movement`);
    const count = await movement.count();
    if (count === 0) return "none";
    return `${(await movement.getAttribute("class"))?.replace("movement ", "") ?? ""} ${normalise(await movement.textContent())}`;
  };
  expect(await chip("post6")).toBe("up 2");
  expect(await chip("post1")).toBe("down 1");
  expect(await chip("preview-new")).toBe("new New");
  expect(await chip("post4")).toBe("up 1");
  expect(await chip("post3")).toBe("down 3");
  expect(await chip("post5")).toBe("none");
  await expect(
    settings.locator('settings-feed-preview .movement.up[aria-label="Moved up 2 positions"]'),
  ).toHaveCount(1);

  // The chips on the first 10 cards agree with the line: 2 up, 2 down.
  const counts = await cards.evaluateAll((elements) => {
    const top = elements.slice(0, 10);
    const count = (kind: string) =>
      top.filter((card) => card.querySelector(`.movement.${kind}`)).length;
    return { up: count("up"), down: count("down") };
  });
  expect(counts).toEqual({ up: 2, down: 2 });
  const line = normalise(await settings.locator(".preview-moves").textContent());
  expect(line).toContain(`↑ ${String(counts.up)} moved up`);
  expect(line).toContain(`↓ ${String(counts.down)} moved down`);
  // post2 left the top 10 (and the preview): the one "left".
  await expect(settings.locator('settings-feed-preview .card[data-uri$="/post2"]')).toHaveCount(0);
  expect(line).toContain("✕ 1 left");
});

test("only building and the result are announced, never the opening hint", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  const moves = settings.locator(".preview-moves");
  await expect(moves).not.toHaveAttribute("aria-live", /.*/);
  await expect(moves).toBeEmpty();
  await expect(settings.locator(".preview-moves-hint")).toBeVisible();
  await expect(settings.locator("settings-feed-preview .feed")).not.toHaveAttribute(
    "aria-live",
    /.*/,
  );

  // The hidden announcer is the header's one live region.
  const announcer = settings.getByRole("status").and(settings.locator(".preview-announcer"));
  await expect(announcer).toBeEmpty();

  await releaseFreshness(page, "2");
  await expect(announcer).toHaveText("Building your new feed…");
  await expect(moves).toBeEmpty();
  await expectMoves(settings, FRESHNESS_2_LINE);
  await expect
    .poll(async () => normalise(await announcer.textContent()))
    .toBe(FRESHNESS_2_LINE);
  await expect(settings.locator(".preview-moves-hint")).toHaveCount(0);
  await expect(settings.locator("settings-feed-preview .feed")).not.toHaveAttribute(
    "aria-live",
    /.*/,
  );
});

for (const width of [320, 390, 1600]) {
  test(`the movement line and pills lay out without overflow at ${String(width)}px`, async ({
    page,
  }) => {
    const settings = await runFreshness2Preview(page, width);
    const geometry = await settings.evaluate((host) => {
      const root = host.shadowRoot;
      const feedHost = root?.querySelector("settings-feed-preview");
      const feedRoot = feedHost?.shadowRoot;
      const over = (element: Element | null | undefined) =>
        element ? element.scrollWidth - element.clientWidth : Number.NaN;
      const cards = Array.from(feedRoot?.querySelectorAll(".card") ?? []);
      const moves = root?.querySelector(".preview-moves");
      const header = root?.querySelector(".preview-header");
      const lines = (element: Element): number => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
      };
      const pills = cards.map((card) => {
        const cardRect = card.getBoundingClientRect();
        const pill = card.querySelector(".rank-pill")?.getBoundingClientRect();
        const row = card.querySelector(".engagement")?.getBoundingClientRect();
        const why = card.querySelector(".why-btn");
        const whyRect = why?.getBoundingClientRect();
        const after = why ? getComputedStyle(why, "::after") : null;
        const tapHeight = after ? Number.parseFloat(after.height) : 0;
        return {
          inside:
            !!pill &&
            pill.left >= cardRect.left &&
            pill.right <= cardRect.right &&
            pill.top >= cardRect.top &&
            pill.bottom <= cardRect.bottom,
          atRightEnd: !!pill && !!row && Math.abs(pill.right - row.right) <= 1,
          tapHeight,
          // The card inside its 1px border.
          cardHeight: cardRect.height - 2,
          whyHeight: whyRect?.height ?? 0,
          pillHeight: pill?.height ?? 0,
        };
      });
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        column: over(root?.querySelector(".feed-column")),
        scroll: over(root?.querySelector(".feed-scroll")),
        moves: over(moves),
        cards: cards.map(over).filter((value) => value > 0).length,
        cardCount: cards.length,
        insideHeader: !!header && moves?.closest(".preview-header") === header,
        partLines: Array.from(moves?.querySelectorAll(".move-part") ?? []).map(lines),
        pills,
      };
    });

    expect(geometry.page).toBeLessThanOrEqual(0);
    expect(geometry.column).toBeLessThanOrEqual(0);
    expect(geometry.scroll).toBeLessThanOrEqual(0);
    expect(geometry.moves).toBeLessThanOrEqual(0);
    expect(geometry.cards).toBe(0);
    expect(geometry.cardCount).toBeGreaterThan(0);
    expect(geometry.insideHeader).toBe(true);
    expect(geometry.partLines).toEqual([1, 1, 1]);
    for (const pill of geometry.pills) {
      expect(pill.inside).toBe(true);
      expect(pill.atRightEnd).toBe(true);
    }
    if (width < 1024) {
      for (const pill of geometry.pills) {
        expect(pill.tapHeight).toBeGreaterThanOrEqual(44);
        // Below the desktop breakpoint "Why?" takes a tap anywhere on the card.
        expect(Math.abs(pill.tapHeight - pill.cardHeight)).toBeLessThanOrEqual(1);
      }
    }
  });
}

/** Holds the next preview request until `window.__releasePreview()`. */
async function holdPreview(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: { createFeedPreview: (...args: unknown[]) => Promise<unknown> };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const original = service.createFeedPreview.bind(service);
    service.createFeedPreview = async (...args) => {
      await new Promise<void>((resolve) => {
        Reflect.set(window, "__releasePreview", resolve);
      });
      return original(...args);
    };
  });
}

/** The preview header's boxes, measured from its top left corner. */
function headerLayout(settings: Locator) {
  return settings.evaluate((host) => {
    const root = host.shadowRoot;
    const get = (selector: string) => root?.querySelector<HTMLElement>(selector) ?? null;
    const header = get(".preview-header");
    const title = get(".preview-title");
    const message = get(".preview-message");
    if (!header || !title || !message) throw new Error("Expected the preview header");
    const box = header.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    const messageBox = message.getBoundingClientRect();
    const buttons = Array.from(
      header.querySelectorAll<HTMLElement>(".hamburger-btn, .settings-toggle"),
    ).map((button) => {
      const rect = button.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      return {
        centerOffset: rect.top + rect.height / 2 - (titleBox.top + titleBox.height / 2),
        clearOfTitle: rect.right <= titleBox.left || rect.left >= titleBox.right,
        inside: rect.top >= box.top && rect.left >= box.left && rect.right <= box.right,
        // The corners of a 44px square from the top of the header answer a tap.
        tappable: [-21.5, 21.5].every((x) =>
          [0.5, 43.5].every((y) => root?.elementFromPoint(centerX + x, box.top + y) === button),
        ),
      };
    });
    const sheetHeader = get(".controls-column .sticky-header")?.getBoundingClientRect();
    return {
      headers: root?.querySelectorAll(".preview-header").length ?? 0,
      height: box.height,
      gapToPosts: (get(".preview-viewport")?.getBoundingClientRect().top ?? 0) - box.bottom,
      titleTop: titleBox.top - box.top,
      titleInside:
        titleBox.top >= box.top && titleBox.left >= box.left && titleBox.right <= box.right,
      // The 1px bottom border is inside the header.
      messageInside:
        messageBox.bottom <= box.bottom - 1 &&
        messageBox.left >= box.left &&
        messageBox.right <= box.right,
      messageLines: Math.round(
        messageBox.height / Number.parseFloat(getComputedStyle(message).lineHeight),
      ),
      overflow: header.scrollWidth - header.clientWidth,
      bottomLines: sheetHeader ? box.bottom - sheetHeader.bottom : Number.NaN,
      buttons,
    };
  });
}

for (const [width, resultLines] of [
  [320, 2],
  [360, 1],
  [390, 1],
  [1024, 2],
  [1440, 1],
] as const) {
  test(`one preview header holds the title and each message at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubPostImages(page);
    await openSettings(page);
    const settings = page.locator("settings-page");
    const message = settings.locator(".preview-message");
    await expect(settings.locator(".preview-moves-hint")).toBeVisible();
    await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
    const opening = await headerLayout(settings);

    await holdPreview(page);
    await releaseFreshness(page, "2");
    await expect(message).toHaveText("Building your new feed…");
    const building = await headerLayout(settings);

    await page.waitForFunction(() => Reflect.has(window, "__releasePreview"));
    await page.evaluate(() => {
      (Reflect.get(window, "__releasePreview") as () => void)();
    });
    await expectMoves(settings, FRESHNESS_2_LINE);
    const result = await headerLayout(settings);

    for (const layout of [opening, building, result]) {
      expect(layout.headers).toBe(1);
      expect(layout.height).toBe(60);
      expect(Math.abs(layout.gapToPosts)).toBeLessThanOrEqual(0.5);
      expect(layout.titleTop).toBe(opening.titleTop);
      expect(layout.titleInside).toBe(true);
      expect(layout.messageInside).toBe(true);
      expect(layout.overflow).toBeLessThanOrEqual(0);
      expect(layout.buttons).toHaveLength(width < 1024 ? 2 : 0);
      for (const button of layout.buttons) {
        expect(Math.abs(button.centerOffset)).toBeLessThanOrEqual(1);
        expect(button.clearOfTitle).toBe(true);
        expect(button.inside).toBe(true);
        expect(button.tappable).toBe(true);
      }
      if (width >= 1024) expect(Math.abs(layout.bottomLines)).toBeLessThanOrEqual(0.5);
    }
    expect(building.messageLines).toBe(1);
    expect(result.messageLines).toBe(resultLines);
  });
}

/**
 * Makes every preview come back in reverse order, with two new posts at the top:
 * the mock keeps the same list for Politics.
 */
async function reshufflePreviews(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const modulePath = "/src/main.ts";
    const appModule = (await import(modulePath)) as {
      getRootStore(): {
        services: {
          feedApiService: {
            getFeedPreview: (requestId: string) => Promise<{ items?: unknown[] }>;
          };
        };
      } | null;
    };
    const service = appModule.getRootStore()?.services.feedApiService;
    if (!service) throw new Error("Mock feed service unavailable");
    const original = service.getFeedPreview.bind(service);
    service.getFeedPreview = async (requestId) => {
      const detail = await original(requestId);
      const items = ([...(detail.items ?? [])].reverse() as { atUri: string }[]).map(
        (item, index) => (index < 2 ? { ...item, atUri: `${item.atUri}-new` } : item),
      );
      return { ...detail, items };
    };
  });
}

type SkeletonMove = {
  to: number;
  cardHeight: number;
  overflow: string;
  background: string;
  border: string;
  shownContent: number;
};

/** One change from a fresh Settings page, through the steps every change shows. */
async function expectUpdateSteps(page: Page, slider: string, value: string): Promise<string> {
  await openSettings(page);
  const settings = page.locator("settings-page");
  const message = settings.locator(".preview-message");
  const surface = settings.locator(".preview-surface");
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  await reshufflePreviews(page);
  await holdPreview(page);
  await recordFeedPhases(settings);
  // Notes what the header and the badge show as each card starts to move, and
  // how a new card looks while its skeleton is on the way.
  await settings.evaluate((host) => {
    const said: string[] = [];
    const badgeLeaving: boolean[] = [];
    const skeletons: SkeletonMove[] = [];
    Object.assign(window, { saidWhileMoving: said, badgeLeaving, skeletons });
    const animate = Element.prototype.animate;
    HTMLElement.prototype.animate = function (this: HTMLElement, frames, options) {
      if (this.matches(".card")) {
        said.push(host.shadowRoot?.querySelector(".preview-message")?.textContent.trim() ?? "");
        const badge = host.shadowRoot?.querySelector(".preview-badge");
        badgeLeaving.push(badge?.classList.contains("leaving") ?? false);
      }
      const card = this.parentElement;
      if (this.matches(".bones") && card && Array.isArray(frames)) {
        const style = getComputedStyle(card);
        skeletons.push({
          to: Number.parseFloat(String(frames.at(-1)?.["height"])),
          // The skeleton reaches 1px past the card on each side.
          cardHeight: card.getBoundingClientRect().height,
          overflow: style.overflow,
          background: style.backgroundColor,
          border: style.borderTopColor,
          shownContent: [...card.children].filter(
            (child) => child !== this && getComputedStyle(child).opacity !== "0",
          ).length,
        });
      }
      return animate.call(this, frames, options);
    };
  });

  await page.getByRole("slider", { name: slider, exact: true }).evaluate((input, next) => {
    if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);

  await expect(message).toHaveText("Building your new feed…");
  await expect(settings.locator(".preview-announcer")).toHaveText("Building your new feed…");
  await expect(settings.locator(".preview-generation-overlay")).toHaveCount(0);
  await expect(surface).toHaveCSS("opacity", "1");

  // The badge sits in the middle of the posts and lets a click through.
  const badge = settings.locator(".preview-badge");
  await expect(badge).toBeVisible();
  const place = await settings.evaluate((host) => {
    const root = host.shadowRoot;
    const circle = root?.querySelector(".preview-badge-circle")?.getBoundingClientRect();
    const viewport = root?.querySelector(".preview-viewport")?.getBoundingClientRect();
    if (!root || !circle || !viewport) throw new Error("Expected the badge");
    const x = circle.left + circle.width / 2;
    const y = circle.top + circle.height / 2;
    return {
      offCentreX: x - (viewport.left + viewport.width / 2),
      offCentreY: y - (viewport.top + viewport.height / 2),
      hitsPosts: Boolean(root.elementFromPoint(x, y)?.closest(".feed-scroll")),
    };
  });
  expect(Math.abs(place.offCentreX)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(place.offCentreY)).toBeLessThanOrEqual(0.5);
  expect(place.hitsPosts).toBe(true);

  await page.waitForFunction(() => Reflect.has(window, "__releasePreview"));
  await page.evaluate(() => {
    (Reflect.get(window, "__releasePreview") as () => void)();
  });
  await expect(message).not.toHaveText("Building your new feed…", { timeout: 12_000 });
  await expect(badge).toHaveCount(0);
  const said = await page.evaluate(() => Reflect.get(window, "saidWhileMoving") as string[]);
  expect(said.length).toBeGreaterThan(0);
  expect(new Set(said)).toEqual(new Set(["Building your new feed…"]));
  expect(
    new Set(await page.evaluate(() => Reflect.get(window, "badgeLeaving") as boolean[])),
  ).toEqual(new Set([true]));

  // The two leaving posts turn into skeletons, which last until the new posts show.
  const phases = await feedPhases(page);
  expect(phases.map(({ name, skeletons }) => [name, skeletons])).toEqual([
    ["fade-out", 2],
    ["move", 2],
    ["fade-in", 2],
    ["idle", 0],
  ]);
  // The posts start to leave as soon as the new list is accepted.
  expect((phases.at(-1)?.at ?? Number.NaN) - (phases[0]?.at ?? Number.NaN)).toBeLessThan(2000);

  const moved = await page.evaluate(() => Reflect.get(window, "skeletons") as SkeletonMove[]);
  expect(moved.length).toBeGreaterThan(0);
  for (const skeleton of moved) {
    expect(Math.abs(skeleton.to - skeleton.cardHeight)).toBeLessThanOrEqual(1);
    expect(skeleton.overflow).toBe("visible");
    expect(skeleton.background).toBe("rgba(0, 0, 0, 0)");
    expect(skeleton.border).toBe("rgba(0, 0, 0, 0)");
    expect(skeleton.shownContent).toBe(0);
  }
  await expect(surface).toHaveCSS("opacity", "1");
  const result = normalise(await settings.locator(".preview-moves").textContent());
  expect(result).toContain("Your top 10 posts");
  return result;
}

for (const width of [1280, 390]) {
  test(`a source change and a Politics change show the same steps at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubPostImages(page);
    const source = await expectUpdateSteps(page, "Source", "1");

    const second = await page.context().newPage();
    await second.setViewportSize({ width, height: 800 });
    await stubPostImages(second);
    const politics = await expectUpdateSteps(second, "Politics multiplier", "1.5");

    expect(politics).toBe(source);
  });
}

/**
 * The tallest stretch of the visible list, up to where the new list ends, that
 * neither a post nor a skeleton covers, and the usual gap between two cards.
 */
function tallestBlank(settings: Locator): Promise<{ blank: number; gap: number }> {
  return settings.evaluate((host) => {
    const view = host.shadowRoot?.querySelector(".preview-viewport")?.getBoundingClientRect();
    const feed = host.shadowRoot
      ?.querySelector("settings-feed-preview")
      ?.shadowRoot?.querySelector(".feed");
    const last = [...(feed?.querySelectorAll(".card:not(.removed)") ?? [])].at(-1);
    if (!view || !feed || !last) throw new Error("Expected the preview list");
    const style = getComputedStyle(feed);
    // A new card shows nothing of its own while it moves: only skeletons cover.
    const boxes = [...feed.querySelectorAll(".card:not(.new), .bones")]
      .map((element) => element.getBoundingClientRect())
      .sort((a, b) => a.top - b.top);
    // Where the last card lands, without the slide it is still in.
    const end =
      last.getBoundingClientRect().bottom - new DOMMatrix(getComputedStyle(last).transform).m42;
    const bottom = Math.min(view.bottom, window.innerHeight, end);
    let covered = Math.max(
      view.top,
      feed.getBoundingClientRect().top + Number.parseFloat(style.paddingTop),
    );
    let blank = 0;
    for (const box of boxes) {
      if (box.top >= bottom) break;
      blank = Math.max(blank, box.top - covered);
      covered = Math.max(covered, box.bottom);
    }
    return { blank: Math.max(blank, bottom - covered), gap: Number.parseFloat(style.rowGap) };
  });
}

for (const width of [1280, 390]) {
  test(`no blank opens in the list while posts slide at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubPostImages(page);
    await openSettings(page);
    const settings = page.locator("settings-page");
    const cards = settings.locator("settings-feed-preview .card");
    await expect(cards).toHaveCount(6);
    await reshufflePreviews(page);
    // Holds each slide where it starts, to step through it.
    await page.evaluate(() => {
      const slides: Animation[] = [];
      Object.assign(window, { slides });
      const animate = Element.prototype.animate;
      HTMLElement.prototype.animate = function (this: HTMLElement, frames, options) {
        const animation = animate.call(this, frames, options);
        animation.pause();
        slides.push(animation);
        return animation;
      };
    });

    await page
      .getByRole("slider", { name: "Politics multiplier", exact: true })
      .evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
        input.value = "1.5";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await page.waitForFunction(() => (Reflect.get(window, "slides") as unknown[]).length > 0);

    // One skeleton waits in each place of the new list.
    await expect(settings.locator("settings-feed-preview .place")).toHaveCount(6);

    for (const at of [100, 200, 350, 500]) {
      await page.evaluate((time) => {
        for (const slide of Reflect.get(window, "slides") as Animation[]) slide.currentTime = time;
      }, at);
      const { blank, gap } = await tallestBlank(settings);
      expect(blank, `blank at ${String(at)} ms`).toBeLessThanOrEqual(gap + 1);
    }

    await page.evaluate(() => {
      for (const slide of Reflect.get(window, "slides") as Animation[]) slide.finish();
    });
    await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/);
    await expect(settings.locator("settings-feed-preview .bones")).toHaveCount(0);
  });
}

test("a post opens Why? while a run is under way at 1280px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  await holdPreview(page);
  await releaseFreshness(page, "2");
  await page.waitForFunction(() => Reflect.has(window, "__releasePreview"));

  await openPreviewWhy(settings, "post4");
  await expect(settings.locator(".preview-message")).toHaveText("Building your new feed…");
  await settings.getByRole("button", { name: BACK_FROM_WHY }).click();

  await page.evaluate(() => {
    (Reflect.get(window, "__releasePreview") as () => void)();
  });
  await expectMoves(settings, FRESHNESS_2_LINE);
});

const BACK_FROM_WHY = "Back from Why am I seeing this post?";

/** Presses "Why? ›" on the preview post with this key; waits for the screen. */
async function openPreviewWhy(settings: Locator, key: string): Promise<void> {
  await settings.locator(`settings-feed-preview .card[data-uri$="/${key}"] .why-btn`).click();
  await expect(settings.locator("why-this-post")).toBeVisible();
}

/** The key of the post whose "Why? ›" has focus in the preview list, or "". */
function focusedWhyKey(settings: Locator): Promise<string> {
  return settings.locator("settings-feed-preview").evaluate((host) => {
    const active = host.shadowRoot?.activeElement;
    if (!active?.classList.contains("why-btn")) return "";
    return active.closest("[data-uri]")?.getAttribute("data-uri")?.split("/").pop() ?? "";
  });
}

test("an update moves a scrolled feed without scrolling it: each card starts from where it was", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  const scroller = settings.locator(".feed-scroll");
  await expect(settings.locator("settings-feed-preview .card")).toHaveCount(6);
  await expect(scroller).toHaveCSS("overflow-anchor", "none");
  await openVarietyView(page);

  // Where each card is now, then where each slide starts from.
  await settings.locator("settings-feed-preview").evaluate((host) => {
    const root = host.shadowRoot;
    const scrolled = host.closest<HTMLElement>(".feed-scroll");
    if (!root || !scrolled) throw new Error("Expected the preview list");
    scrolled.scrollTop = 150;
    const cards = [...root.querySelectorAll<HTMLElement>(".feed > [data-uri]")];
    const record = {
      before: Object.fromEntries(
        cards.map((card) => [card.dataset["uri"] ?? "", card.getBoundingClientRect().top]),
      ),
      starts: {} as Record<string, number>,
      scrolls: 0,
    };
    Object.assign(window, { movementRecord: record });
    scrolled.addEventListener("scroll", () => {
      record.scrolls += 1;
    });
    // The scroll set above reports itself once.
    requestAnimationFrame(() => {
      record.scrolls = 0;
    });
    const animate = Element.prototype.animate;
    HTMLElement.prototype.animate = function (this: HTMLElement, frames, options) {
      const first = Array.isArray(frames) ? String(frames[0]?.["transform"]) : "";
      const offset = /translateY\((-?[\d.]+)px\)/.exec(first)?.[1];
      const uri = this.dataset["uri"];
      if (uri && offset !== undefined) {
        record.starts[uri] = this.getBoundingClientRect().top + Number(offset);
      }
      return animate.call(this, frames, options);
    };
  });

  // Focus on a post's button, which the reorder moves, stays with that post.
  await settings.locator("settings-feed-preview").evaluate((host) => {
    host.shadowRoot
      ?.querySelector<HTMLElement>('[data-uri$="/post4"] .why-btn')
      ?.focus({ preventScroll: true });
  });

  // The new order puts a post above the one at the top of what is shown.
  await releaseFreshness(page, "2");
  const status = settings.locator(".preview-message");
  await expect(status).toHaveText("Building your new feed…");
  await expect(status).not.toHaveText("Building your new feed…", { timeout: 12_000 });
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
    timeout: 12_000,
  });

  const { before, starts, scrolls } = await page.evaluate(
    () =>
      (
        window as unknown as {
          movementRecord: {
            before: Record<string, number>;
            starts: Record<string, number>;
            scrolls: number;
          };
        }
      ).movementRecord,
  );
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(150);
  expect(scrolls).toBe(0);
  expect(await focusedWhyKey(settings)).toBe("post4");
  expect(Object.keys(starts).length).toBeGreaterThan(0);
  const listed = await settings
    .locator("settings-feed-preview .feed > [data-uri]")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("data-uri")));
  const leftFrom = Object.entries(before)
    .filter(([uri]) => !listed.includes(uri))
    .map(([, top]) => top);
  for (const [uri, start] of Object.entries(starts)) {
    // A new post starts, under its skeleton, where a leaving one was.
    const own = before[uri];
    const from = own === undefined ? leftFrom : [own];
    const off = Math.min(...from.map((top) => Math.abs(start - top)));
    expect(off, uri).toBeLessThanOrEqual(1);
  }
});

test("Why? opens inside Tune at 1280px: the header and line stay, Back and Your setting work, an update leaves it open", async ({
  page,
}) => {
  const settings = await runFreshness2Preview(page, 1280, 720);
  const scroller = settings.locator(".feed-scroll");
  await scroller.evaluate((element) => {
    element.scrollTop = 40;
  });

  await openPreviewWhy(settings, "post4");
  const scrollWithWhy = await scroller.evaluate((element) => element.scrollTop);
  // It covers the post list only: the header and line are still there.
  await expect(settings.locator(".preview-header")).toBeVisible();
  await expect(settings.locator(".preview-moves")).toHaveText(FRESHNESS_2_LINE);
  await expect(settings.getByRole("button", { name: BACK_FROM_WHY })).toBeFocused();
  const boxes = await settings.evaluate((host) => {
    const root = host.shadowRoot;
    const rect = (selector: string) => root?.querySelector(selector)?.getBoundingClientRect();
    return {
      layer: rect(".why-layer"),
      viewport: rect(".preview-viewport"),
      line: rect(".preview-moves"),
    };
  });
  expect(boxes.layer?.top).toBeGreaterThanOrEqual((boxes.line?.bottom ?? 0) - 1);
  expect(Math.abs((boxes.layer?.top ?? 0) - (boxes.viewport?.top ?? 1))).toBeLessThanOrEqual(1);

  // Back: the screen closes, the same post's "Why? ›" has focus, the list has not moved.
  await settings.getByRole("button", { name: BACK_FROM_WHY }).click();
  await expect(settings.locator("why-this-post")).toHaveCount(0);
  expect(await focusedWhyKey(settings)).toBe("post4");
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(scrollWithWhy);

  // "Your setting ›": the screen stays open and the slider on the left has focus.
  await openPreviewWhy(settings, "post1");
  await settings.locator('why-this-post .setting-link[data-control="source"]').click();
  await expect(page.getByRole("slider", { name: "Source", exact: true })).toBeFocused();
  await expect(settings.locator("why-this-post")).toBeVisible();

  // The update after a change leaves it open: the post is still in the list.
  await releaseFreshness(page, "5");
  await expectMoves(settings, "Your top 10 posts are the same as before.");
  await expect(settings.locator("why-this-post")).toBeVisible();
  await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/);
});

test("Why? covers the whole screen at 390px; Back returns to the preview and Your setting lands in Tune", async ({
  page,
}) => {
  const settings = await runFreshness2Preview(page, 390, 800);

  await openPreviewWhy(settings, "post1");
  const covers = await settings.evaluate((host) => {
    const layer = host.shadowRoot?.querySelector(".why-layer")?.getBoundingClientRect();
    return {
      left: layer?.left,
      top: layer?.top,
      width: layer?.width,
      height: layer?.height,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
    };
  });
  expect(covers.left).toBe(0);
  expect(covers.top).toBe(0);
  expect(covers.width).toBe(covers.viewportWidth);
  expect(covers.height).toBe(covers.viewportHeight);
  await expect(settings.getByRole("button", { name: BACK_FROM_WHY })).toBeFocused();

  await settings.getByRole("button", { name: BACK_FROM_WHY }).click();
  await expect(settings.locator("why-this-post")).toHaveCount(0);
  await expect(settings.locator(".feed-column")).toBeVisible();
  expect(await focusedWhyKey(settings)).toBe("post1");

  await openPreviewWhy(settings, "post1");
  await settings.locator('why-this-post .setting-link[data-control="source"]').click();
  await expect(settings.locator("why-this-post")).toHaveCount(0);
  await expect(settings.locator(".feed-column")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Source", exact: true })).toBeFocused();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Your setting from a tucked sheet shows the slider under the sheet's header, motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const settings = await runFreshness2Preview(page, 390, 700);
    const posts = settings.locator("settings-feed-preview .card");
    const back = settings.getByRole("button", { name: "Back to settings from Variety & time window" });
    await back.click();

    for (const [control, name] of [
      ["source", "Source"],
      ["tone", "Tone"],
      ["politics", "Politics multiplier"],
      ["author", "Same person again"],
    ] as const) {
      await settings.getByRole("button", { name: "Hide settings" }).click();
      const link = settings.locator(`why-this-post .setting-link[data-control="${control}"]`);
      // The first post whose Why screen has this setting.
      let found = false;
      for (let index = 0; index < (await posts.count()) && !found; index++) {
        await posts.nth(index).click({ position: { x: 20, y: 20 } });
        await expect(settings.locator("why-this-post .step").first()).toBeVisible();
        found = (await link.count()) > 0;
        if (!found) await settings.getByRole("button", { name: BACK_FROM_WHY }).click();
      }
      expect(found, `a post with the ${control} setting`).toBe(true);
      await link.click();

      const input = page.getByRole("slider", { name, exact: true });
      await expect(input).toBeFocused();
      const slider = settings.locator("icon-range-slider").filter({ has: input });
      const header = settings.locator(".controls-column .sticky-header");
      // How far the slider reaches past either edge of what the open sheet shows.
      const hidden = async () => {
        const box = await slider.boundingBox();
        const top = await header.boundingBox();
        if (!box || !top) return Number.POSITIVE_INFINITY;
        return Math.max(top.y + top.height - box.y, box.y + box.height - 700);
      };
      await expect
        .poll(async () => (await settings.locator(".controls-column").boundingBox())?.height)
        .toBeCloseTo(700 * 0.62, 0);
      await expect.poll(hidden, { message: name }).toBeLessThanOrEqual(0);
    }
  });
}

test("widening past 1024px and back keeps the preview's page, place and focus", async ({ page }) => {
  const settings = await runFreshness2Preview(page, 960, 700);
  const scroller = settings.locator(".feed-scroll");
  await settings.getByRole("button", { name: "Next preview page" }).click();
  await expect(settings.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  await scroller.evaluate((element) => {
    element.scrollTop = 300;
  });
  const key = await settings.locator("settings-feed-preview").evaluate((host) => {
    const card = host.shadowRoot?.querySelectorAll<HTMLElement>(".card")[2];
    card?.querySelector<HTMLElement>(".why-btn")?.focus({ preventScroll: true });
    return card?.dataset["uri"]?.split("/").pop() ?? "";
  });
  expect(await focusedWhyKey(settings)).toBe(key);

  for (const width of [1100, 960]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(settings.locator(".settings-toggle")).toHaveCount(width < 1024 ? 1 : 0);
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBe(300);
    await expect.poll(() => focusedWhyKey(settings)).toBe(key);
    await expect(settings.getByText("Page 2 of 3", { exact: true })).toBeVisible();
  }
});

for (const width of [320, 390, 1024, 1600]) {
  test(`the Why screen has no horizontal overflow at ${String(width)}px`, async ({ page }) => {
    const settings = await runFreshness2Preview(page, width, 800);
    await openPreviewWhy(settings, "post1");

    const overflow = await settings.evaluate((host) => {
      const root = host.shadowRoot;
      const over = (element: Element | null | undefined) =>
        element ? element.scrollWidth - element.clientWidth : Number.NaN;
      const why = root?.querySelector("why-this-post");
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        column: over(root?.querySelector(".feed-column")),
        layer: over(root?.querySelector(".why-layer")),
        screen: over(why),
        inside: over(why?.shadowRoot?.querySelector(".screen")),
      };
    });
    expect(overflow.page).toBeLessThanOrEqual(0);
    expect(overflow.column).toBeLessThanOrEqual(0);
    expect(overflow.layer).toBeLessThanOrEqual(0);
    expect(overflow.screen).toBeLessThanOrEqual(0);
    expect(overflow.inside).toBeLessThanOrEqual(0);
  });
}

test("reduced motion swaps the order in one render, with no animation phases", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubPostImages(page);
  await openSettings(page);
  const settings = page.locator("settings-page");
  const feed = settings.locator("settings-feed-preview .feed");
  await expect(feed).toBeVisible();
  await feed.evaluate((element) => {
    const seen: string[] = [element.getAttribute("class") ?? ""];
    Reflect.set(window, "__feedClasses", seen);
    new MutationObserver(() => {
      seen.push(element.getAttribute("class") ?? "");
    }).observe(element, { attributes: true, attributeFilter: ["class"] });
  });

  await releaseFreshness(page, "2");
  await expectMoves(settings, FRESHNESS_2_LINE);
  await expect(feed).toHaveClass(/idle/);

  const seen = await page.evaluate(() => Reflect.get(window, "__feedClasses") as string[]);
  expect(seen.length).toBeGreaterThan(0);
  for (const className of seen) {
    expect(className).not.toMatch(/fade-out|move|fade-in/);
  }
  const keys = await settings
    .locator("settings-feed-preview .card")
    .evaluateAll((cards) =>
      cards.slice(0, 6).map((card) => card.getAttribute("data-uri")?.split("/").pop() ?? ""),
    );
  expect(keys).toEqual(["post6", "post1", "preview-new", "post4", "post3", "post5"]);
  // The first six cards: five chips, post5 kept its place.
  const chipsOnFirstSix = await settings
    .locator("settings-feed-preview .card")
    .evaluateAll(
      (cards) => cards.slice(0, 6).filter((card) => card.querySelector(".movement")).length,
    );
  expect(chipsOnFirstSix).toBe(5);
  expect(normalise(await settings.locator(".preview-moves").textContent())).toBe(
    FRESHNESS_2_LINE,
  );
});
