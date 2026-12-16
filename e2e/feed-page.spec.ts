import { test, expect } from "@playwright/test";

test.describe("Feed Page", () => {
  test.beforeEach(async ({ page }) => {
    let pageError: string | null = null;
    page.on("pageerror", (err) => {
      pageError = err.message;
    });

    await page.goto("/#/auth/finish?token=test-token", { waitUntil: "domcontentloaded" });

    await Promise.race([
      page.waitForSelector("feed-item-card", { timeout: 10000 }),
      new Promise<void>((_, reject) => {
        const check = () => {
          if (pageError) reject(new Error(`Page error: ${pageError}`));
          else setTimeout(check, 100);
        };
        check();
      }),
    ]);
  });

  test("shows feed title", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("Why am I seeing these posts?");
  });

  test("shows all feed cards (default per page is 20)", async ({ page }) => {
    await expect(page.locator("feed-item-card")).toHaveCount(6);
  });

  test("shows Open in Bluesky link on first card", async ({ page }) => {
    const firstCard = page.locator("feed-item-card").first();
    await expect(firstCard.locator(".bluesky-btn")).toBeVisible();
  });

  test("shows Source, Tone and Politics boxes instead of the score chart", async ({ page }) => {
    const firstCard = page.locator("feed-item-card").first();
    await expect(firstCard.locator("rank-scores-chart")).toHaveCount(0);
    await expect(firstCard.locator(".box-title")).toHaveText(["Source", "Tone", "Politics"]);
    await expect(firstCard.getByRole("button", { name: "Full explanation" })).toBeVisible();
  });

  // The mock feed (mock-feed-api-service.ts) gives each post a different source.
  for (const [text, source] of [
    ["Post one from two_tower", "Following"],
    ["Post two from two_tower", "Popular"],
    ["Post three from two_tower", "Author/Topic"],
    ["Post four from two_tower", "Prompt"],
    ["Post five (same author as post1)", "Similar"],
    ["Post six from followed user", "Following"],
  ] as const) {
    test(`names ${source} as the source of "${text}"`, async ({ page }) => {
      const card = page.locator("feed-item-card").filter({ hasText: text });
      await expect(card.locator(".box-source .source-chip")).toHaveText(source);
    });
  }

  test("shows each post's Tone and Politics words from the mock data", async ({ page }) => {
    const second = page.locator("feed-item-card").filter({ hasText: "Post two from two_tower" });
    await expect(second.locator(".box-tone .meter-row")).toHaveText([
      /Engaging\s+Low/,
      /Constructive\s+High/,
    ]);
    const first = page.locator("feed-item-card").filter({ hasText: "Post one from two_tower" });
    await expect(first.locator(".box-politics .box-note")).toHaveText("Not rated");
  });

  for (const width of [320, 960]) {
    test(`cards fit the page at ${String(width)}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator("feed-item-card")).toHaveCount(6);
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement;
        const cards = Array.from(document.querySelectorAll("feed-item-card"));
        return {
          document: doc.scrollWidth - doc.clientWidth,
          cards: cards.map((card) => {
            const inner = card.shadowRoot?.querySelector<HTMLElement>(".card");
            const host = card as HTMLElement;
            return {
              host: host.scrollWidth - host.clientWidth,
              card: inner ? inner.scrollWidth - inner.clientWidth : 0,
              boxes: Array.from(card.shadowRoot?.querySelectorAll<HTMLElement>(".box") ?? []).map(
                (box) => box.scrollWidth - box.clientWidth,
              ),
            };
          }),
        };
      });
      expect(overflow.document).toBeLessThanOrEqual(0);
      for (const card of overflow.cards) {
        expect(card.host).toBeLessThanOrEqual(0);
        expect(card.card).toBeLessThanOrEqual(0);
        for (const box of card.boxes) expect(box).toBeLessThanOrEqual(0);
      }
    });
  }

  test("keeps Tone beside Source and Politics at 320px and widens it at 960px", async ({
    page,
  }) => {
    const columns = async () =>
      page.locator("feed-item-card").first().evaluate((card) => {
        const rect = (selector: string) =>
          card.shadowRoot?.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
        const source = rect(".box-source");
        const tone = rect(".box-tone");
        const politics = rect(".box-politics");
        if (!source || !tone || !politics) throw new Error("Expected three boxes");
        return { source, tone, politics };
      });
    for (const width of [320, 960]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator("feed-item-card")).toHaveCount(6);
      const { source, tone, politics } = await columns();
      expect(tone.left).toBeGreaterThanOrEqual(source.right);
      expect(politics.left).toBe(source.left);
      expect(politics.top).toBeGreaterThanOrEqual(source.bottom);
      expect(tone.height).toBeGreaterThanOrEqual(source.height + politics.height);
      expect(tone.width).toBeGreaterThan(source.width);
    }
  });

  test("shows the subtitle between the title and the tabs", async ({ page }) => {
    await expect(page.locator("feed-page .header-subtitle")).toHaveText(
      "Your recent MySky feed loads. Pick one to see where its posts came from.",
    );
    const [title, subtitle, tabs] = await Promise.all(
      ["h1.header-title", ".header-subtitle", "feed-tabs"].map((selector) =>
        page.locator(selector).first().boundingBox(),
      ),
    );
    if (!title || !subtitle || !tabs) throw new Error("Expected title, subtitle and tabs");
    expect(subtitle.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
    expect(tabs.y).toBeGreaterThanOrEqual(subtitle.y + subtitle.height - 1);
  });

  test("tabs are buttons with a 44px tap area; the latest load is current", async ({ page }) => {
    const tab = page.locator("feed-tabs .tab").first();
    await expect(tab).toHaveText("Latest");
    await expect(tab).toHaveAttribute("aria-current", "true");
    const box = await tab.boundingBox();
    if (!box) throw new Error("Expected a tab");
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await tab.focus();
    await expect(tab).toBeFocused();
  });

  for (const width of [320, 960]) {
    test(`one column holds title, tabs, mix card and list at ${String(width)}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator("source-mix-card")).toBeVisible();
      const layout = await page.locator("feed-page").evaluate((host) => {
        const columns = Array.from(host.shadowRoot?.querySelectorAll<HTMLElement>(".column") ?? []);
        const doc = document.documentElement;
        return {
          document: doc.scrollWidth - doc.clientWidth,
          viewport: doc.clientWidth,
          columns: columns.map((column) => {
            const rect = column.getBoundingClientRect();
            return {
              left: rect.left,
              right: rect.right,
              width: rect.width,
              overflow: column.scrollWidth - column.clientWidth,
            };
          }),
          tabs: (() => {
            const tabs = host.shadowRoot?.querySelector("feed-tabs");
            const strip = tabs?.shadowRoot?.querySelector<HTMLElement>(".tabs-wrapper");
            return strip ? strip.scrollWidth - strip.clientWidth : null;
          })(),
        };
      });
      expect(layout.document).toBeLessThanOrEqual(0);
      expect(layout.columns).toHaveLength(2);
      for (const column of layout.columns) {
        expect(column.overflow).toBeLessThanOrEqual(0);
        expect(column.width).toBeLessThanOrEqual(720);
        expect(column.right).toBeLessThanOrEqual(layout.viewport + 0.5);
      }
      // The two columns line up with each other.
      expect(Math.abs((layout.columns[0]?.left ?? 0) - (layout.columns[1]?.left ?? 1))).toBeLessThan(1);
      expect(Math.abs((layout.columns[0]?.width ?? 0) - (layout.columns[1]?.width ?? 1))).toBeLessThan(1);
      if (width === 960) {
        const column = layout.columns[0];
        if (!column) throw new Error("Expected a column");
        expect(column.width).toBeCloseTo(720, 0);
        // Centred in the content area: equal space either side.
        const content = await page.locator("feed-page").evaluate((host) => {
          const rect = host.getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        });
        expect(Math.abs(column.left - content.left - (content.right - column.right))).toBeLessThan(1);
      } else {
        expect(layout.columns[0]?.width).toBeLessThanOrEqual(width);
      }
    });
  }

  test("shows where the posts came from, above the list", async ({ page }) => {
    const mix = page.locator("source-mix-card");
    await expect(mix.getByRole("heading", { name: "Where these posts came from" })).toBeVisible();
    // Six mock sources return 24 posts each; the load has six posts.
    await expect(mix.locator(".sentence")).toHaveText(
      "MySky found about 144 posts and showed you the best 6. Share of those 6 by source:",
    );
    await expect(mix.locator(".legend-row")).toHaveText([
      /Author\/Topic\s*17%/,
      /Following\s*33%/,
      /Prompt\s*17%/,
      /Popular\s*17%/,
      /Similar\s*16%/,
    ]);
    const mixBox = await mix.boundingBox();
    const listBox = await page.locator("feed-view").boundingBox();
    if (!mixBox || !listBox) throw new Error("Expected the card and the list");
    expect(mixBox.y + mixBox.height).toBeLessThanOrEqual(listBox.y);
  });

  for (const width of [320, 960]) {
    test(`the mix card fits at ${String(width)}px, one line per legend row, % at the right`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator("source-mix-card")).toBeVisible();
      const result = await page.locator("source-mix-card").evaluate((host) => {
        const card = host.shadowRoot?.querySelector<HTMLElement>(".card");
        if (!card) throw new Error("Expected the card");
        const cardRect = card.getBoundingClientRect();
        return {
          document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          host: host.scrollWidth - host.clientWidth,
          card: card.scrollWidth - card.clientWidth,
          rows: Array.from(host.shadowRoot?.querySelectorAll<HTMLElement>(".legend-row") ?? []).map(
            (row) => {
              const label = row.querySelector<HTMLElement>(".legend-label");
              const percent = row.querySelector<HTMLElement>(".legend-percent");
              if (!label || !percent) throw new Error("Expected label and percent");
              const labelRect = label.getBoundingClientRect();
              const percentRect = percent.getBoundingClientRect();
              return {
                oneLine: row.getBoundingClientRect().height < 24,
                sameRow: Math.abs(labelRect.top - percentRect.top) < 6,
                rightGap: cardRect.right - percentRect.right,
              };
            },
          ),
        };
      });
      expect(result.document).toBeLessThanOrEqual(0);
      expect(result.host).toBeLessThanOrEqual(0);
      expect(result.card).toBeLessThanOrEqual(0);
      expect(result.rows).toHaveLength(5);
      for (const row of result.rows) {
        expect(row.oneLine).toBe(true);
        expect(row.sameRow).toBe(true);
        // Inside the card's padding and border, on the right edge.
        expect(row.rightGap).toBeGreaterThan(0);
        expect(row.rightGap).toBeLessThan(20);
      }
    });
  }

  test("shows signed-in user in sidebar", async ({ page }) => {
    const sidebar = page.locator("aside").first();
    await expect(sidebar).toContainText("@Mock User");
  });

  test("shows the Why am I seeing these posts? header", async ({ page }) => {
    await expect(page.locator("h1")).toHaveText("Why am I seeing these posts?");
  });

  test("does not show a manual feed refresh control", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Refresh feed history" })).toHaveCount(0);
  });

  test("does not duplicate the feed selector in a right sidebar", async ({ page }) => {
    await expect(page.locator("right-sidebar")).toHaveCount(0);
  });
});

test.describe("OAuth failure recovery", () => {
  test("returns cancellation to the login form", async ({ page }) => {
    await page.goto(
      "/#/auth/finish?error=access_denied&error_description=raw-provider-description",
      { waitUntil: "domcontentloaded" },
    );

    await expect(page).toHaveURL(/#\/feed$/);
    await expect(page.getByRole("alert")).toContainText("Sign in was canceled");
    await expect(page.getByLabel("Your Bluesky handle")).toBeVisible();
    expect(page.url()).not.toContain("raw-provider-description");
  });
});

test.describe("Sign-in page", () => {
  for (const width of [320, 960]) {
    test(`shows the sign-in form without sideways scroll at ${String(width)}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto("/#/feed", { waitUntil: "domcontentloaded" });

      await expect(page.getByRole("heading", { name: "Sign in to tune your feed" })).toBeVisible();
      await expect(
        page.getByText(
          "Use your Bluesky account. You'll confirm on Bluesky, and MySky never sees your password.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("img", { name: "MySky" })).toBeVisible();
      await expect(page.getByLabel("Your Bluesky handle")).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue with Bluesky" })).toBeVisible();

      const overflow = await page.evaluate(() => {
        const root = document.documentElement;
        const column = document.querySelector("app-shell")?.shadowRoot?.querySelector(".center-column");
        return {
          page: root.scrollWidth - root.clientWidth,
          column: column ? column.scrollWidth - column.clientWidth : 0,
        };
      });
      expect(overflow).toEqual({ page: 0, column: 0 });
    });
  }
});
