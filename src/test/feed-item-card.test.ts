import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItemView } from "../models/feed-debug-snapshot";
import type { ExplainContext } from "../models/post-explanation";

vi.mock("../main", () => ({
  getRootStore: () => ({
    feedStore: { currentRequestId: null, feedList: [] },
    services: { analyticsService: { capture: vi.fn() } },
  }),
}));

import { FeedItemCard } from "../components/feed-item-card";

function item(overrides: Partial<FeedItemView> = {}): FeedItemView {
  return {
    atUri: "at://did:plc:a/app.bsky.feed.post/1",
    postUrl: "https://bsky.app/profile/alice.test/post/1",
    finalPosition: 1,
    author: "@alice.test",
    displayName: "Alice Chen",
    avatarUrl: null,
    createdAt: "",
    content: "A post about gardens",
    mediaLabels: [],
    imageUrls: [],
    videoUrl: null,
    videoThumbnailUrl: null,
    linkCard: null,
    generators: [{ name: "followed_users", score: 0.9 }],
    rankPosition: 1,
    rankScore: 0.6,
    afterRankPosition: 1,
    modelScores: [
      { name: "heavy_ranker", weight: 0.5, score: 0.85 },
      { name: "perspective", weight: 0.5, score: 0.12 },
    ],
    politicsAdjustment: {
      setting: 1,
      topicScore: 0.3,
      scoreMultiplier: 1,
      scoreBefore: 0.6,
      scoreAfter: 0.6,
    },
    diversification: null,
    replyCount: 0,
    repostCount: 0,
    likeCount: 0,
    ...overrides,
  };
}

const context: ExplainContext = {
  algorithmId: "your-feed",
  topRankScore: 0.6,
  generatorDiagnostics: [],
  supportsPolitics: true,
};

async function render(
  post: FeedItemView,
  props: Partial<Pick<FeedItemCard, "context" | "algorithmId">> = {},
): Promise<FeedItemCard> {
  const element = document.createElement("feed-item-card");
  element.item = post;
  element.algorithmId = "your-feed";
  Object.assign(element, props);
  document.body.appendChild(element);
  await element.updateComplete;
  return element;
}

const root = (element: FeedItemCard): ShadowRoot => {
  if (!element.shadowRoot) throw new Error("No shadow root");
  return element.shadowRoot;
};
const text = (node: Element | null | undefined): string =>
  (node?.textContent ?? "").replace(/\s+/g, " ").trim();
const box = (element: FeedItemCard, name: "source" | "tone" | "politics"): Element | null =>
  root(element).querySelector(`.box-${name}`);
const fills = (node: Element | null): string[] =>
  Array.from(node?.querySelectorAll<HTMLElement>(".meter-fill") ?? []).map(
    (fill) => fill.style.width,
  );

describe("FeedItemCard Source / Tone / Politics boxes", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it("shows three boxes in place of the score chart", async () => {
    const element = await render(item(), { context });
    expect(root(element).querySelector("rank-scores-chart")).toBeNull();
    expect(Array.from(root(element).querySelectorAll(".box")).map((b) => b.className)).toEqual([
      "box box-source",
      "box box-tone",
      "box box-politics",
    ]);
    expect(text(box(element, "source")?.querySelector(".box-title"))).toBe("Source");
    expect(text(box(element, "tone")?.querySelector(".box-title"))).toBe("Tone");
    expect(text(box(element, "politics")?.querySelector(".box-title"))).toBe("Politics");
  });

  it("names the source with its legend label and colour dot", async () => {
    const element = await render(item(), { context });
    const chip = box(element, "source")?.querySelector<HTMLElement>(".source-chip");
    expect(text(chip)).toBe("Following");
    expect(chip?.querySelector<HTMLElement>(".source-dot")?.style.background).toBe(
      "var(--color-data-follow-text)",
    );
  });

  it("names the first source in the Source box's order when a post has several", async () => {
    const element = await render(
      item({
        generators: [
          { name: "popularity", score: 1 },
          { name: "network_likes", score: 1 },
        ],
      }),
      { context },
    );
    expect(text(box(element, "source")?.querySelector(".source-chip"))).toBe("Followed Likes");
  });

  it("says when no source was recorded", async () => {
    const element = await render(item({ generators: [] }), { context });
    expect(box(element, "source")?.querySelector(".source-chip")).toBeNull();
    expect(text(box(element, "source")?.querySelector(".box-note"))).toBe("Not recorded");
  });

  it("shows Engaging and Constructive with their words and fills", async () => {
    const element = await render(item(), { context });
    const tone = box(element, "tone");
    expect(Array.from(tone?.querySelectorAll(".meter-row") ?? []).map((row) => text(row))).toEqual([
      "Engaging Very high",
      "Constructive Very low",
    ]);
    expect(fills(tone)).toEqual(["85%", "12%"]);
    for (const meter of tone?.querySelectorAll(".meter") ?? []) {
      expect(meter.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("shows only the ranker the post has, and says when there are none", async () => {
    const onlyConstructive = await render(
      item({ modelScores: [{ name: "perspective", weight: 1, score: 0.7 }] }),
      { context },
    );
    expect(
      Array.from(box(onlyConstructive, "tone")?.querySelectorAll(".meter-row") ?? []).map((row) =>
        text(row),
      ),
    ).toEqual(["Constructive High"]);

    document.body.replaceChildren();
    const none = await render(item({ modelScores: [] }), { context });
    expect(box(none, "tone")?.querySelector(".meter")).toBeNull();
    expect(text(box(none, "tone")?.querySelector(".box-note"))).toBe("Not recorded");
  });

  it("shows how political the post is, as a word and a meter", async () => {
    const element = await render(item(), { context });
    const politics = box(element, "politics");
    expect(text(politics?.querySelector(".meter-row"))).toBe("Touches on politics");
    expect(fills(politics)).toEqual(["30%"]);
  });

  it("keeps a visible bar for a post with almost no politics", async () => {
    const element = await render(
      item({
        politicsAdjustment: {
          setting: 1,
          topicScore: 0.01,
          scoreMultiplier: 1,
          scoreBefore: 0.6,
          scoreAfter: 0.6,
        },
      }),
      { context },
    );
    expect(text(box(element, "politics")?.querySelector(".meter-row"))).toBe("Not political");
    expect(fills(box(element, "politics"))).toEqual(["4%"]);
  });

  it("says Not rated, with no meter, when there is no politics rating", async () => {
    const noAdjustment = await render(item({ politicsAdjustment: null }), { context });
    expect(box(noAdjustment, "politics")?.querySelector(".meter")).toBeNull();
    expect(text(box(noAdjustment, "politics")?.querySelector(".box-note"))).toBe("Not rated");

    document.body.replaceChildren();
    const unrated = await render(
      item({
        politicsAdjustment: {
          setting: 1,
          topicScore: null,
          scoreMultiplier: 1,
          scoreBefore: 0.6,
          scoreAfter: 0.6,
        },
      }),
      { context },
    );
    expect(text(box(unrated, "politics")?.querySelector(".box-note"))).toBe("Not rated");
  });

  it("shows only the Source box on Random, which isn't ranked", async () => {
    const element = await render(item({ generators: [{ name: "random_posts", score: 1 }] }), {
      context: { ...context, algorithmId: "random" },
    });
    expect(root(element).querySelector(".boxes")?.classList.contains("source-only")).toBe(true);
    expect(root(element).querySelectorAll(".box")).toHaveLength(1);
    expect(box(element, "tone")).toBeNull();
    expect(box(element, "politics")).toBeNull();
    expect(text(box(element, "source")?.querySelector(".source-chip"))).toBe("random");
  });

  it("shows the same boxes without a context, from what the post records", async () => {
    const withContext = await render(item(), { context });
    const expected = text(root(withContext).querySelector(".boxes"));
    document.body.replaceChildren();
    const without = await render(item());
    expect(text(root(without).querySelector(".boxes"))).toBe(expected);
  });

  it("keeps Full explanation under the boxes", async () => {
    const element = await render(item(), { context });
    const section = root(element).querySelector(".explain-section");
    expect(section?.querySelector(".boxes")).not.toBeNull();
    expect(section?.querySelector(".why-btn")).not.toBeNull();
    expect(root(element).querySelector(".chart-section")).toBeNull();
  });
});

describe("FeedItemCard layout at 320px and 960px", () => {
  const css = FeedItemCard.styles.cssText;

  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`(?:^|[},\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    if (!match?.[1]) throw new Error(`No rule for ${selector}`);
    return match[1];
  }

  it("lets the card and every box shrink instead of pushing the page sideways", () => {
    expect(rule(".card")).toMatch(/min-width:\s*0/);
    expect(rule(".box")).toMatch(/min-width:\s*0/);
    expect(rule(".box")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(rule(".rk")).toMatch(/min-width:\s*0/);
    expect(rule(".rk .meter-row")).toMatch(/flex-wrap:\s*wrap/);
  });

  it("uses two shrinkable columns, Tone spanning both rows, and widens the right one from 640px", () => {
    expect(rule(".boxes")).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1\.3fr\)/,
    );
    expect(rule(".box-tone")).toMatch(/grid-row:\s*1\s*\/\s*3/);
    expect(rule(".box-source")).toMatch(/grid-row:\s*1/);
    expect(rule(".box-politics")).toMatch(/grid-row:\s*2/);
    expect(css).toMatch(/@media \(min-width: 640px\)[\s\S]*?1\.4fr/);
  });

  it("has no outer margin: the list sets the spacing", () => {
    expect(rule(":host")).not.toMatch(/margin/);
  });

  it("comes only from tokens, never a hex or rgb value", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
  });

  it("keeps a 44px tap area on Full explanation", () => {
    expect(rule(".why-btn")).toMatch(/min-height:\s*44px/);
  });
});
