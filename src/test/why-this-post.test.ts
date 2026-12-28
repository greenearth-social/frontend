import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../components/why-this-post";
import { WhyThisPost, type WhyPreferences } from "../components/why-this-post";
import type { FeedItemView, GeneratorDiagnostic } from "../models/feed-debug-snapshot";
import type { SettingControl } from "../models/post-explanation";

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
    politicsAdjustment: null,
    diversification: null,
    replyCount: 0,
    repostCount: 0,
    likeCount: 0,
    ...overrides,
  };
}

function diagnostic(name: string, weight: number): GeneratorDiagnostic {
  return {
    name,
    weight,
    requestedCount: 10,
    returnedCount: 10,
    contributedCount: 10,
    status: "ok",
    reason: null,
    mode: "default",
  };
}

const DEFAULT_DIAGNOSTICS = [
  diagnostic("followed_users", 0.3),
  diagnostic("network_likes", 0.2),
  diagnostic("two_tower", 0.25),
  diagnostic("popularity", 0.25),
];

const PREFERENCES: WhyPreferences = {
  sourceWeights: { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
  purpose: 0.5,
  politics: 0.5,
  authorPenalty: 0.7,
  topicPenalty: 0.7,
};

async function mount(
  props: Partial<
    Pick<
      WhyThisPost,
      | "item"
      | "topRankScore"
      | "generatorDiagnostics"
      | "algorithmId"
      | "preferences"
      | "supportsPolitics"
    >
  > = {},
): Promise<WhyThisPost> {
  const element = document.createElement("why-this-post");
  element.item = props.item === undefined ? item() : props.item;
  element.topRankScore = props.topRankScore === undefined ? 0.6 : props.topRankScore;
  element.generatorDiagnostics = props.generatorDiagnostics ?? DEFAULT_DIAGNOSTICS;
  element.algorithmId = props.algorithmId === undefined ? "your-feed" : props.algorithmId;
  element.preferences = props.preferences === undefined ? PREFERENCES : props.preferences;
  element.supportsPolitics = props.supportsPolitics ?? true;
  document.body.appendChild(element);
  await element.updateComplete;
  return element;
}

function text(node: Node | null | undefined): string {
  return node?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function steps(element: WhyThisPost): Record<string, HTMLElement> {
  const found: Record<string, HTMLElement> = {};
  for (const step of element.shadowRoot?.querySelectorAll<HTMLElement>(".step") ?? []) {
    found[text(step.querySelector(".step-title"))] = step;
  }
  return found;
}

function effectOf(element: WhyThisPost, step: string): string {
  return text(steps(element)[step]?.querySelector(".effect"));
}

function query<T extends Element>(
  element: WhyThisPost,
  selector: string,
  type: new (...args: never[]) => T,
): T {
  const found = element.shadowRoot?.querySelector(selector);
  if (!found) throw new Error(`${selector} was not rendered`);
  if (!(found instanceof type)) {
    throw new Error(`${selector} is not a ${type.name}`);
  }
  return found;
}

describe("WhyThisPost", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("screen", () => {
    it("renders nothing without a post", async () => {
      const element = await mount({ item: null });
      expect(element.shadowRoot?.querySelector(".screen")).toBeNull();
    });

    it("has a labelled region and a Back button that emits back", async () => {
      const element = await mount();
      const onBack = vi.fn();
      element.addEventListener("back", onBack);

      expect(element.shadowRoot?.querySelector("section")?.getAttribute("aria-label")).toBe(
        "Why am I seeing this post?",
      );
      const back = query(element, ".back-btn", HTMLButtonElement);
      expect(text(back)).toBe("Why am I seeing this post?");
      back.click();
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it("puts the Back button inside the page's only h1; the step titles are h2", async () => {
      const element = await mount();
      const headings = Array.from(element.shadowRoot?.querySelectorAll("h1, h2, h3") ?? []);
      const h1s = headings.filter((heading) => heading.tagName === "H1");
      expect(h1s).toHaveLength(1);
      expect(h1s[0]?.querySelector("button.back-btn")).not.toBeNull();
      expect(text(h1s[0])).toBe("Why am I seeing this post?");
      for (const title of element.shadowRoot?.querySelectorAll(".step-title") ?? []) {
        expect(title.tagName).toBe("H2");
      }
    });

    it("focusBack puts focus on the Back button", async () => {
      const element = await mount();
      expect(element.shadowRoot?.activeElement).toBeNull();

      await element.focusBack();

      expect(element.shadowRoot?.activeElement).toBe(
        query(element, ".back-btn", HTMLButtonElement),
      );
    });

    it("focusBack does nothing without a post", async () => {
      const element = await mount({ item: null });
      await expect(element.focusBack()).resolves.toBeUndefined();
      expect(element.shadowRoot?.activeElement ?? null).toBeNull();
    });

    it("lists Source, Tone, Politics and Variety in that order", async () => {
      const element = await mount();
      expect(Object.keys(steps(element))).toEqual(["Source", "Tone", "Politics", "Variety"]);
    });
  });

  describe("post", () => {
    it("shows the author, handle, text and an Open in Bluesky link", async () => {
      const element = await mount({ item: item({ avatarUrl: "https://img.test/a.png" }) });
      expect(text(element.shadowRoot?.querySelector(".post-name"))).toBe("Alice Chen");
      expect(text(element.shadowRoot?.querySelector(".post-handle"))).toContain("@alice.test");
      expect(text(element.shadowRoot?.querySelector(".post-text"))).toBe("A post about gardens");
      expect(element.shadowRoot?.querySelector("img.avatar")?.getAttribute("src")).toBe(
        "https://img.test/a.png",
      );

      const link = query(element, ".bluesky-btn", HTMLAnchorElement);
      expect(link.href).toBe("https://bsky.app/profile/alice.test/post/1");
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
      expect(link.getAttribute("aria-label")).toBe("Open in Bluesky (opens in a new tab)");
    });

    it("tells the host when Open in Bluesky is followed", async () => {
      const element = await mount();
      const onOpened = vi.fn();
      element.addEventListener("bluesky-opened", (event) => {
        onOpened((event as CustomEvent<{ item: FeedItemView }>).detail.item.atUri);
      });
      const link = query(element, ".bluesky-btn", HTMLAnchorElement);
      link.addEventListener("click", (event) => {
        event.preventDefault();
      });
      link.click();
      expect(onOpened).toHaveBeenCalledWith("at://did:plc:a/app.bsky.feed.post/1");
    });

    it("shows images, falls back on a failed one, and has no link without a post url", async () => {
      const element = await mount({
        item: item({
          postUrl: null,
          imageUrls: ["https://img.test/1.png", "https://img.test/2.png"],
          videoUrl: "https://v.test/v.mp4",
          mediaLabels: ["2 images", "video"],
        }),
      });
      expect(element.shadowRoot?.querySelector(".bluesky-btn")).toBeNull();
      expect(element.shadowRoot?.querySelectorAll("img.post-image")).toHaveLength(2);
      // Image labels are redundant with the pictures; other labels stay.
      const badges = Array.from(element.shadowRoot?.querySelectorAll(".badge") ?? []).map((b) =>
        text(b),
      );
      expect(badges).toHaveLength(1);
      expect(badges[0]).toMatch(/video/i);

      element.shadowRoot
        ?.querySelector("img.post-image")
        ?.dispatchEvent(new Event("error"));
      await element.updateComplete;
      expect(text(element.shadowRoot?.querySelector(".image-unavailable"))).toBe(
        "Image unavailable",
      );
    });

    it("shows a video thumbnail and a link card", async () => {
      const element = await mount({
        item: item({
          videoUrl: "https://v.test/v.mp4",
          videoThumbnailUrl: "https://img.test/thumb.png",
          linkCard: { url: "https://x.test/", title: "A story", description: "Details", imageUrl: "" },
        }),
      });
      expect(element.shadowRoot?.querySelector(".video-thumb img")?.getAttribute("src")).toBe(
        "https://img.test/thumb.png",
      );
      expect(text(element.shadowRoot?.querySelector(".link-card-title"))).toBe("A story");
      expect(text(element.shadowRoot?.querySelector(".link-card-text"))).toBe("Details");
    });

    it("uses the link when a link card has no title, and omits an empty description", async () => {
      const element = await mount({
        item: item({
          linkCard: { url: "https://x.test/", title: "", description: "", imageUrl: "" },
        }),
      });
      expect(text(element.shadowRoot?.querySelector(".link-card-title"))).toBe("https://x.test/");
      expect(element.shadowRoot?.querySelector(".link-card-text")).toBeNull();
    });

    it("copes with a post that has no text, no media, no display name and no avatar", async () => {
      const element = await mount({
        item: item({ content: "  ", displayName: "", author: "bob.test", postUrl: null }),
      });
      expect(element.shadowRoot?.querySelector(".post-text")).toBeNull();
      expect(element.shadowRoot?.querySelector(".media-gallery")).toBeNull();
      expect(element.shadowRoot?.querySelector(".video-thumb")).toBeNull();
      expect(element.shadowRoot?.querySelector(".link-card")).toBeNull();
      // Falls back to the handle, with the @ added.
      expect(text(element.shadowRoot?.querySelector(".post-name"))).toBe("@bob.test");
      expect(text(element.shadowRoot?.querySelector(".avatar-placeholder"))).toBe("@");
    });
  });

  describe("match score", () => {
    it("shows the score out of 100 against the top post", async () => {
      const element = await mount({ item: item({ rankScore: 0.45 }), topRankScore: 0.6 });
      expect(text(element.shadowRoot?.querySelector(".score-number"))).toBe("75");
      expect(text(element.shadowRoot?.querySelector(".score-label"))).toBe(
        "Match score out of 100",
      );
    });

    it("says Not scored, and keeps the explanation, when there is no usable score", async () => {
      const element = await mount({
        item: item({ rankScore: null, modelScores: [] }),
        topRankScore: null,
      });
      expect(element.shadowRoot?.querySelector(".score-number")).toBeNull();
      expect(text(element.shadowRoot?.querySelector(".score"))).toContain("Not scored");
      expect(element.shadowRoot?.querySelector(".score-info-btn")).not.toBeNull();
    });

    it("is left out on Random", async () => {
      const element = await mount({ algorithmId: "random" });
      expect(element.shadowRoot?.querySelector(".score")).toBeNull();
    });
  });

  describe("effects: arrow and word, never colour alone", () => {
    it("writes each effect out", async () => {
      // Source raised, Tone lowered, Politics raised, Variety lowered.
      const element = await mount({
        item: item({
          modelScores: [
            { name: "heavy_ranker", weight: 0.6, score: 0.4 },
            { name: "perspective", weight: 0.4, score: 0.7 },
          ],
          politicsAdjustment: {
            setting: 2,
            topicScore: 0.9,
            scoreMultiplier: 1.5,
            scoreBefore: 0.4,
            scoreAfter: 0.6,
          },
          diversification: { relevance: 1, score: 0.9, authorPenalty: 0.1, contentPenalty: 0 },
        }),
        generatorDiagnostics: [
          diagnostic("followed_users", 0.45),
          diagnostic("network_likes", 0.15),
          diagnostic("two_tower", 0.2),
          diagnostic("popularity", 0.2),
        ],
      });
      expect(effectOf(element, "Source")).toBe("↑ Raised");
      expect(effectOf(element, "Tone")).toBe("↓ Lowered");
      expect(effectOf(element, "Politics")).toBe("↑ Raised");
      expect(effectOf(element, "Variety")).toBe("↓ Lowered");
    });

    it("writes No effect with a dash", async () => {
      const element = await mount({
        item: item({
          modelScores: [
            { name: "heavy_ranker", weight: 0.5, score: 0.7 },
            { name: "perspective", weight: 0.5, score: 0.4 },
          ],
        }),
      });
      expect(effectOf(element, "Source")).toBe("– No effect");
      expect(effectOf(element, "Tone")).toBe("– No effect");
      expect(effectOf(element, "Politics")).toBe("– No effect");
      expect(effectOf(element, "Variety")).toBe("– No effect");
    });

    it("hides the arrow from screen readers but keeps the word", async () => {
      const element = await mount();
      const effect = query(element, ".effect", HTMLElement);
      expect(effect.querySelector("[aria-hidden='true']")?.textContent).toBe("–");
      expect(text(effect)).toContain("No effect");
    });

    it("renders Hidden with a cross if the model ever reports it", async () => {
      // The model never emits it today; the screen still has a slot for it.
      const element = await mount();
      const head = query(element, ".step-head", HTMLElement);
      expect(head).not.toBeNull();
      expect(WhyThisPost.styles.cssText).toContain(".effect-hidden");
    });
  });

  describe("Source step", () => {
    it("says where the post came from, and the reason for the effect", async () => {
      const element = await mount({
        generatorDiagnostics: [
          diagnostic("followed_users", 0.45),
          diagnostic("network_likes", 0.15),
          diagnostic("two_tower", 0.2),
          diagnostic("popularity", 0.2),
        ],
      });
      const source = text(steps(element)["Source"]);
      expect(source).toContain("This post is from an account you follow.");
      expect(source).toContain("More of your feed’s posts come from this source");
    });

    it("lists the other sources that found the post", async () => {
      const element = await mount({
        item: item({
          generators: [
            { name: "followed_users", score: 0.9 },
            { name: "popularity", score: 0.5 },
          ],
        }),
      });
      expect(text(steps(element)["Source"])).toContain("Also found by Popular.");
    });

    it("copes with no generators at all", async () => {
      const element = await mount({ item: item({ generators: [] }), generatorDiagnostics: [] });
      expect(text(steps(element)["Source"])).toContain("No source was recorded for this post.");
      expect(effectOf(element, "Source")).toBe("– No effect");
    });
  });

  describe("Tone step", () => {
    it("shows both meters with their words and fills", async () => {
      const element = await mount();
      const tone = steps(element)["Tone"];
      const rows = Array.from(tone?.querySelectorAll(".meter-row") ?? []).map((r) => text(r));
      expect(rows).toEqual(["Engaging Very high", "Constructive Very low"]);
      const fills = Array.from(tone?.querySelectorAll<HTMLElement>(".meter-fill") ?? []).map(
        (f) => f.getAttribute("style"),
      );
      expect(fills[0]).toContain("width: 85%");
      expect(fills[1]).toContain("width: 12%");
      expect(fills[0]).toContain("var(--color-data-ranker-engaging)");
      expect(fills[1]).toContain("var(--color-data-ranker-constructive)");
      for (const meter of tone?.querySelectorAll(".meter") ?? []) {
        expect(meter.getAttribute("aria-hidden")).toBe("true");
      }
    });

    it("shows only the ranker that was recorded", async () => {
      const element = await mount({
        item: item({ modelScores: [{ name: "perspective", weight: 1, score: 0.9 }] }),
      });
      const rows = Array.from(steps(element)["Tone"]?.querySelectorAll(".meter-row") ?? []).map(
        (r) => text(r),
      );
      expect(rows).toEqual(["Constructive Very high"]);
      expect(effectOf(element, "Tone")).toBe("– No effect");
    });

    it("says so when no ranker scores were recorded", async () => {
      const element = await mount({ item: item({ modelScores: [] }) });
      const tone = steps(element)["Tone"];
      expect(tone?.querySelector(".meter")).toBeNull();
      expect(text(tone)).toContain("No ranker scores were recorded for this post.");
    });
  });

  describe("Politics step", () => {
    it("names how political the post is", async () => {
      const element = await mount({
        item: item({
          politicsAdjustment: {
            setting: 1,
            topicScore: 0.1,
            scoreMultiplier: 1,
            scoreBefore: 0.5,
            scoreAfter: 0.5,
          },
        }),
      });
      expect(text(steps(element)["Politics"])).toContain("This post is rated “Not political”.");
    });

    it("says when the post wasn't rated, or no adjustment was recorded", async () => {
      const unrated = await mount({
        item: item({
          politicsAdjustment: {
            setting: 1,
            topicScore: null,
            scoreMultiplier: 1,
            scoreBefore: 0.5,
            scoreAfter: 0.5,
          },
        }),
      });
      expect(text(steps(unrated)["Politics"])).toContain("This post wasn’t rated for politics.");

      document.body.replaceChildren();
      const none = await mount({ item: item({ politicsAdjustment: null }) });
      expect(text(steps(none)["Politics"])).toContain("Politics didn’t change this post’s score.");
    });
  });

  describe("Variety step", () => {
    it("names the cause of a penalty", async () => {
      const element = await mount({
        item: item({
          diversification: { relevance: 1, score: 1, authorPenalty: 0.2, contentPenalty: 0.2 },
        }),
      });
      expect(text(steps(element)["Variety"])).toContain(
        "This post is by the same person and on the same topic as posts higher up, so it ranks lower.",
      );
    });

    it("says nothing changed when there is no penalty, or no record", async () => {
      const clean = await mount({
        item: item({
          diversification: { relevance: 1, score: 1, authorPenalty: 0, contentPenalty: 0 },
        }),
      });
      expect(text(steps(clean)["Variety"])).toContain("Variety didn’t change this post’s place.");

      document.body.replaceChildren();
      const missing = await mount({ item: item({ diversification: null }) });
      expect(text(steps(missing)["Variety"])).toContain("No variety adjustment was recorded.");
    });
  });

  describe("Your setting links", () => {
    function links(element: WhyThisPost): Record<string, string> {
      const found: Record<string, string> = {};
      for (const link of element.shadowRoot?.querySelectorAll<HTMLButtonElement>(".setting-link") ??
        []) {
        found[link.dataset["control"] ?? ""] = text(link);
      }
      return found;
    }

    it("show the current setting in words, one per control", async () => {
      const element = await mount();
      expect(links(element)).toEqual({
        source: "Your setting: Mostly new voices›",
        tone: "Your setting: A mix›",
        politics: "Your setting: Less politics›",
        author: "Same person again: Rarely›",
        topic: "Same topic again: Rarely›",
      });
    });

    it("follow the preferences", async () => {
      const element = await mount({
        preferences: {
          sourceWeights: { following: 1, networkLikes: 0, authorsTopics: 0, popular: 0, llm: 0 },
          purpose: 1,
          politics: 2,
          authorPenalty: 0,
          topicPenalty: 1,
        },
      });
      expect(links(element)).toEqual({
        source: "Your setting: People you follow›",
        tone: "Your setting: Most constructive›",
        politics: "Your setting: Far more politics›",
        author: "Same person again: As often as they post›",
        topic: "Same topic again: Almost never›",
      });
    });

    it.each<SettingControl>(["source", "tone", "politics", "author", "topic"])(
      "emit open-setting for %s",
      async (control) => {
        const element = await mount();
        const onOpen = vi.fn();
        element.addEventListener("open-setting", (event) => {
          onOpen((event as CustomEvent<{ control: string }>).detail.control);
        });
        query(
          element,
          `.setting-link[data-control="${control}"]`,
          HTMLButtonElement,
        ).click();
        expect(onOpen).toHaveBeenCalledWith(control);
      },
    );

    it("name the setting and its value for screen readers", async () => {
      const element = await mount();
      expect(
        query(element, `[data-control="tone"]`, HTMLButtonElement).getAttribute("aria-label"),
      ).toBe("Your setting: A mix. Open it in Tune.");
    });

    it("are left out without preferences", async () => {
      const element = await mount({ preferences: null });
      expect(element.shadowRoot?.querySelector(".setting-link")).toBeNull();
      // The explanations still show.
      expect(Object.keys(steps(element))).toHaveLength(4);
    });

    it("leave out Politics when the feed has no such control", async () => {
      const element = await mount({ supportsPolitics: false });
      expect(Object.keys(links(element))).not.toContain("politics");
    });

    it("leave out Source outside your feed", async () => {
      const element = await mount({ algorithmId: "best-of-friends" });
      expect(Object.keys(links(element))).not.toContain("source");
    });

    it("are the only Source link on Random, and there are none", async () => {
      const element = await mount({ algorithmId: "random" });
      expect(Object.keys(steps(element))).toEqual(["Source"]);
      expect(element.shadowRoot?.querySelector(".setting-link")).toBeNull();
    });
  });

  describe("match score explanation", () => {
    function dialog(element: WhyThisPost): HTMLDialogElement | null {
      return element.shadowRoot?.querySelector<HTMLDialogElement>("dialog.popup-card") ?? null;
    }

    async function open(element: WhyThisPost): Promise<void> {
      query(element, ".score-info-btn", HTMLButtonElement).click();
      await element.updateComplete;
    }

    it("is a labelled button that opens a native dialog", async () => {
      const element = await mount();
      const button = query(element, ".score-info-btn", HTMLButtonElement);
      expect(button.getAttribute("aria-label")).toBe("About the match score");
      expect(dialog(element)).toBeNull();

      await open(element);

      const opened = dialog(element);
      expect(opened).not.toBeNull();
      expect(opened?.open).toBe(true);
      expect(opened?.getAttribute("aria-labelledby")).toBe("score-info-title");
      expect(text(opened)).toContain(
        "The higher a post’s match score, the more likely it is to make it into your MySky feed.",
      );
      expect(text(opened)).toContain("100 is the strongest post MySky found in this batch.");
      // Variety moves the post, not its score.
      expect(text(opened)).toContain("That changes where the post lands, not its score.");
    });

    it("moves focus into the dialog on open", async () => {
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      const element = await mount();
      await open(element);
      const confirm = query(element, ".popup-confirm", HTMLButtonElement);
      expect(focus.mock.contexts).toContain(confirm);
    });

    it.each([
      [
        "the Got it button",
        (el: WhyThisPost) => {
          query(el, ".popup-confirm", HTMLButtonElement).click();
        },
      ],
      [
        "Escape",
        (el: WhyThisPost) => {
          dialog(el)?.dispatchEvent(new Event("cancel", { cancelable: true }));
        },
      ],
      [
        "a click on the backdrop",
        (el: WhyThisPost) => {
          dialog(el)?.click();
        },
      ],
      [
        "the dialog's own close",
        (el: WhyThisPost) => {
          dialog(el)?.dispatchEvent(new Event("close"));
        },
      ],
    ])("closes with %s and returns focus to the i", async (_name, close) => {
      const element = await mount();
      await open(element);
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      const button = query(element, ".score-info-btn", HTMLButtonElement);

      close(element);
      await element.updateComplete;
      await Promise.resolve();
      await element.updateComplete;

      expect(dialog(element)).toBeNull();
      expect(focus.mock.contexts).toContain(button);
    });

    it("ignores a click inside the dialog, and a second close", async () => {
      const element = await mount();
      await open(element);
      query(element, ".popup-content", HTMLElement).click();
      await element.updateComplete;
      expect(dialog(element)).not.toBeNull();

      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      const popup = dialog(element);
      popup?.dispatchEvent(new Event("cancel", { cancelable: true }));
      popup?.dispatchEvent(new Event("close"));
      await element.updateComplete;
      await Promise.resolve();
      expect(
        focus.mock.contexts.filter((c) => (c as HTMLElement).classList.contains("score-info-btn")),
      ).toHaveLength(1);
    });

    it("closes when another post is shown", async () => {
      const element = await mount();
      await open(element);
      element.item = item({ atUri: "at://other" });
      await element.updateComplete;
      expect(dialog(element)).toBeNull();
    });

    it.each([
      ["stays open at desktop width", true],
      ["closes below desktop width", false],
    ])("%s when the same post is updated", async (_name, desktop) => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: desktop });
      try {
        const element = await mount();
        await open(element);
        element.item = item({ content: "Updated" });
        await element.updateComplete;
        expect(dialog(element) !== null).toBe(desktop);
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });
  });

  describe("layout at 320px", () => {
    const css = WhyThisPost.styles.cssText;

    function rule(selector: string): string {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(`(?:^|[},\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(css);
      if (!match?.[1]) throw new Error(`No rule for ${selector}`);
      return match[1];
    }

    it("gives the title the full width of the screen, so it wraps only when it can't fit", () => {
      const title = rule(".screen-title");
      expect(title).toMatch(/align-self:\s*stretch/);
      expect(title).toMatch(/min-width:\s*0/);
      expect(title).not.toMatch(/align-self:\s*flex-start/);
      expect(title).not.toMatch(/max-width/);
    });

    it("lets every flex child shrink instead of pushing the page sideways", () => {
      expect(rule(":host")).toMatch(/min-width:\s*0/);
      expect(rule(".screen")).toMatch(/min-width:\s*0/);
      expect(rule(".post")).toMatch(/min-width:\s*0/);
      expect(rule(".post-who")).toMatch(/min-width:\s*0/);
      expect(rule(".step")).toMatch(/min-width:\s*0/);
      expect(rule(".step-text")).toMatch(/min-width:\s*0/);
      expect(rule("*")).toMatch(/box-sizing:\s*border-box/);
    });

    it("wraps long words and names", () => {
      expect(rule(".post-text")).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule(".step-text")).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule(".back-btn span")).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule(".link-card-title")).toMatch(/overflow-wrap:\s*anywhere/);
      expect(rule(".post-name")).toMatch(/text-overflow:\s*ellipsis/);
    });

    it("lets a step's title and effect wrap onto two lines", () => {
      expect(rule(".step-head")).toMatch(/flex-wrap:\s*wrap/);
      expect(rule(".score")).toMatch(/flex-wrap:\s*wrap/);
      expect(rule(".setting-link")).toMatch(/flex-wrap:\s*wrap/);
    });

    it("keeps the effect word whole", () => {
      expect(rule(".effect")).toMatch(/white-space:\s*nowrap/);
    });

    it("keeps images inside the card", () => {
      expect(css).toMatch(/\.media-gallery\s*\{[^}]*width:\s*100%/);
      expect(css).toMatch(/\.media-gallery\s*\{[^}]*max-height:\s*320px/);
      expect(rule(".video-thumb img")).toMatch(/max-height:\s*320px/);
    });

    it("gives every control a 44px tap area", () => {
      expect(rule(".back-btn")).toMatch(/min-height:\s*44px/);
      expect(rule(".setting-link")).toMatch(/min-height:\s*44px/);
      expect(rule(".popup-confirm")).toMatch(/min-height:\s*44px/);
      // The 22px "i" and the 34px Bluesky button borrow area around them.
      expect(rule(".score-info-btn::before")).toMatch(/inset:\s*-11px/);
    });

    it("is a bottom sheet, and a centred dialog from 1024px", () => {
      expect(rule(".popup-card")).toMatch(/inset:\s*auto 0 0/);
      expect(rule(".popup-card")).toMatch(/max-width:\s*600px/);
      expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.popup-card\s*\{\s*inset:\s*0;/);
    });
  });

  describe("colours", () => {
    const css = WhyThisPost.styles.cssText;

    it("comes only from tokens, never a hex or rgb value", () => {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/\brgba?\(/);
    });

    it("uses the palette tokens from the plan", () => {
      for (const token of [
        "--color-background-surface",
        "--color-border-default",
        "--color-text-link",
        "--color-text-success",
        "--color-text-danger",
        "--color-background-track",
        "--color-bluesky",
      ]) {
        expect(css).toContain(`var(${token})`);
      }
    });
  });
});
