import { expect, test, type Locator, type Page } from "@playwright/test";

// The mock feed (src/services/mock/mock-feed-api-service.ts) is built so each
// post shows a different mix of effects on the "Why am I seeing this post?" screen.
const POST_ONE = "Post one from two_tower";
const POST_TWO = "Post two from two_tower";
const POST_THREE = "Post three from two_tower";
const POST_FOUR = "Post four from two_tower";
const POST_SIX = "Post six from followed user";

type Effects = { source: string; tone: string; politics: string; variety: string };

const EXPECTED_EFFECTS: Array<{ name: string; text: string; effects: Effects }> = [
  {
    name: "Raised Source, Politics none",
    text: POST_ONE,
    effects: { source: "Raised", tone: "No effect", politics: "No effect", variety: "No effect" },
  },
  {
    name: "Lowered Source, Raised Politics, Lowered Variety (same topic)",
    text: POST_THREE,
    effects: { source: "Lowered", tone: "No effect", politics: "Raised", variety: "Lowered" },
  },
  {
    name: "Raised Source, Lowered Politics, Lowered Variety (person and topic)",
    text: POST_SIX,
    effects: { source: "Raised", tone: "No effect", politics: "Lowered", variety: "Lowered" },
  },
  {
    name: "No-effect Source, Lowered Tone",
    text: POST_TWO,
    effects: { source: "No effect", tone: "Lowered", politics: "No effect", variety: "No effect" },
  },
  {
    name: "Raised Source (prompt, off by default), Raised Tone",
    text: POST_FOUR,
    effects: { source: "Raised", tone: "Raised", politics: "No effect", variety: "No effect" },
  },
];

const SLIDERS = {
  source: "Source",
  tone: "Tone",
  politics: "Politics multiplier",
  author: "Same person again",
  topic: "Same topic again",
} as const;
type Control = keyof typeof SLIDERS;
const CONTROLS = Object.keys(SLIDERS) as Control[];

const LIST_URL = /#\/feed\/your-feed$/;
const MISSING_URI = "at://did:plc:gone/app.bsky.feed.post/nope";
const TUNE_URL = /#\/settings\/your-feed$/;

async function signIn(page: Page): Promise<void> {
  await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });
  await page.waitForURL(LIST_URL);
  await expect(page.locator("feed-item-card")).toHaveCount(6);
}

/** Changes the route inside the app, adding a history entry like a link would. */
async function goTo(page: Page, route: string): Promise<void> {
  await page.evaluate((next) => {
    window.location.hash = next;
  }, route);
}

function card(page: Page, text: string): Locator {
  return page.locator("feed-item-card").filter({ hasText: text });
}

async function openWhy(page: Page, text: string): Promise<void> {
  await card(page, text).locator(".why-btn").click();
  await expect(page).toHaveURL(/#\/feed\/your-feed\?why=/);
  await expect(page.locator("why-this-post")).toBeVisible();
}

function backButton(page: Page): Locator {
  return page.getByRole("button", { name: "Back from Why am I seeing this post?" });
}

function step(page: Page, title: string): Locator {
  return page
    .locator("why-this-post .step")
    .filter({ has: page.locator("h2.step-title", { hasText: title }) });
}

function settingLink(page: Page, control: Control): Locator {
  return page.locator(`why-this-post .setting-link[data-control="${control}"]`);
}

/** A slider's value and its words, as a user could see them. */
async function sliderReading(page: Page, control: Control): Promise<string> {
  const slider = page.getByRole("slider", { name: SLIDERS[control], exact: true });
  await expect(slider).toBeVisible();
  return slider.evaluate((input) => {
    if (!(input instanceof HTMLInputElement)) throw new Error("Expected a range input");
    return `${input.value} | ${input.getAttribute("aria-valuetext") ?? ""}`;
  });
}

/** Opens Tune on its own and reads all five sliders, then returns to the list. */
async function readTuneBaseline(page: Page): Promise<Record<Control, string>> {
  await goTo(page, "/settings/your-feed");
  await expect(page).toHaveURL(TUNE_URL);
  const values: Partial<Record<Control, string>> = {};
  for (const control of ["source", "tone", "politics"] as const) {
    values[control] = await sliderReading(page, control);
  }
  await page.getByRole("button", { name: "Edit Variety & time window" }).click();
  for (const control of ["author", "topic"] as const) {
    values[control] = await sliderReading(page, control);
  }
  await goTo(page, "/feed/your-feed");
  await expect(page).toHaveURL(LIST_URL);
  await expect(page.locator("feed-item-card")).toHaveCount(6);
  const { source, tone, politics, author, topic } = values;
  if (!source || !tone || !politics || !author || !topic) throw new Error("Missing a slider");
  return { source, tone, politics, author, topic };
}

test.describe("Why am I seeing this post?", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("opens from Full explanation with one h1 and focus on Back", async ({ page }) => {
    await openWhy(page, POST_THREE);

    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText("Why am I seeing this post?");
    await expect(page.locator("h1").getByRole("button")).toHaveCount(1);
    await expect(backButton(page)).toBeFocused();
    await expect(page.locator("feed-item-card")).toHaveCount(0);
    await expect(page.locator("why-this-post h2.step-title")).toHaveText([
      "Source",
      "Tone",
      "Politics",
      "Variety",
    ]);
  });

  for (const { name, text, effects } of EXPECTED_EFFECTS) {
    test(`shows each step's effect: ${name}`, async ({ page }) => {
      await openWhy(page, text);

      await expect(step(page, "Source").locator(".effect")).toContainText(effects.source);
      await expect(step(page, "Tone").locator(".effect")).toContainText(effects.tone);
      await expect(step(page, "Politics").locator(".effect")).toContainText(effects.politics);
      await expect(step(page, "Variety").locator(".effect")).toContainText(effects.variety);
    });
  }

  test("says a prompt source is off by default", async ({ page }) => {
    await openWhy(page, POST_FOUR);
    await expect(step(page, "Source")).toContainText("This source is off by default");
  });

  for (const control of CONTROLS) {
    test(`"Your setting ›" for ${control} opens Tune with that slider focused and unchanged`, async ({
      page,
    }) => {
      const baseline = await readTuneBaseline(page);
      await openWhy(page, POST_THREE);

      await settingLink(page, control).click();

      await expect(page).toHaveURL(TUNE_URL); // ?tune= is gone
      const slider = page.getByRole("slider", { name: SLIDERS[control], exact: true });
      await expect(slider).toBeFocused();
      expect(await sliderReading(page, control)).toBe(baseline[control]);

      await page.goBack();
      await expect(page).toHaveURL(/#\/feed\/your-feed\?why=/);
      await expect(page.locator("why-this-post")).toBeVisible();
      await expect(page.locator("h1")).toContainText("Why am I seeing this post?");
      await expect(backButton(page)).toBeFocused();
    });
  }

  test("Back returns to the list with focus on that post's button; browser Back skips the screen", async ({
    page,
  }) => {
    // Something before the list, so browser Back has somewhere to go.
    await goTo(page, "/settings/your-feed");
    await expect(page).toHaveURL(TUNE_URL);
    await goTo(page, "/feed/your-feed");
    await expect(page.locator("feed-item-card")).toHaveCount(6);

    await openWhy(page, POST_SIX);
    await backButton(page).click();

    await expect(page).toHaveURL(LIST_URL);
    await expect(page.locator("why-this-post")).toHaveCount(0);
    await expect(card(page, POST_SIX).locator(".why-btn")).toBeFocused();

    await page.goBack();
    await expect(page).toHaveURL(TUNE_URL);
    await expect(page.locator("why-this-post")).toHaveCount(0);
  });

  test("list, Why, Your setting, browser Back, Why, Back lands on the list", async ({ page }) => {
    await goTo(page, "/settings/your-feed");
    await expect(page).toHaveURL(TUNE_URL);
    await goTo(page, "/feed/your-feed");
    await expect(page.locator("feed-item-card")).toHaveCount(6);

    await openWhy(page, POST_THREE);
    await settingLink(page, "tone").click();
    await expect(page).toHaveURL(TUNE_URL);
    await page.goBack();
    await expect(page.locator("why-this-post")).toBeVisible();

    await backButton(page).click();

    await expect(page).toHaveURL(LIST_URL);
    await expect(page.locator("feed-item-card")).toHaveCount(6);
    await expect(card(page, POST_THREE).locator(".why-btn")).toBeFocused();
    // One more browser Back goes to the page before the list, not to the screen.
    await page.goBack();
    await expect(page).toHaveURL(TUNE_URL);
    await expect(page.locator("why-this-post")).toHaveCount(0);
  });

  test("a link to a post that isn't in the load shows the not-found note, and Back works", async ({
    page,
  }) => {
    const missing = encodeURIComponent("at://did:plc:gone/app.bsky.feed.post/nope");
    await goTo(page, `/feed/your-feed?why=${missing}`);

    await expect(page.locator("why-this-post")).toHaveCount(0);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText("Why am I seeing this post?");
    await expect(page.locator(".why-missing-text")).toHaveText(
      "This post isn’t in your latest feed any more.",
    );
    await expect(backButton(page)).toBeFocused();

    await backButton(page).click();

    await expect(page).toHaveURL(LIST_URL);
    await expect(page.locator("feed-item-card")).toHaveCount(6);
    await expect(page.locator("h1.header-title")).toHaveText("Why am I seeing these posts?");
    await expect(page.locator("h1.header-title")).toBeFocused();
  });

  for (const width of [320, 1600]) {
    test(`title "Why am I seeing this post?" is on one line at ${String(width)}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openWhy(page, POST_THREE);

      const report = await page.locator("why-this-post").evaluate((host) => {
        const root = host.shadowRoot;
        const title = root?.querySelector("h1.screen-title");
        const screen = root?.querySelector(".screen");
        const label = title?.querySelector("button span");
        if (!title || !screen || !label) throw new Error("Expected the title");
        const fontSize = parseFloat(getComputedStyle(label).fontSize);
        const range = document.createRange();
        range.selectNodeContents(label);
        return {
          lines: range.getClientRects().length,
          labelHeight: label.getBoundingClientRect().height,
          fontSize,
          titleWidth: title.getBoundingClientRect().width,
          screenContentWidth: screen.clientWidth,
        };
      });

      expect(report.lines).toBe(1);
      expect(report.labelHeight).toBeLessThanOrEqual(report.fontSize * 1.7);
      // The h1 spans the screen (less its padding), not just its content.
      expect(report.titleWidth).toBeGreaterThan(report.screenContentWidth * 0.9 - 24);
    });

    test(`the not-found title is on one line at ${String(width)}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await goTo(page, `/feed/your-feed?why=${encodeURIComponent(MISSING_URI)}`);
      const title = page.locator("feed-page h1.why-title");
      await expect(title).toBeVisible();

      const lines = await title.locator("button span").evaluate((label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    });

    test(`fits at ${String(width)}px: no sideways scroll, effects and setting links on one line`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });

      for (const text of [POST_THREE, POST_SIX, POST_FOUR]) {
        await openWhy(page, text);
        await expect(step(page, "Variety")).toBeVisible();

        const report = await page.locator("why-this-post").evaluate((host) => {
          const root = host.shadowRoot;
          if (!root) throw new Error("Expected a shadow root");
          const oneLine = (element: Element): boolean => {
            const fontSize = parseFloat(getComputedStyle(element).fontSize);
            return element.getBoundingClientRect().height <= fontSize * 1.7;
          };
          const tooTall: string[] = [];
          for (const effect of root.querySelectorAll(".effect")) {
            if (!oneLine(effect)) tooTall.push(`effect: ${effect.textContent.trim()}`);
          }
          const apart: string[] = [];
          for (const link of root.querySelectorAll(".setting-link")) {
            const label = link.querySelector("span");
            const value = link.querySelector("b");
            if (!label || !value) throw new Error("Expected a label and a value");
            const name = `${label.textContent.trim()} ${value.textContent.trim()}`;
            if (!oneLine(label) || !oneLine(value)) tooTall.push(`link: ${name}`);
            if (Math.abs(label.getBoundingClientRect().top - value.getBoundingClientRect().top) > 6) {
              apart.push(name);
            }
          }
          const screen = root.querySelector(".screen");
          return {
            documentOverflow:
              document.documentElement.scrollWidth - document.documentElement.clientWidth,
            screenOverflow: screen ? screen.scrollWidth - screen.clientWidth : 0,
            hostOverflow: host.scrollWidth - host.clientWidth,
            effects: root.querySelectorAll(".effect").length,
            links: root.querySelectorAll(".setting-link").length,
            tooTall,
            apart,
          };
        });

        expect(report.effects).toBe(4);
        expect(report.links).toBeGreaterThanOrEqual(5);
        expect(report.documentOverflow).toBeLessThanOrEqual(0);
        expect(report.screenOverflow).toBeLessThanOrEqual(0);
        expect(report.hostOverflow).toBeLessThanOrEqual(0);
        expect(report.tooTall).toEqual([]);
        expect(report.apart).toEqual([]);

        await backButton(page).click();
        await expect(page).toHaveURL(LIST_URL);
        await expect(page.locator("feed-item-card")).toHaveCount(6);
      }
    });
  }
});
