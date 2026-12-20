import { describe, expect, it, vi } from "vitest";
import { FeedTabs } from "../components/feed-tabs";

function makeTabs() {
  const element = document.createElement("feed-tabs");
  element.activeRequestId = "req-1";
  element.feeds = [
    {
      requestId: "req-1",
      generatedAt: "2026-07-16T12:00:00Z",
      feedName: "your-feed",
      apiReleaseSha: "api-sha-1",
      generatorDiagnostics: [
        {
          name: "followed_users",
          weight: 0.7,
          requestedCount: 70,
          returnedCount: 12,
          contributedCount: 10,
          status: "success",
          reason: null,
          mode: "primary",
        },
      ],
    },
    {
      requestId: "req-2",
      generatedAt: "2026-07-16T11:00:00Z",
      feedName: "your-feed",
      apiReleaseSha: "api-sha-2",
      generatorDiagnostics: [],
    },
  ];
  document.body.appendChild(element);
  return element;
}

describe("FeedTabs load tabs", () => {
  const tabs = (element: FeedTabs) =>
    Array.from(element.shadowRoot?.querySelectorAll<HTMLButtonElement>(".tab") ?? []);

  it("renders each load as a real button, so it is focusable and works from the keyboard", async () => {
    const element = makeTabs();
    await element.updateComplete;
    const buttons = tabs(element);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.tagName).toBe("BUTTON");
      expect(button.type).toBe("button");
      expect(button.tabIndex).toBe(0);
    }
    element.remove();
  });

  it("marks only the active load as current", async () => {
    const element = makeTabs();
    await element.updateComplete;
    expect(tabs(element).map((b) => [b.classList.contains("active"), b.getAttribute("aria-current")])).toEqual([
      [true, "true"],
      [false, null],
    ]);

    element.activeRequestId = "req-2";
    await element.updateComplete;
    expect(tabs(element).map((b) => [b.classList.contains("active"), b.getAttribute("aria-current")])).toEqual([
      [false, null],
      [true, "true"],
    ]);
    element.remove();
  });

  it("labels the first load Latest and the others by age", async () => {
    const element = makeTabs();
    await element.updateComplete;
    const labels = tabs(element).map((b) => b.textContent.trim());
    expect(labels[0]).toBe("Latest");
    expect(labels[1]).not.toBe("");
    expect(labels[1]).not.toBe("Latest");
    element.remove();
  });

  it("announces the chosen load on click or on Enter / Space (a button's click)", async () => {
    const element = makeTabs();
    await element.updateComplete;
    const received: string[] = [];
    element.addEventListener("tab-change", (event) => {
      received.push((event as CustomEvent<{ requestId: string }>).detail.requestId);
    });
    const second = tabs(element)[1];
    second?.click();
    // A focused button turns Enter and Space into a click; nothing else is needed.
    second?.focus();
    expect(element.shadowRoot?.activeElement).toBe(second);
    second?.click();
    expect(received).toEqual(["req-2", "req-2"]);
    element.remove();
  });

  it("styles the tabs as the prototype's underline strip with a 44px tap area, from tokens only", () => {
    const css = FeedTabs.styles.cssText;
    const rule = (selector: string): string => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(`(?:^|[},\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(css);
      if (!match?.[1]) throw new Error(`No rule for ${selector}`);
      return match[1];
    };
    expect(rule(".tab")).toMatch(/min-height:\s*44px/);
    expect(rule(".tab")).toMatch(/min-width:\s*44px/);
    expect(rule(".tab")).toMatch(/font-size:\s*0\.875rem/);
    expect(rule(".tab")).toMatch(/font-weight:\s*600/);
    expect(rule(".tab.active")).toMatch(/box-shadow:\s*inset 0 -3px 0 var\(--color-background-selected\)/);
    expect(rule(".tab:focus-visible")).toMatch(/outline:\s*var\(--focus-ring\)/);
    expect(rule(".tabs")).toMatch(/gap:\s*1\.375rem/);
  });
});

describe("FeedTabs source breakdown", () => {
  it("opens a breakdown without selecting the snapshot", async () => {
    const element = makeTabs();
    const changed = vi.fn();
    element.addEventListener("tab-change", changed);
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    expect(changed).not.toHaveBeenCalled();
    expect(element.shadowRoot?.querySelectorAll(".breakdown-button")).toHaveLength(0);
    const dialogText = element.shadowRoot?.querySelector("dialog")?.textContent;
    expect(dialogText).toContain("Following");
    expect(dialogText).not.toContain("followed_users");
    element.remove();
  });

  it("stays open when triggered by the header button outside the tabs", async () => {
    const element = makeTabs();
    const externalButton = document.createElement("button");
    externalButton.addEventListener("click", (event) => {
      element.showActiveBreakdown(event);
    });
    document.body.appendChild(externalButton);
    await element.updateComplete;

    externalButton.click();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector("dialog")?.textContent).toContain("Following");
    externalButton.remove();
    element.remove();
  });

  it.each([
    {
      description: "a Followed Likes-only snapshot",
      sources: [{ name: "network_likes", weight: 1 }],
      summary: "Followed Likes 100%",
    },
    {
      description: "a mixed snapshot with Followed Likes",
      sources: [
        { name: "followed_users", weight: 0.4 },
        { name: "network_likes", weight: 0.2 },
        { name: "two_tower", weight: 0.1 },
        { name: "popularity", weight: 0.3 },
      ],
      summary: "Following 40% · Followed Likes 20% · Author/Topic 10% · Popular 30%",
    },
  ])("summarizes $description with canonical source labels", async ({ sources, summary }) => {
    const element = makeTabs();
    const feed = element.feeds[0];
    const diagnostic = feed?.generatorDiagnostics[0];
    if (!feed || !diagnostic) throw new Error("Expected feed diagnostic fixture");
    element.feeds = [
      {
        ...feed,
        generatorDiagnostics: sources.map((source) => ({ ...diagnostic, ...source })),
      },
    ];
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".popover-subtitle")?.textContent.trim()).toBe(
      `Applied source mix: ${summary}`,
    );
    expect(element.shadowRoot?.querySelector("tbody")?.textContent).toContain("Followed Likes");
    element.remove();
  });

  it("shows one neutral message when source diagnostics are missing", async () => {
    const element = makeTabs();
    element.activeRequestId = "req-2";
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    const subtitles = element.shadowRoot?.querySelectorAll(".popover-subtitle");
    expect(subtitles).toHaveLength(1);
    expect(subtitles?.[0]?.textContent.trim()).toBe(
      "Source diagnostics are unavailable for this snapshot.",
    );
    const dialogText = element.shadowRoot?.querySelector("dialog")?.textContent;
    expect(dialogText).not.toContain("Applied source mix");
    expect(dialogText).not.toContain("Legacy social radius");
    expect(dialogText).not.toContain("Balanced");
    expect(element.shadowRoot?.querySelector("table")).toBeNull();
    element.remove();
  });

  it("orders sources to match Settings", async () => {
    const element = makeTabs();
    const feed = element.feeds[0];
    if (!feed) throw new Error("Expected feed fixture");
    const diagnostic = feed.generatorDiagnostics[0];
    if (!diagnostic) throw new Error("Expected diagnostic fixture");
    element.feeds = [
      {
        ...feed,
        generatorDiagnostics: [
          { ...diagnostic, name: "popularity" },
          { ...diagnostic, name: "two_tower" },
          { ...diagnostic, name: "followed_users" },
          { ...diagnostic, name: "network_likes" },
        ],
      },
      ...element.feeds.slice(1),
    ];
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    const tableText = element.shadowRoot?.querySelector("tbody")?.textContent ?? "";
    const sourceNames = Array.from(
      tableText.matchAll(/(Followed Likes|Following|Author\/Topic|Popular)\s+70%/g),
      (match) => match[1],
    );
    expect(sourceNames).toEqual(["Following", "Followed Likes", "Author/Topic", "Popular"]);
    element.remove();
  });

  it("shows filtering counts for a hydrated snapshot", async () => {
    const element = makeTabs();
    element.filteringCountsByRequest = {
      "req-1": {
        storedItemCount: 10,
        displayedItemCount: 7,
        publiclyFilteredCount: 2,
        unavailableCount: 1,
      },
    };
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "Snapshot stored 10 posts",
    );
    expect(element.shadowRoot?.querySelector("dialog")?.textContent.replace(/\s+/g, " ")).toContain(
      "Public labels filtered 2",
    );
    element.remove();
  });

  it("keeps only one breakdown open and closes it with Escape", async () => {
    const element = makeTabs();
    await element.updateComplete;
    element.showActiveBreakdown();
    await element.updateComplete;
    element.activeRequestId = "req-2";
    await element.updateComplete;
    element.showActiveBreakdown();
    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll("dialog")).toHaveLength(1);
    expect(element.shadowRoot?.querySelector("dialog")?.textContent).toContain(
      "Source diagnostics are unavailable for this snapshot.",
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector("dialog")).toBeNull();
    element.remove();
  });

  it("uses the viewport top layer instead of tab-relative coordinates", async () => {
    const element = makeTabs();
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    const dialog = element.shadowRoot?.querySelector<HTMLDialogElement>("dialog");
    expect(dialog).not.toBeNull();
    expect(dialog?.style.left).toBe("");
    expect(dialog?.style.top).toBe("");
    expect(FeedTabs.styles.cssText).toContain("position: fixed");
    expect(FeedTabs.styles.cssText).toContain("left: 50%");
    expect(FeedTabs.styles.cssText).toContain("::backdrop");
    element.remove();
  });

  it("keeps the mobile diagnostics table inside its own horizontal scroller", async () => {
    const element = makeTabs();
    await element.updateComplete;

    element.showActiveBreakdown();
    await element.updateComplete;

    const root = element.shadowRoot;
    const scroller = root?.querySelector<HTMLElement>(".breakdown-table-scroll");
    expect(scroller?.getAttribute("role")).toBe("region");
    expect(scroller?.getAttribute("aria-label")).toBe("Source diagnostics table");
    expect(scroller?.querySelector("table")).not.toBeNull();
    expect(root?.querySelector(".table-scroll-hint")?.textContent).toContain("Swipe horizontally");
    expect(FeedTabs.styles.cssText).toMatch(
      /\.breakdown-table-scroll\s*\{[^}]*overflow-x:\s*auto/s,
    );
    expect(FeedTabs.styles.cssText).toMatch(
      /th:first-child,\s*td:first-child\s*\{[^}]*position:\s*sticky[^}]*left:\s*0/s,
    );
    expect(FeedTabs.styles.cssText).toMatch(
      /@media\s*\(max-width:\s*480px\)[\s\S]*width:\s*calc\(100vw\s*-\s*0\.75rem\)/,
    );

    root?.querySelector<HTMLButtonElement>(".popover-close")?.click();
    await element.updateComplete;
    expect(root?.querySelector("dialog")).toBeNull();
    element.remove();
  });

  it("keeps the snapshot strip and its edge fades without a redundant feed selector", async () => {
    const element = makeTabs();
    await element.updateComplete;

    const root = element.shadowRoot;
    expect(root?.querySelector(".algo-indicator, .algo-trigger, .algo-dropdown")).toBeNull();
    expect(root?.querySelector(".tabs-scroll-area")).not.toBeNull();
    expect(root?.querySelector(".tabs-wrapper")).not.toBeNull();
    expect(root?.querySelectorAll(".tab")).toHaveLength(2);
    expect(root?.querySelector(".tab")?.textContent).toContain("Latest");
    expect(FeedTabs.styles.cssText).toContain(".tabs-scroll-area::before");
    expect(FeedTabs.styles.cssText).toContain(".tabs-scroll-area::after");
    expect(FeedTabs.styles.cssText).toContain("overflow-x: auto");

    element.remove();
  });

  it("keeps the full-width snapshot strip when the selected feed has no snapshots", async () => {
    const element = document.createElement("feed-tabs");
    element.feeds = [];
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".algo-trigger")).toBeNull();
    expect(element.shadowRoot?.querySelector(".tabs-scroll-area")).not.toBeNull();
    expect(element.shadowRoot?.querySelectorAll(".tab")).toHaveLength(0);
    expect(FeedTabs.styles.cssText).toContain("min-height: 2.75rem");
    element.remove();
  });
});
