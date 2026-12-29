import { expect, test, type Page } from "@playwright/test";
import { ALGORITHMS } from "../src/constants/algorithms";
import type { RootStore } from "../src/stores/root-store";

const SOURCE_ROW_NAMES = [
  "People you follow",
  "Liked by them",
  "Your interests",
  "Popular",
] as const;

/** Opens "Where posts come from" from the Source dial's value link. */
async function openSourcesView(page: Page): Promise<void> {
  const view = page.locator("settings-page .sources-view");
  if ((await view.count()) === 0) {
    await page.locator("settings-page .source-value-link").click();
  }
  await expect(view).toBeVisible();
}

/** Moves one source slider on the screen and releases it. `share` is 0–1. */
async function setSourceShare(page: Page, name: string, share: string): Promise<void> {
  await page
    .getByRole("slider", { name: `${name} amount`, exact: true })
    .evaluate((input, next) => {
      if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
      input.value = next;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, share);
}

/** Reads each source row's value in words, top to bottom. */
async function expectSourceWords(page: Page, words: string[]): Promise<void> {
  await expect(page.locator("settings-page .source-row .control-value")).toHaveText(words);
}

test.describe("feed-scoped navigation", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/#\/feed\/your-feed$/);
  });

  test("navigates within the menu and remembers the last page", async ({ page }) => {
    const desktop = page.locator(".left-sidebar-desktop");
    await expect(desktop.locator("#desktop-navigation")).toBeVisible();
    await desktop.locator('a[href="#/settings/your-feed"]').click();

    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await expect(page.locator("settings-page")).toBeVisible();
    await expect(desktop.locator('.nav-link[aria-current="page"]')).toHaveAttribute(
      "href",
      "#/settings/your-feed",
    );

    await desktop.locator('a[href="#/feedback/your-feed"]').click();
    await expect(page).toHaveURL(/#\/feedback\/your-feed$/);
    await page.goBack();
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await expect(page.locator("settings-page")).toBeVisible();

    await page.goto("/#/auth/finish?token=test-token&return_url=/settings");
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await expect(
      page.locator('.left-sidebar-desktop .nav-link[aria-current="page"]'),
    ).toHaveAttribute("href", "#/settings/your-feed");
  });

  test("lists the menu in order, expanded, collapsed and in the drawer", async ({ page }) => {
    const itemNames = [
      "Tune your feed",
      "Why am I seeing these posts?",
      "Send feedback",
      "Open MySky in Bluesky (opens in a new tab)",
    ];
    const desktop = page.locator(".left-sidebar-desktop");
    // User first, then the four items, then Sign out last.
    await expect(desktop.locator(".sidebar-nav-wrapper > *")).toHaveClass([
      /user-section/,
      /sidebar-scroll/,
      /signout-section/,
    ]);
    await expect(desktop.locator(".user-section")).toContainText("@");
    expect(
      await desktop
        .locator(".menu-items > a")
        .evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))),
    ).toEqual(itemNames);
    await expect(desktop.locator(".feed-group, .algo-btn, .feed-subnav")).toHaveCount(0);
    await expect(desktop.getByText(/Best of Friends|Random/)).toHaveCount(0);
    await expect(desktop.getByRole("button", { name: "Sign out" })).toBeVisible();
    await expect(desktop.getByText("Your settings stay saved")).toBeVisible();

    await desktop.getByRole("button", { name: "Collapse navigation" }).click();
    await expect(desktop).toHaveCSS("width", "72px");
    // Icons only, but every item keeps its name.
    await expect(desktop.locator(".menu-items > a")).toHaveCount(4);
    expect(
      await desktop
        .locator(".nav-label")
        .evaluateAll((labels) => labels.map((label) => getComputedStyle(label).display)),
    ).toEqual(["none", "none", "none", "none", "none"]);
    expect(
      await desktop
        .locator(".menu-items > a")
        .evaluateAll((links) => links.map((link) => link.getAttribute("title"))),
    ).toEqual([
      "Tune your feed",
      "Why am I seeing these posts?",
      "Send feedback",
      "Open MySky in Bluesky",
    ]);
    await expect(desktop.getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    await page.locator("feed-page").getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.locator(".drawer.open");
    await expect(drawer).toBeVisible();
    expect(
      await drawer
        .locator(".menu-items > a")
        .evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))),
    ).toEqual(itemNames);
    await expect(drawer.locator(".feed-group, .algo-btn, .feed-subnav")).toHaveCount(0);
    await expect(drawer.getByText(/Best of Friends|Random/)).toHaveCount(0);
    await expect(drawer.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("replaces an old Random link with your feed", async ({ page }) => {
    await page.evaluate(() => {
      window.location.hash = "/settings/your-feed";
    });
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await page.evaluate(() => {
      window.location.hash = "/feed/random";
    });
    await expect(page).toHaveURL(/#\/feed\/your-feed$/);
    await expect(page.locator("feed-page")).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await expect(page.locator("settings-page")).toBeVisible();
  });

  test("opens MySky in Bluesky from the last menu item, in a new tab", async ({ page }) => {
    const desktop = page.locator(".left-sidebar-desktop");

    const items = desktop.locator(".menu-items > a");
    const openInBluesky = items.last();
    await expect(openInBluesky).toHaveClass(/open-bluesky-link/);
    await expect(openInBluesky).toContainText("Open MySky in Bluesky");
    await expect(openInBluesky).toHaveAttribute("href", ALGORITHMS["your-feed"].blueskyUrl);
    await expect(openInBluesky).toHaveAttribute("target", "_blank");
    await expect(openInBluesky).toHaveAttribute("rel", "noopener noreferrer");
    await expect(openInBluesky.locator('wa-icon[name="external-link"]')).toHaveCount(1);
    await expect(items.nth(1)).toContainText("Why am I seeing these posts?");

    await page.context().route("https://bsky.app/**", async (route) => {
      await route.fulfill({ status: 200, contentType: "text/html", body: "Bluesky feed" });
    });
    const popupPromise = page.waitForEvent("popup");
    await openInBluesky.click();
    const blueskyFeed = await popupPromise;
    await expect.poll(() => blueskyFeed.url()).toBe(ALGORITHMS["your-feed"].blueskyUrl);
    await blueskyFeed.close();
  });

  test("the drawer closes when a menu item is chosen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator("feed-page").getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.locator(".drawer.open");
    await expect(drawer).toBeVisible();

    await drawer.getByRole("link", { name: "Send feedback" }).click();
    await expect(page).toHaveURL(/#\/feedback\/your-feed$/);
    await expect(drawer).not.toBeVisible();
  });

  test("anchors the collapsible desktop navigation across every page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 520 });
    const desktop = page.locator(".left-sidebar-desktop");
    const initialBox = await desktop.boundingBox();
    expect(initialBox?.width).toBe(275);

    await desktop.locator('a[href="#/settings/your-feed"]').click();
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    expect((await desktop.boundingBox())?.x).toBe(initialBox?.x);

    await desktop.locator('a[href="#/feedback/your-feed"]').click();
    await expect(page).toHaveURL(/#\/feedback\/your-feed$/);
    expect((await desktop.boundingBox())?.x).toBe(initialBox?.x);

    await desktop.getByRole("button", { name: "Collapse navigation" }).click();
    await expect(desktop).toHaveCSS("width", "72px");
    await desktop.locator('a[href="#/feed/your-feed"]').click();
    await expect(page).toHaveURL(/#\/feed\/your-feed$/);
    await expect(desktop.getByRole("button", { name: "Expand navigation" })).toBeVisible();

    // Sign out stays in the collapsed rail: icon only, no pop-up, normal item colour.
    const signOut = desktop.getByRole("button", { name: "Sign out" });
    await expect(signOut.locator('wa-icon[name="sign-out"]')).toBeVisible();
    await expect(desktop.locator(".more-btn, .logout-menu")).toHaveCount(0);
    const colours = await desktop.evaluate((sidebar) => {
      const colourOf = (selector: string) => {
        const element = sidebar.querySelector(selector);
        return element ? getComputedStyle(element).color : "";
      };
      return { signOut: colourOf(".signout-btn"), item: colourOf(".menu-items > a") };
    });
    expect(colours.signOut).toBe(colours.item);
    expect(colours.signOut).not.toBe("rgb(242, 109, 109)");
    const signOutBox = await signOut.boundingBox();
    expect(signOutBox).not.toBeNull();
    expect((signOutBox?.y ?? -1) + (signOutBox?.height ?? 0)).toBeLessThanOrEqual(520);
  });

  test("opens the same drawer from a nested Settings page", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 560 });
    await page.evaluate(() => {
      window.location.hash = "/settings/your-feed";
    });
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await page.locator("settings-page").getByRole("button", { name: "Open navigation" }).click();

    await expect(page.locator(".drawer.open")).toBeVisible();
  });

  test("keeps desktop menu labels inside their items and shows Sign out", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 720 });
    const desktop = page.locator(".left-sidebar-desktop");
    const whyLabel = desktop.locator('a[href="#/feed/your-feed"] .nav-label');
    const labelGeometry = await whyLabel.evaluate((element) => {
      const link = element.closest("a");
      return {
        whiteSpace: getComputedStyle(element).whiteSpace,
        labelRight: element.getBoundingClientRect().right,
        linkRight: link?.getBoundingClientRect().right ?? 0,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      };
    });
    // Labels wrap, as in the drawer, instead of running past the item.
    expect(labelGeometry.whiteSpace).toBe("normal");
    expect(labelGeometry.labelRight).toBeLessThanOrEqual(labelGeometry.linkRight);
    expect(labelGeometry.scrollWidth).toBeLessThanOrEqual(labelGeometry.clientWidth);

    await expect(desktop.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("draws the menu as a flat list with a marked current item", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 720 });
    const desktop = page.locator(".left-sidebar-desktop");

    // Items are 44px tall at least; no box around the list.
    const heights = await desktop
      .locator(".menu-items > a")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
    expect(heights).toHaveLength(4);
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
    await expect(desktop.locator(".menu-items")).toHaveCSS("border-top-style", "none");

    // The current page is shaded; the others are not.
    const current = desktop.locator('.menu-items > a[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveClass(/active/);
    await expect(current).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(desktop.locator('.menu-items > a[aria-current="false"]')).toHaveCount(2);

    // Sign out sits below the list, under a divider.
    const lastItem = await desktop.locator(".menu-items > a").last().boundingBox();
    const signOut = await desktop.locator(".signout-section").boundingBox();
    if (!lastItem || !signOut) throw new Error("Expected the last item and the Sign out section");
    expect(signOut.y).toBeGreaterThanOrEqual(lastItem.y + lastItem.height);
    await expect(desktop.locator(".signout-section")).toHaveCSS("border-top-style", "solid");
  });

  test("shows Politics as a plain row without the combined source-rank control", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.location.hash = "/settings/your-feed";
    });
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    const settings = page.locator("settings-page");
    // One flat list: no Sources or Ranking box, no heading for them, no arrows.
    await expect(settings.locator(".section-candidate, .section-ranking")).toHaveCount(0);
    await expect(settings.locator(".arrow-connector")).toHaveCount(0);
    await expect(settings.getByRole("heading", { name: /^(Sources|Ranking)$/ })).toHaveCount(0);
    await expect(settings.getByRole("button", { name: "Learn more about Sources" })).toHaveCount(0);
    const politics = settings.locator(".diagram-wrapper > .politics-card");
    await expect(politics).toBeVisible();
    const politicsSlider = politics.getByRole("slider", { name: "Politics multiplier" });
    await expect(politicsSlider).toBeEnabled();
    await expect(politicsSlider).toHaveAttribute("min", "0");
    await expect(politicsSlider).toHaveAttribute("max", "2");
    await expect(politicsSlider).toHaveAttribute("step", "0.5");
    await expect(politicsSlider).toHaveValue("0.5");
    await expect(politicsSlider).toHaveAttribute("aria-valuetext", "Less politics");
    await expect(politics.getByText("Less politics", { exact: true })).toBeVisible();
    await expect(politics.getByText("Coming Soon")).toHaveCount(0);

    await expect(page.getByRole("slider", { name: "Source rank" })).toHaveCount(0);
    await expect(page.getByText("Friends", { exact: true })).toHaveCount(0);
    await expect(page.getByText("All", { exact: true })).toHaveCount(0);
  });

  for (const feedName of ["your-feed"] as const) {
    test(`saves ${feedName} Politics immediately, keeps it after leaving Settings, and includes it in Preview`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate((feed) => {
        window.location.hash = `/settings/${feed}`;
      }, feedName);
      const settings = page.locator("settings-page");
      await expect(settings.getByRole("heading", { name: "Tune your feed" })).toBeVisible();
      const politics = settings.getByRole("slider", { name: "Politics multiplier" });
      await expect(politics).toHaveValue("0.5");
      await page.evaluate(async () => {
        const modulePath = "/src/main.ts";
        const appModule = (await import(modulePath)) as { getRootStore(): RootStore | null };
        const service = appModule.getRootStore()?.services.feedApiService;
        if (!service) throw new Error("Mock feed service unavailable");
        const originalPatch = service.patchPreferences.bind(service);
        const originalCreate = service.createFeedPreview.bind(service);
        const originalAccept = service.acceptFeedPreview.bind(service);
        service.patchPreferences = (feedName, patch) => {
          Reflect.set(window, "__politicsSaved", { feedName, patch });
          return originalPatch(feedName, patch);
        };
        service.createFeedPreview = (feedName, patch) => {
          Reflect.set(window, "__politicsPreview", { feedName, patch });
          return originalCreate(feedName, patch);
        };
        service.acceptFeedPreview = (feedName, requestId, patch, displayedItemUris) => {
          Reflect.set(window, "__politicsAccepted", { feedName, patch });
          return originalAccept(feedName, requestId, patch, displayedItemUris);
        };
      });

      await politics.focus();
      await politics.press("ArrowRight");
      await expect(politics).toHaveValue("1");
      await expect(politics).toHaveAttribute("aria-valuetext", "No change");
      await politics.press("ArrowRight");
      await expect(politics).toHaveValue("1.5");
      await expect(politics).toHaveAttribute("aria-valuetext", "More politics");
      await expect(
        settings.locator(".politics-card").getByText("More politics", { exact: true }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => Reflect.get(window, "__politicsSaved") as unknown))
        .toEqual({ feedName, patch: { politics: 1.5 } });
      expect(
        await page.evaluate(async () => {
          const modulePath = "/src/main.ts";
          const appModule = (await import(modulePath)) as { getRootStore(): RootStore | null };
          return appModule.getRootStore()?.services.feedApiService.getPreferences();
        }),
      ).toMatchObject({
        [feedName]: { politics: 1.5 },
        "best-of-friends": { politics: 0.5 },
        random: { freshness: 5 },
      });

      // Desktop updates by itself: done once accepted and the feed is still again.
      await expect
        .poll(() => page.evaluate(() => Reflect.get(window, "__politicsAccepted") as unknown))
        .toMatchObject({ patch: { politics: 1.5 } });
      await expect(settings.locator(".preview-moves")).not.toBeEmpty({ timeout: 12_000 });
      await expect(settings.locator("settings-feed-preview .feed")).toHaveClass(/idle/, {
        timeout: 12_000,
      });
      const payloads = await page.evaluate(() => ({
        preview: Reflect.get(window, "__politicsPreview") as unknown,
        accepted: Reflect.get(window, "__politicsAccepted") as unknown,
      }));
      expect(payloads).toMatchObject({
        preview: { feedName, patch: { politics: 1.5 } },
        accepted: { feedName, patch: { politics: 1.5 } },
      });

      await page.evaluate((feed) => {
        window.location.hash = `/feed/${feed}`;
      }, feedName);
      await expect(settings).toHaveCount(0);
      await page.evaluate((feed) => {
        window.location.hash = `/settings/${feed}`;
      }, feedName);
      await expect(politics).toHaveValue("1.5");
      expect(
        await page.evaluate(async () => {
          const modulePath = "/src/main.ts";
          const appModule = (await import(modulePath)) as { getRootStore(): RootStore | null };
          return appModule.getRootStore()?.services.feedApiService.getPreferences();
        }),
      ).toMatchObject({
        [feedName]: { politics: 1.5 },
        "best-of-friends": { politics: 0.5 },
        random: { freshness: 5 },
      });
    });

    test(`supports ${feedName} keyboard Politics endpoints, Undo, Redo, and Reset`, async ({
      page,
    }) => {
      await page.evaluate((feed) => {
        window.location.hash = `/settings/${feed}`;
      }, feedName);
      const settings = page.locator("settings-page");
      await expect(settings.getByRole("heading", { name: "Tune your feed" })).toBeVisible();
      const politics = settings.getByRole("slider", { name: "Politics multiplier" });
      const undo = settings.getByRole("button", { name: "Undo last settings change" });
      const redo = settings.getByRole("button", { name: "Redo last settings change" });
      const edit = settings.getByRole("button", { name: "Edit Variety & time window" });
      const back = settings.getByRole("button", {
        name: "Back to settings from Variety & time window",
      });
      const reset = settings.getByRole("button", { name: "Reset everything to defaults" });
      const expectReset = async (state: "enabled" | "disabled") => {
        await edit.click();
        await expect(reset).toBeEnabled({ enabled: state === "enabled" });
        await back.click();
      };
      await expectReset("disabled");
      await politics.focus();
      await politics.press("Home");
      await expect(politics).toHaveValue("0");
      await expect(politics).toHaveAttribute("aria-valuetext", "Far less politics");
      await expect(
        settings.locator(".politics-card").getByText("Far less politics", { exact: true }),
      ).toBeVisible();
      await expectReset("enabled");
      await politics.focus();
      await politics.press("End");
      await expect(politics).toHaveValue("2");
      await expect(politics).toHaveAttribute("aria-valuetext", "Far more politics");
      await expect(
        settings.locator(".politics-card").getByText("Far more politics", { exact: true }),
      ).toBeVisible();
      await undo.click();
      await expect(politics).toHaveValue("0");
      await redo.click();
      await expect(politics).toHaveValue("2");

      await edit.click();
      await reset.click();
      await expect(reset).toBeDisabled();
      await back.click();
      await expect(politics).toHaveValue("0.5");
      await expect(politics).toHaveAttribute("aria-valuetext", "Less politics");
      await expect(
        settings.locator(".politics-card").getByText("Less politics", { exact: true }),
      ).toBeVisible();
      await undo.click();
      await expect(politics).toHaveValue("2");
      await expectReset("enabled");
      await redo.click();
      await expect(politics).toHaveValue("0.5");
      await expectReset("disabled");
    });
  }

  test("resets changed Settings controls to their defaults", async ({ page }) => {
    await page.evaluate(() => {
      window.location.hash = "/settings/your-feed";
    });
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    // One Source dial on the main page; the four sources live on their own screen.
    const dial = page.getByRole("slider", { name: "Source", exact: true });
    await expect(dial).toBeVisible();
    await expect(dial).toHaveAttribute("aria-valuetext", "Mostly new voices");
    await expect(page.getByRole("slider", { name: "Source rank" })).toHaveCount(0);
    await openSourcesView(page);
    for (const name of SOURCE_ROW_NAMES) {
      await expect(page.getByRole("slider", { name: `${name} amount`, exact: true })).toBeVisible();
    }
    await setSourceShare(page, "People you follow", "0.6");
    await page.getByRole("button", { name: "Back to settings from Where posts come from" }).click();
    await expect(dial).not.toHaveAttribute("aria-valuetext", "Mostly new voices");
    const tone = page.getByRole("slider", { name: "Tone", exact: true });
    await expect(tone).toHaveAttribute("min", "0");
    await expect(tone).toHaveAttribute("max", "1");
    await expect(tone).toHaveAttribute("step", "0.01");
    await tone.evaluate((input) => {
      if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
      input.value = "0.75";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.getByRole("button", { name: "Edit Variety & time window" }).click();
    const reset = page.getByRole("button", { name: "Reset everything to defaults" });
    await expect(reset).toBeEnabled();
    await reset.click();
    await expect(reset).toBeDisabled();
    await page.getByRole("button", { name: "Back to settings from Variety & time window" }).click();

    await expect(tone).toHaveValue("0.5");
    await expect(tone).toHaveAttribute("aria-valuetext", "A mix");
    await expect(dial).toHaveAttribute("aria-valuetext", "Mostly new voices");
    await openSourcesView(page);
    await expect(
      page.getByRole("slider", { name: "People you follow amount", exact: true }),
    ).toHaveValue("0.3");
    await expect(
      page.getByRole("slider", { name: "Liked by them amount", exact: true }),
    ).toHaveValue("0.2");
    await expect(page.getByRole("dialog", { name: "Review this change" })).toHaveCount(0);
  });

  for (const width of [320, 960, 1600]) {
    test(`keeps the Source dial and the Where posts come from screen usable at ${String(width)}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.evaluate(() => {
        window.location.hash = "/settings/your-feed";
      });
      await expect(page).toHaveURL(/#\/settings\/your-feed$/);

      const settings = page.locator("settings-page");
      const horizontalOverflow = (): Promise<number> =>
        settings
          .locator(".controls-column")
          .evaluate((column) =>
            Math.max(
              column.scrollWidth - column.clientWidth,
              document.documentElement.scrollWidth - document.documentElement.clientWidth,
            ),
          );

      // Main page: one dial, no lock buttons, no per-source cards.
      const dial = settings.getByRole("slider", { name: "Source", exact: true });
      await expect(dial).toBeVisible();
      await expect(dial).toHaveAttribute("aria-valuemax", "4");
      await expect(dial).toHaveAttribute("aria-valuetext", "Mostly new voices");
      await expect(settings.locator(".source-lock-btn")).toHaveCount(0);
      await expect(settings.locator(".source-slider-card:not(.prompt-card)")).toHaveCount(0);
      const link = settings.locator(".source-value-link");
      await expect(link).toHaveText(/Mostly new voices\s*›/);
      const linkBox = await link.boundingBox();
      const dialRowBox = await settings.locator(".source-dial-card").boundingBox();
      if (!linkBox || !dialRowBox) throw new Error("Expected the value link and the dial card");
      expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(dialRowBox.x + dialRowBox.width);
      expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

      // The screen: bar on top, four rows, each name and value on one line.
      await openSourcesView(page);
      await expect(settings.locator(".mix-bar")).toBeVisible();
      await expect(settings.locator(".mix-bar")).toHaveAttribute("role", "img");
      await expect(settings.locator(".mix-segment")).toHaveCount(4);
      await expect(settings.locator(".source-lock-btn")).toHaveCount(0);
      await expect(settings.getByRole("spinbutton")).toHaveCount(0);
      await expect(settings.locator(".source-row-name")).toHaveText(SOURCE_ROW_NAMES.slice());
      const expectRowsOnOneLine = async (): Promise<void> => {
        const rows = await settings.locator(".source-row").evaluateAll((elements) =>
          elements.map((row) => {
            const lines = (selector: string): number => {
              const target = row.querySelector(selector);
              if (!target) throw new Error(`Expected ${selector}`);
              const range = document.createRange();
              range.selectNodeContents(target);
              return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)))
                .size;
            };
            const name = row.querySelector(".source-row-name")?.getBoundingClientRect();
            const value = row.querySelector(".control-value")?.getBoundingClientRect();
            const slider = row.querySelector("icon-range-slider")?.getBoundingClientRect();
            if (!name || !value || !slider) throw new Error("Expected a name, value and slider");
            return {
              // Only the text span: the dot and the name's box sit at other heights.
              nameLines: lines(".source-row-name > span:not(.source-dot)"),
              valueLines: lines(".control-value"),
              centreOffset: Math.abs(name.top + name.height / 2 - (value.top + value.height / 2)),
              gap: value.left - name.right,
              rightOffset: Math.abs(slider.right - 3 - value.right),
            };
          }),
        );
        expect(rows).toHaveLength(4);
        for (const row of rows) {
          expect(row.nameLines).toBe(1);
          expect(row.valueLines).toBe(1);
          expect(row.centreOffset).toBeLessThanOrEqual(1);
          expect(row.gap).toBeGreaterThanOrEqual(0);
          expect(row.rightOffset).toBeLessThanOrEqual(1);
        }
      };
      await expectRowsOnOneLine();
      for (const name of SOURCE_ROW_NAMES) {
        const row = settings.getByRole("slider", { name: `${name} amount`, exact: true });
        await expect(row).toHaveAttribute("min", "0");
        await expect(row).toHaveAttribute("max", "1");
        await expect(row).toHaveAttribute("step", "0.01");
      }
      const geometry = await settings
        .locator(".source-row icon-range-slider")
        .first()
        .evaluate((slider) => {
          const root = slider.shadowRoot;
          return {
            shellHeight: root?.querySelector(".range-shell")?.getBoundingClientRect().height ?? 0,
            thumbWidth: root?.querySelector(".icon-thumb")?.getBoundingClientRect().width ?? 0,
            inputHeight:
              root?.querySelector('input[type="range"]')?.getBoundingClientRect().height ?? 0,
          };
        });
      expect(geometry).toEqual({
        shellHeight: width <= 375 ? 32 : 34,
        thumbWidth: 24,
        inputHeight: 44,
      });
      expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

      // Moving one source makes the others give room, in words and in the bar.
      await setSourceShare(page, "People you follow", "0.6");
      await expectSourceWords(page, ["Most", "A few", "A few", "A few"]);
      await expect(settings.locator(".mix-bar")).toHaveAttribute(
        "aria-label",
        /^In your feed now: People you follow 60%, Liked by them \d+%, Your interests \d+%, Popular \d+%$/,
      );
      await setSourceShare(page, "Popular", "1");
      await expectSourceWords(page, ["None", "None", "None", "All"]);
      await expect(settings.locator(".mix-bar")).toHaveAttribute(
        "aria-label",
        "In your feed now: People you follow 0%, Liked by them 0%, Your interests 0%, Popular 100%",
      );
      await expectRowsOnOneLine();
      expect(await horizontalOverflow()).toBeLessThanOrEqual(0);
      if (width >= 1024) await expect(settings.locator(".feed-column")).toBeVisible();

      // Back: focus returns to the link, and the dial reads the new mix.
      await settings
        .getByRole("button", { name: "Back to settings from Where posts come from" })
        .click();
      await expect(link).toBeFocused();
      await expect(link).toHaveText(/New voices\s*›/);
      await expect(dial).toHaveAttribute("aria-valuetext", "New voices");
      await expect(settings.getByRole("slider", { name: "Tone", exact: true })).toBeVisible();
      expect(await horizontalOverflow()).toBeLessThanOrEqual(0);
    });
  }

  test("uses the mobile drawer as the feed switcher and gives snapshots the full strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    const tabs = page.locator("feed-page feed-tabs");
    await expect(tabs.locator(".algo-indicator, .algo-trigger, .algo-dropdown")).toHaveCount(0);
    await expect(tabs.locator(".tabs-scroll-area")).toBeVisible();
    await expect(tabs.locator(".tab").first()).toContainText("Latest");

    const geometry = await tabs.locator(".tabs-container").evaluate((container) => {
      const strip = container.querySelector(".tabs-scroll-area")?.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      return {
        stripLeft: strip?.left ?? -1,
        stripRight: strip?.right ?? -1,
        containerLeft: box.left,
        containerRight: box.right,
      };
    });
    expect(Math.abs(geometry.stripLeft - geometry.containerLeft)).toBeLessThan(1);
    expect(Math.abs(geometry.stripRight - geometry.containerRight)).toBeLessThan(1);
  });

  test("keeps the source breakdown readable and horizontally scrollable on mobile", async ({
    page,
  }) => {
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 640 });
      const feedPage = page.locator("feed-page");
      await feedPage.locator("feed-tabs").evaluate(async (element) => {
        const tabs = element as HTMLElement & {
          feeds: Array<Record<string, unknown>>;
          updateComplete: Promise<boolean>;
        };
        const activeFeed = tabs.feeds[0];
        if (!activeFeed) throw new Error("Expected an active feed fixture");
        const diagnostic = {
          weight: 0.25,
          requestedCount: 50,
          returnedCount: 24,
          contributedCount: 10,
          status: "success",
          reason: null,
          mode: "primary",
        };
        tabs.feeds = [
          {
            ...activeFeed,
            generatorDiagnostics: [
              { ...diagnostic, name: "followed_users" },
              { ...diagnostic, name: "network_likes" },
              { ...diagnostic, name: "two_tower" },
              { ...diagnostic, name: "popularity" },
            ],
          },
        ];
        await tabs.updateComplete;
      });
      const openBreakdown = feedPage.getByRole("button", { name: "View source breakdown" });
      await expect(openBreakdown).toBeEnabled();
      await openBreakdown.click();

      const dialog = feedPage.getByRole("dialog", { name: "Source breakdown" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText("Swipe horizontally to see all columns")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Close source breakdown" })).toBeVisible();

      const geometry = await dialog.evaluate((element) => {
        const dialogBox = element.getBoundingClientRect();
        const scrollElement = element.querySelector<HTMLElement>(".breakdown-table-scroll");
        const sourceCell = scrollElement?.querySelector<HTMLElement>("tbody td:first-child");
        if (scrollElement) scrollElement.scrollLeft = scrollElement.scrollWidth;
        const scrollBox = scrollElement?.getBoundingClientRect();
        const sourceBox = sourceCell?.getBoundingClientRect();
        return {
          dialogLeft: dialogBox.left,
          dialogRight: dialogBox.right,
          dialogClientWidth: element.clientWidth,
          dialogScrollWidth: element.scrollWidth,
          scrollerClientWidth: scrollElement?.clientWidth ?? 0,
          scrollerScrollWidth: scrollElement?.scrollWidth ?? 0,
          scrollerScrollLeft: scrollElement?.scrollLeft ?? 0,
          scrollerLeft: scrollBox?.left ?? 0,
          sourceLeft: sourceBox?.left ?? 0,
          closeSize: (() => {
            const box = element.querySelector(".popover-close")?.getBoundingClientRect();
            return { width: box?.width ?? 0, height: box?.height ?? 0 };
          })(),
        };
      });

      expect(geometry.dialogLeft).toBeGreaterThanOrEqual(0);
      expect(geometry.dialogRight).toBeLessThanOrEqual(width);
      expect(geometry.dialogScrollWidth).toBeLessThanOrEqual(geometry.dialogClientWidth);
      expect(geometry.scrollerScrollWidth).toBeGreaterThan(geometry.scrollerClientWidth);
      expect(geometry.scrollerScrollLeft).toBeGreaterThan(0);
      expect(Math.abs(geometry.sourceLeft - geometry.scrollerLeft)).toBeLessThan(2);
      expect(geometry.closeSize.width).toBeGreaterThanOrEqual(44);
      expect(geometry.closeSize.height).toBeGreaterThanOrEqual(44);

      await dialog.getByRole("button", { name: "Close source breakdown" }).click();
      await expect(dialog).toHaveCount(0);
    }
  });
});

for (const width of [240, 320, 375]) {
  test(`mobile drawer fits without horizontal overflow at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 560 });
    await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/#\/feed\/your-feed$/);
    await page.locator("feed-page").getByRole("button", { name: "Open navigation" }).click();

    const drawer = page.locator(".drawer.open");
    await expect(drawer).toBeVisible();
    const box = await drawer.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? width).toBeLessThanOrEqual(width - 31.9);

    const close = drawer.getByRole("button", { name: "Close navigation" });
    const closeBox = await close.boundingBox();
    expect(closeBox).not.toBeNull();
    expect((closeBox?.x ?? 0) - (box?.x ?? 0)).toBeGreaterThan((box?.width ?? 0) / 2);
    await expect(close).toHaveCSS("border-top-style", "solid");

    const overflow = await drawer.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    const vertical = await drawer.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      overflowY: getComputedStyle(element).overflowY,
    }));
    expect(vertical.overflowY).toBe("auto");
    expect(vertical.scrollHeight).toBeGreaterThanOrEqual(vertical.clientHeight);

    const name = drawer.locator(".user-details-name, .user-details-handle--primary").first();
    await name.evaluate((element) => {
      element.textContent = "A very long display name that must not leave the drawer";
    });
    const truncation = await name.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      textOverflow: getComputedStyle(element).textOverflow,
      whiteSpace: getComputedStyle(element).whiteSpace,
    }));
    expect(truncation.textOverflow).toBe("ellipsis");
    expect(truncation.whiteSpace).toBe("nowrap");
    expect(truncation.scrollWidth).toBeGreaterThan(truncation.clientWidth);

    await drawer.getByRole("link", { name: "Tune your feed" }).first().click();
    await expect(page).toHaveURL(/#\/settings\/your-feed$/);
    await expect(drawer).not.toBeVisible();
  });
}

test("opens your feed when the remembered feed is Best of Friends", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "greenearth:last-selected-feed:v1",
      JSON.stringify({ "mock-user-1": "best-of-friends" }),
    );
  });
  await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });
  await page.waitForURL(/#\/feed\/your-feed$/);

  await expect(
    page.locator('.left-sidebar-desktop .nav-link[aria-current="page"]'),
  ).toHaveAttribute("href", "#/feed/your-feed");
  await expect
    .poll(() =>
      page.evaluate(() => window.localStorage.getItem("greenearth:last-selected-feed:v1")),
    )
    .toBe(JSON.stringify({ "mock-user-1": "your-feed" }));
});
