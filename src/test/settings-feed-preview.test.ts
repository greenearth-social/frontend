import { describe, expect, it, vi } from "vitest";
import type { FeedItemView } from "../models/feed-debug-snapshot";
import {
  previewPageTransition,
  movementChip,
  PREVIEW_ANIMATION_TIMINGS,
  revealCascadeDelay,
  SettingsFeedPreview,
} from "../components/settings-feed-preview";
import { countedMediaLabels } from "../utils/media-labels";

function item(atUri: string): FeedItemView {
  return {
    atUri,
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
    generators: [{ name: "two_tower", score: 1 }],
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

function mockReducedMotion(matches: boolean) {
  return vi.spyOn(window, "matchMedia").mockReturnValue({
    matches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
}

// Cards stacked in DOM order, 100px each, so a card that changes place slides.
function stackCards() {
  return vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      let top = 0;
      for (let at = this.previousElementSibling; at; at = at.previousElementSibling) top += 100;
      return { top, bottom: top + 100, height: 100 } as DOMRect;
    });
}

describe("settings feed movement chip", () => {
  it("uses single chevrons while retaining the movement distance", () => {
    expect(movementChip({ kind: "down", delta: 1 })).toEqual({
      kind: "down",
      icon: "arrow-down",
      text: "1",
      label: "Moved down 1 position",
    });
    expect(movementChip({ kind: "up", delta: 3 })).toEqual({
      kind: "up",
      icon: "arrow-up",
      text: "3",
      label: "Moved up 3 positions",
    });
  });

  it("uses a seedling and the word New for additions", () => {
    expect(movementChip({ kind: "new", delta: null })).toEqual({
      kind: "new",
      icon: "seedling",
      text: "New",
      label: "New post",
    });
  });

  it("has no chip for a post that did not move or has no movement", () => {
    expect(movementChip({ kind: "none", delta: 0 })).toBeNull();
    expect(movementChip(undefined)).toBeNull();
  });
});

describe("settings feed chips against the opening feed", () => {
  it("shows no chip on a post that kept its place", async () => {
    const element = document.createElement("settings-feed-preview");
    const before = ["a", "b", "c"].map(item);
    element.baselineItems = before;
    element.items = ["a", "c", "b"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;

    const cards = [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".card") ?? [])];
    expect(cards.map((card) => card.querySelector(".movement") !== null)).toEqual([
      false,
      true,
      true,
    ]);
    expect(cards[0]?.querySelector(".why-btn")).not.toBeNull();
    expect(element.shadowRoot?.querySelector(".movement.unchanged")).toBeNull();
    element.remove();
  });

  it("shows no chips at all when the baseline is empty", async () => {
    const element = document.createElement("settings-feed-preview");
    element.items = ["a", "b", "c"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
    expect(element.shadowRoot?.querySelectorAll(".why-btn")).toHaveLength(3);

    const matchMedia = mockReducedMotion(true);
    try {
      await element.animateTo(["c", "a", "b"].map(item));
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
      expect(element.shadowRoot?.querySelectorAll(".why-btn")).toHaveLength(3);
    } finally {
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("compares every preview with the opening feed, not with the previous preview", async () => {
    const matchMedia = mockReducedMotion(true);
    const opening = ["a", "b", "c", "d"].map(item);
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = opening;
    element.items = opening;
    document.body.appendChild(element);
    await element.updateComplete;
    const chips = () =>
      [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".card") ?? [])].map((card) => [
        card.dataset.uri,
        card.querySelector(".movement")?.getAttribute("aria-label") ?? null,
      ]);

    try {
      expect(chips().every(([, chip]) => chip === null)).toBe(true);

      await element.animateTo(["b", "a", "c", "d"].map(item));
      await element.updateComplete;
      expect(chips()).toEqual([
        ["b", "Moved up 1 position"],
        ["a", "Moved down 1 position"],
        ["c", null],
        ["d", null],
      ]);

      // The second preview puts "a" back in first place. Against the first
      // preview "a" would show as moved up; against the opening it did not move.
      await element.animateTo(["a", "c", "b", "x"].map(item));
      await element.updateComplete;
      expect(chips()).toEqual([
        ["a", null],
        ["c", "Moved up 1 position"],
        ["b", "Moved down 1 position"],
        ["x", "New post"],
      ]);
    } finally {
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("shows chips only once the run has finished", async () => {
    vi.useFakeTimers();
    const matchMedia = mockReducedMotion(false);
    const originalAnimate = HTMLElement.prototype.animate;
    const moves: Array<() => void> = [];
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: vi.fn(() => ({ finished: new Promise<void>((resolve) => moves.push(resolve)) })),
    });
    const opening = ["a", "b", "c"].map(item);
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = opening;
    element.items = opening;
    document.body.appendChild(element);
    await element.updateComplete;
    const rects = stackCards();

    try {
      const finished = element.animateTo(["c", "a", "b"].map(item));
      await vi.advanceTimersByTimeAsync(0);
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("move");
      expect(moves.length).toBeGreaterThan(0);
      expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
      moves.splice(0).forEach((resolve) => {
        resolve();
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-in");
      expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
      await vi.runAllTimersAsync();
      await finished;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".movement.up")).not.toBeNull();
    } finally {
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      matchMedia.mockRestore();
      rects.mockRestore();
      element.remove();
      vi.useRealTimers();
    }
  });
});

describe("settings feed Why? button", () => {
  it("emits open-why with the post's uri, and does not open the post", async () => {
    const linked = item("at://did:plc:author/app.bsky.feed.post/one");
    linked.postUrl = "https://bsky.app/profile/did:plc:author/post/one";
    const other = item("at://did:plc:author/app.bsky.feed.post/two");
    const element = await render(linked, other);
    const heard: string[] = [];
    element.addEventListener("open-why", (event) => {
      heard.push((event as CustomEvent<{ uri: string }>).detail.uri);
    });

    const buttons = element.shadowRoot?.querySelectorAll<HTMLButtonElement>(".why-btn");
    buttons?.[1]?.click();
    buttons?.[0]?.click();

    expect(heard).toEqual([other.atUri, linked.atUri]);
    expect(buttons?.[0]?.textContent.replace(/\s+/g, " ").trim()).toBe("Why? ›");
    expect(buttons?.[0]?.getAttribute("aria-label")).toMatch(/^Why\?/);
    element.remove();
  });

  it("sits in one pill with the chip, as the last thing in the action row", async () => {
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = ["a", "b"].map(item);
    element.items = ["b", "a"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;

    const row = element.shadowRoot?.querySelector(".engagement");
    const pill = row?.lastElementChild;
    expect(pill?.classList).toContain("rank-pill");
    expect([...(pill?.children ?? [])].map((child) => child.tagName.toLowerCase())).toEqual([
      "span",
      "span",
      "button",
    ]);
    expect(pill?.querySelector(".movement")).not.toBeNull();
    element.remove();
  });

  it("is not nested inside a link and keeps a 44px tap area", async () => {
    const post = item("post");
    post.postUrl = "https://bsky.app/profile/did:plc:author/post/post-1";
    const element = await render(post);

    expect(element.shadowRoot?.querySelector("a button, a .why-btn")).toBeNull();
    expect(SettingsFeedPreview.styles.cssText).toMatch(
      /\.why-btn::after\s*\{[^}]*inset:\s*-0\.875rem -0\.5rem/,
    );
    element.remove();
  });
});

describe("settings feed content badges", () => {
  it("uses the exact counted media labels shared with WAIST", () => {
    const mediaItem = item("media");
    mediaItem.mediaLabels = ["image", "image", "video", "link"];
    mediaItem.imageUrls = ["one.jpg", "two.jpg"];
    mediaItem.videoUrl = "video.mp4";
    mediaItem.linkCard = {
      url: "https://example.com",
      title: "Link",
      description: "",
      imageUrl: "",
    };

    expect(countedMediaLabels(mediaItem)).toEqual(["2 images", "1 video", "1 link"]);
    expect(countedMediaLabels(item("text"))).toEqual([]);
  });

  it("shows no source tag and no media label pills", async () => {
    const mediaItem = item("media-card");
    mediaItem.mediaLabels = ["image"];
    mediaItem.imageUrls = ["one.jpg"];
    const partial = item("partial-card");
    partial.isPartial = true;
    const element = await render(mediaItem, partial);

    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(2);
    expect(element.shadowRoot?.querySelector(".source-pill, .candidate-pill")).toBeNull();
    expect(element.shadowRoot?.textContent).not.toContain("Author/Topic");
    expect(element.shadowRoot?.querySelector(".content-pill, .content-row")).toBeNull();
    expect(element.shadowRoot?.textContent).not.toContain("1 image");
    expect(SettingsFeedPreview.styles.cssText).toContain(
      "border: 1px solid var(--color-bluesky-pill-border)",
    );
    expect(SettingsFeedPreview.styles.cssText).toContain("background: var(--color-bluesky-pill)");
    expect(SettingsFeedPreview.styles.cssText).not.toContain("--source-border");
    expect(SettingsFeedPreview.styles.cssText).not.toContain("--source-color");
    expect(SettingsFeedPreview.styles.cssText).not.toContain("max-height: 8rem");
    element.remove();
  });
});

async function render(
  ...items: FeedItemView[]
): Promise<HTMLElementTagNameMap["settings-feed-preview"]> {
  const element = document.createElement("settings-feed-preview");
  element.items = items;
  document.body.appendChild(element);
  await element.updateComplete;
  return element;
}

describe("settings feed with no posts", () => {
  const text = (element: HTMLElementTagNameMap["settings-feed-preview"]): string =>
    element.shadowRoot?.textContent.trim() ?? "";

  it("says there are no posts when there is no error", async () => {
    const element = await render();

    expect(text(element)).toBe("No posts are available for this feed yet.");
    element.remove();
  });

  it("shows no text and announces nothing while there is an error", async () => {
    const element = await render();
    element.error = "preview unavailable";
    await element.updateComplete;

    expect(text(element)).toBe("");
    expect(element.shadowRoot?.querySelector('[role="alert"]')).toBeNull();
    element.remove();
  });

  it("still shows the loading text during a load, error or not", async () => {
    const element = await render();
    element.error = "preview unavailable";
    element.loading = true;
    await element.updateComplete;

    expect(text(element)).toBe("Loading your current feed…");
    element.remove();
  });

  it("keeps the posts it has while there is an error", async () => {
    const element = await render(item("post"));
    element.error = "preview unavailable";
    await element.updateComplete;

    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(1);
    element.remove();
  });
});

describe("settings feed post card", () => {
  it("shows the avatar, name, handle and post age", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-02T16:00:00Z"));
    const post = item("post");
    post.avatarUrl = "avatar.jpg";
    post.createdAt = "2026-08-02T12:00:00Z";

    try {
      const element = await render(post);
      const root = element.shadowRoot;

      expect(root?.querySelector("img.avatar")?.getAttribute("src")).toBe("avatar.jpg");
      expect(root?.querySelector(".author")?.textContent).toBe("Author");
      expect(root?.querySelector(".handle")?.textContent).toBe("@author.test");
      expect(root?.querySelector(".post-time")?.textContent).toBe("4h");
      expect(root?.querySelector(".post-time")?.getAttribute("datetime")).toBe(post.createdAt);
      element.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows an initial when there is no avatar, skipping a handle's at sign", async () => {
    const post = item("post");
    post.displayName = "";
    const element = await render(post);

    expect(element.shadowRoot?.querySelector("img.avatar")).toBeNull();
    expect(element.shadowRoot?.querySelector(".avatar-placeholder")?.textContent).toBe("A");
    expect(element.shadowRoot?.querySelector(".author")?.textContent).toBe("@author.test");
    element.remove();
  });

  it("shows the full post text", async () => {
    const post = item("post");
    post.content = `First line\n\n${"A long sentence that used to be cut off. ".repeat(20)}End.`;
    const element = await render(post);

    expect(element.shadowRoot?.querySelector(".post-text")?.textContent).toBe(post.content);
    element.remove();
  });

  it("shows images without nesting links in the card link, with a fallback", async () => {
    const post = item("post");
    post.postUrl = "https://bsky.app/profile/did:plc:author/post/post-1";
    post.imageUrls = ["one.jpg", "two.jpg"];
    const element = await render(post);
    const root = element.shadowRoot;

    expect(root?.querySelectorAll(".card .post-image")).toHaveLength(2);
    expect(root?.querySelectorAll(".card a")).toHaveLength(1);
    expect(root?.querySelector(".card-link")?.children).toHaveLength(0);

    root?.querySelector(".post-image")?.dispatchEvent(new Event("error"));
    await element.updateComplete;

    expect(root?.querySelector(".image-unavailable")?.textContent).toContain("Image unavailable");
    expect(root?.querySelectorAll(".post-image")).toHaveLength(1);
    element.remove();
  });

  it("shows a link card with image, title and site instead of a gallery", async () => {
    const post = item("post");
    post.imageUrls = ["card.jpg"];
    post.linkCard = {
      url: "https://www.example.com/article",
      title: "Article title",
      description: "About",
      imageUrl: "card.jpg",
    };
    const element = await render(post);
    const root = element.shadowRoot;

    expect(root?.querySelector(".media-gallery")).toBeNull();
    expect(root?.querySelector(".link-image img")?.getAttribute("src")).toBe("card.jpg");
    expect(root?.querySelector(".link-title")?.textContent).toBe("Article title");
    expect(root?.querySelector(".link-site")?.textContent).toBe("example.com");

    root?.querySelector(".link-image img")?.dispatchEvent(new Event("error"));
    await element.updateComplete;

    expect(root?.querySelector(".link-image")?.textContent).toContain("Image unavailable");
    element.remove();
  });

  it("leaves the image out of a link card without one and names the site as title", async () => {
    const post = item("post");
    post.linkCard = { url: "https://example.com/a", title: "", description: "", imageUrl: "" };
    const element = await render(post);

    expect(element.shadowRoot?.querySelector(".link-image")).toBeNull();
    expect(element.shadowRoot?.querySelector(".link-title")?.textContent).toBe("example.com");
    expect(element.shadowRoot?.querySelector(".link-site")).toBeNull();
    element.remove();
  });

  it("shows a video's thumbnail under the Watch on Bluesky label, with no player", async () => {
    const post = item("post");
    post.videoUrl = "video.m3u8";
    post.videoThumbnailUrl = "thumbnail.jpg";
    const element = await render(post);
    const root = element.shadowRoot;

    expect(root?.querySelector(".video-thumbnail")?.getAttribute("src")).toBe("thumbnail.jpg");
    expect(root?.querySelector(".video-label")?.textContent).toBe("Watch on Bluesky");
    expect(root?.querySelector("video, iframe, .video-box button, .video-box wa-icon")).toBeNull();

    root?.querySelector(".video-thumbnail")?.dispatchEvent(new Event("error"));
    await element.updateComplete;

    expect(root?.querySelector(".video-thumbnail")).toBeNull();
    expect(root?.querySelector(".video-label")?.textContent).toBe("Watch on Bluesky");
    element.remove();
  });

  it("shows a plain labelled box for a video without a thumbnail", async () => {
    const post = item("post");
    post.videoUrl = "video.m3u8";
    const element = await render(post);
    const root = element.shadowRoot;

    expect(root?.querySelector(".video-box img")).toBeNull();
    expect(root?.querySelector(".video-label")?.textContent).toBe("Watch on Bluesky");
    expect(root?.querySelector("video, iframe, .video-box button, .video-box wa-icon")).toBeNull();
    element.remove();
  });

  it("puts the counts and the Why? pill in one row", async () => {
    const post = item("post");
    post.replyCount = 1;
    post.repostCount = 12;
    post.likeCount = 1234;
    const element = await render(post);
    const row = element.shadowRoot?.querySelector(".engagement");

    expect(
      [...(row?.querySelectorAll(".count") ?? [])].map((count) => [
        count.getAttribute("aria-label"),
        count.textContent.trim(),
      ]),
    ).toEqual([
      ["1 reply", "1"],
      ["12 reposts", "12"],
      ["1234 likes", "1.2K"],
    ]);
    expect(row?.lastElementChild?.classList).toContain("rank-pill");
    element.remove();
  });

  it("keeps the fallback text for partial posts and shows no post details", async () => {
    const post = item("partial");
    post.isPartial = true;
    post.imageUrls = ["one.jpg"];
    const element = await render(post);
    const root = element.shadowRoot;

    expect(root?.querySelector(".author")?.textContent).toBe("Post details unavailable");
    expect(root?.querySelector(".post-text")?.textContent).toBe(
      "Ranked by MySky. Full post details are temporarily unavailable.",
    );
    expect(root?.querySelector(".avatar, .avatar-placeholder, .handle")).toBeNull();
    expect(root?.querySelector(".media-gallery, .count")).toBeNull();
    expect(root?.querySelector(".engagement .why-btn")).not.toBeNull();
    element.remove();
  });
});

describe("settings feed movement presentation", () => {
  it("settles in under 2 seconds and has no reduced-motion timing", () => {
    expect(PREVIEW_ANIMATION_TIMINGS).toEqual({
      fadeOut: 260,
      move: 700,
      fadeIn: 260,
      fadeInStagger: 120,
    });
    expect(SettingsFeedPreview.styles.cssText).not.toContain("80ms");
    expect(SettingsFeedPreview.styles.cssText).toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\.card\s*\{\s*transition:\s*none/,
    );
    expect(SettingsFeedPreview.styles.cssText).toContain("opacity 260ms ease");
    expect(SettingsFeedPreview.styles.cssText).toContain("animation: bones-in 260ms ease both");
    expect(SettingsFeedPreview.styles.cssText).toContain("animation: bones-out 260ms ease both");
    expect(SettingsFeedPreview.styles.cssText).toContain(
      "animation: bone-shimmer 1300ms linear infinite",
    );
    expect(SettingsFeedPreview.styles.cssText).toContain(
      "animation-delay: var(--reveal-delay, 0ms)",
    );
  });

  it("starts the new posts top to bottom, the last one 120ms after the first", () => {
    expect([0, 1, 2, 3].map((index) => revealCascadeDelay(index, 4))).toEqual([0, 40, 80, 120]);
    expect(revealCascadeDelay(19, 20)).toBe(120);
    expect(revealCascadeDelay(0, 1)).toBe(0);
  });

  it("fades departures, moves survivors once to their final slots, then reveals additions", async () => {
    vi.useFakeTimers();
    const animationResolvers: Array<() => void> = [];
    const originalAnimate = HTMLElement.prototype.animate;
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: vi.fn(() => ({
        finished: new Promise<void>((resolve) => animationResolvers.push(resolve)),
      })),
    });
    const element = document.createElement("settings-feed-preview");
    element.items = ["a", "b", "c"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;
    const rects = stackCards();

    try {
      const finished = element.animateTo(["c", "b", "new"].map(item));
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-out");
      expect(element.shadowRoot?.querySelectorAll(".fade-out .card.removed")).toHaveLength(1);
      expect(element.shadowRoot?.querySelectorAll(".fade-out .card:not(.removed)")).toHaveLength(2);

      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeOut);
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("move");
      expect(element.shadowRoot?.querySelectorAll(".move .card")).toHaveLength(3);
      expect(element.shadowRoot?.querySelectorAll(".move .card.new")).toHaveLength(1);
      expect(
        [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".move .card") ?? [])].map(
          (card) => card.dataset.uri,
        ),
      ).toEqual(["c", "b", "new"]);
      expect(HTMLElement.prototype.animate).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({
          duration: PREVIEW_ANIMATION_TIMINGS.move,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        }),
      );

      animationResolvers.splice(0).forEach((resolve) => {
        resolve();
      });
      for (let index = 0; index < 4; index++) await Promise.resolve();
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-in");

      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeIn);
      await finished;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("idle");
    } finally {
      rects.mockRestore();
      element.remove();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      vi.useRealTimers();
    }
  });

  it.each([
    ["given the list on screen", true],
    ["without it", false],
  ])("starts a pure reorder moving without any delay, %s", async (_name, passesShownList) => {
    vi.useFakeTimers();
    const originalAnimate = HTMLElement.prototype.animate;
    const animate = vi.fn(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: animate,
    });
    const shown = ["a", "b", "c"].map(item);
    const element = document.createElement("settings-feed-preview");
    element.items = shown;
    document.body.appendChild(element);
    await element.updateComplete;
    const rects = stackCards();

    try {
      const finished = element.animateTo(
        ["c", "a", "b"].map(item),
        passesShownList ? shown : undefined,
      );
      // No time passes: only pending renders and promises run.
      await vi.advanceTimersByTimeAsync(0);

      expect(animate).toHaveBeenCalledTimes(3);
      expect(element.shadowRoot?.querySelector(".card.removed")).toBeNull();

      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeIn);
      await finished;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("idle");
    } finally {
      rects.mockRestore();
      element.remove();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      vi.useRealTimers();
    }
  });

  it("fades departures out for the full time before anything moves", async () => {
    vi.useFakeTimers();
    const originalAnimate = HTMLElement.prototype.animate;
    const animate = vi.fn(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: animate,
    });
    const element = document.createElement("settings-feed-preview");
    element.items = ["a", "b", "c", "d"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;
    const fullFade = PREVIEW_ANIMATION_TIMINGS.fadeOut;
    const rects = stackCards();

    try {
      const finished = element.animateTo(["d", "c"].map(item));
      await vi.advanceTimersByTimeAsync(fullFade - 1);

      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-out");
      expect(element.shadowRoot?.querySelectorAll(".card.removed")).toHaveLength(2);
      expect(animate).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      // The two posts that stay, and the two skeletons going to the end.
      expect(animate).toHaveBeenCalledTimes(4);

      await vi.runAllTimersAsync();
      await finished;
    } finally {
      rects.mockRestore();
      element.remove();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      vi.useRealTimers();
    }
  });

  it("skips movement when surviving posts already occupy their final slots", async () => {
    vi.useFakeTimers();
    const originalAnimate = HTMLElement.prototype.animate;
    const animate = vi.fn(() => ({ finished: Promise.resolve() }));
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: animate,
    });
    const element = document.createElement("settings-feed-preview");
    element.items = ["a", "b", "c"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;

    try {
      const finished = element.animateTo(["a", "b", "new"].map(item));
      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeOut);
      await element.updateComplete;

      expect(animate).not.toHaveBeenCalled();
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-in");

      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeIn);
      await finished;
    } finally {
      element.remove();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      vi.useRealTimers();
    }
  });

  it("settles the visible order before exposing final movement badges", async () => {
    vi.useFakeTimers();
    const before = Array.from({ length: 20 }, (_, index) => item(`post-${String(index + 1)}`));
    const displacedTop = before[0];
    const finalPost = before[19];
    if (!displacedTop || !finalPost) throw new Error("Expected a complete preview page");
    const after = [...before.slice(1, 19), displacedTop, finalPost];
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    const originalAnimate = HTMLElement.prototype.animate;
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: vi.fn(() => ({ finished: Promise.resolve() })),
    });
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = before;
    element.items = before;
    document.body.appendChild(element);
    await element.updateComplete;

    try {
      const finished = element.animateTo(after);
      await vi.runAllTimersAsync();
      await finished;
      await element.updateComplete;

      const firstCard = element.shadowRoot?.querySelector<HTMLElement>(".card");
      expect(firstCard?.dataset.uri).toBe("post-2");
      expect(firstCard?.querySelector(".movement")?.classList).toContain("up");
      expect(firstCard?.querySelector(".movement")?.getAttribute("aria-label")).toBe(
        "Moved up 1 position",
      );
      expect(firstCard?.querySelector(".movement")?.classList).not.toContain("down");
    } finally {
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      matchMedia.mockRestore();
      element.remove();
      vi.useRealTimers();
    }
  });

  it("shows no chips for an incoming feed that is its own baseline", async () => {
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = ["feed-a-1", "feed-a-2"].map(item);
    element.items = element.baselineItems;
    document.body.appendChild(element);
    await element.updateComplete;

    element.items = [];
    await element.updateComplete;
    element.baselineItems = ["feed-b-1", "feed-b-2"].map(item);
    element.items = element.baselineItems;
    await element.updateComplete;

    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(2);
    expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
    element.remove();
  });

  it("uses outcome colors and drops the chips when the opening feed is shown again", async () => {
    const before = ["a", "b", "c"].map(item);
    const after = ["c", "a", "new"].map(item);
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = before;
    element.items = before;
    document.body.appendChild(element);
    await element.updateComplete;

    element.items = after;
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".movement.up")).not.toBeNull();
    expect(element.shadowRoot?.querySelector(".movement.new")?.getAttribute("aria-label")).toBe(
      "New post",
    );

    element.settleAsOrigin(before);
    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(3);
    expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
    expect(SettingsFeedPreview.styles.cssText).toContain("var(--color-text-link)");
    expect(SettingsFeedPreview.styles.cssText).toContain("var(--color-text-danger)");
    expect(SettingsFeedPreview.styles.cssText).toContain("var(--color-text-success)");
    expect(SettingsFeedPreview.styles.cssText).not.toMatch(/var\(--bluesky-[a-z-]+,/);
    element.remove();
  });

  it("opens the original Bluesky post from anywhere on a preview card", async () => {
    const linkedItem = item("at://did:plc:author/app.bsky.feed.post/post-1");
    linkedItem.postUrl = "https://bsky.app/profile/did:plc:author/post/post-1";
    const element = document.createElement("settings-feed-preview");
    element.items = [linkedItem];
    document.body.appendChild(element);
    await element.updateComplete;

    const card = element.shadowRoot?.querySelector<HTMLElement>(".card.linked");
    const link = card?.querySelector<HTMLAnchorElement>("a.card-link");
    expect(link?.parentElement).toBe(card);
    expect(link?.href).toBe("https://bsky.app/profile/did:plc:author/post/post-1");
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noopener noreferrer");
    expect(link?.getAttribute("aria-label")).toBe("Open post by Author in Bluesky");
    expect(card?.textContent).toContain("Post");
    // The link is stretched over the whole card; the Why? pill stays above it.
    expect(SettingsFeedPreview.styles.cssText).toMatch(
      /\.card-link\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0/,
    );
    expect(SettingsFeedPreview.styles.cssText).toMatch(/\.rank-pill\s*\{[^}]*z-index:\s*1/);
    // The red "↓ n" chip is 4.60:1 on this pill and 4.17:1 on the old chip background.
    // Other rules use these tokens too, so the check is tied to the .rank-pill rule.
    const pillRule = /\.rank-pill\s*\{([^}]*)\}/.exec(SettingsFeedPreview.styles.cssText)?.[1] ?? "";
    expect(pillRule).toMatch(/background:\s*var\(--color-bluesky-pill\);/);
    expect(pillRule).toMatch(/border:\s*1px solid var\(--color-bluesky-pill-border\);/);
    element.remove();
  });

  it("classifies page-boundary survivors separately from removals and new posts", () => {
    const before = Array.from({ length: 30 }, (_, index) => item(`post-${String(index + 1)}`));
    const after = [
      item("brand-new"),
      ...before.slice(20, 22),
      ...before.slice(1, 18),
      ...before.slice(18, 20),
      ...before.slice(22),
    ];

    expect(previewPageTransition(before, after)).toEqual({
      removed: ["post-1"],
      leavingPage: ["post-19", "post-20"],
      enteringPage: ["post-21", "post-22"],
      added: ["brand-new"],
    });
  });

  it("limits transitions to the currently visible preview page", () => {
    const before = Array.from({ length: 40 }, (_, index) => item(`post-${String(index + 1)}`));
    const after = [
      ...before.slice(0, 19),
      item("first-page-new"),
      ...before.slice(20, 39),
      item("second-page-new"),
    ];

    expect(previewPageTransition(before, after, 2)).toEqual({
      removed: ["post-40"],
      leavingPage: [],
      enteringPage: [],
      added: ["second-page-new"],
    });
  });

  it("stays on the page when a new preview replaces a later page", async () => {
    const before = Array.from({ length: 40 }, (_, index) => item(`post-${String(index + 1)}`));
    const after = [item("off-page-new"), ...before.slice(1)];
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    const element = document.createElement("settings-feed-preview");
    element.items = before;
    document.body.appendChild(element);
    await element.updateComplete;
    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-label="Next preview page"]')
      ?.click();
    await element.updateComplete;
    const animation = vi.spyOn(element, "animate").mockReturnValue({
      finished: Promise.resolve(),
    } as unknown as Animation);

    try {
      await element.animateTo(after);
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector(".pagination")?.textContent).toContain(
        "Page 2 of 2",
      );
      expect(element.shadowRoot?.querySelector<HTMLElement>(".card")?.dataset.uri).toBe("post-21");
    } finally {
      animation.mockRestore();
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("makes no animate() call and swaps the order in one render with reduced motion", async () => {
    const matchMedia = mockReducedMotion(true);
    const animate = vi.fn(() => ({ finished: Promise.resolve() }));
    const originalAnimate = HTMLElement.prototype.animate;
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: animate,
    });
    const elementAnimate = vi.fn(() => ({ finished: Promise.resolve() }));
    const before = ["a", "b", "c", "d"].map(item);
    const element = document.createElement("settings-feed-preview");
    Object.defineProperty(element, "animate", { configurable: true, value: elementAnimate });
    element.baselineItems = before;
    element.items = before;
    document.body.appendChild(element);
    await element.updateComplete;
    const classes = new Set<string>();
    const observer = new MutationObserver(() => {
      classes.add(element.shadowRoot?.querySelector(".feed")?.className ?? "");
    });
    const feed = element.shadowRoot?.querySelector(".feed");
    if (feed) observer.observe(feed, { attributes: true, attributeFilter: ["class"] });

    try {
      // "d" leaves and "new" arrives, so full motion would fade, slide and reveal.
      await element.animateTo(["c", "a", "b", "new"].map(item));
      await element.updateComplete;

      expect(animate).not.toHaveBeenCalled();
      expect(elementAnimate).not.toHaveBeenCalled();
      expect([...classes].filter((name) => /fade|move/.test(name))).toEqual([]);
      expect(element.shadowRoot?.querySelector(".feed")?.className.trim()).toBe("feed idle");
      expect(
        [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".card") ?? [])].map(
          (card) => card.dataset.uri,
        ),
      ).toEqual(["c", "a", "b", "new"]);
      expect(
        element.shadowRoot?.querySelector(".card.removed, .card.new, .bones, .place"),
      ).toBeNull();
    } finally {
      observer.disconnect();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: originalAnimate,
      });
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("keeps a newer feed baseline when it arrives after a reduced-motion preview", async () => {
    const matchMedia = mockReducedMotion(true);
    const element = document.createElement("settings-feed-preview");
    element.baselineItems = [item("feed-a-baseline")];
    element.items = element.baselineItems;
    document.body.appendChild(element);
    await element.updateComplete;

    try {
      await element.animateTo([item("feed-a-preview")]);
      element.baselineItems = [item("feed-b-baseline")];
      element.items = element.baselineItems;
      await element.updateComplete;

      expect(element.shadowRoot?.querySelector<HTMLElement>(".card")?.dataset.uri).toBe(
        "feed-b-baseline",
      );
      expect(element.shadowRoot?.querySelector(".movement")).toBeNull();
    } finally {
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("keeps a newer feed baseline during a full-motion fade phase", async () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    const element = document.createElement("settings-feed-preview");
    element.items = [item("feed-a-1"), item("feed-a-2")];
    document.body.appendChild(element);
    await element.updateComplete;

    try {
      const pending = element.animateTo([item("feed-a-preview")]);
      await element.updateComplete;
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-out");

      element.items = [item("feed-b-1"), item("feed-b-2")];
      await element.updateComplete;
      await vi.runAllTimersAsync();
      await pending;

      expect(
        [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".card") ?? [])].map(
          (card) => card.dataset.uri,
        ),
      ).toEqual(["feed-b-1", "feed-b-2"]);
      expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("idle");
    } finally {
      matchMedia.mockRestore();
      element.remove();
      vi.useRealTimers();
    }
  });

  it("animates away the visible page when the next slate has fewer pages", async () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    const element = document.createElement("settings-feed-preview");
    element.items = Array.from({ length: 45 }, (_, index) => item(`old-${String(index + 1)}`));
    document.body.appendChild(element);
    await element.updateComplete;
    const nextPage = element.shadowRoot?.querySelector<HTMLButtonElement>(
      'button[aria-label="Next preview page"]',
    );
    nextPage?.click();
    await element.updateComplete;
    nextPage?.click();
    await element.updateComplete;

    try {
      const pending = element.animateTo(
        Array.from({ length: 10 }, (_, index) => item(`new-${String(index + 1)}`)),
      );
      await element.updateComplete;

      expect(element.shadowRoot?.querySelectorAll(".card.removed")).toHaveLength(5);
      expect(
        [...(element.shadowRoot?.querySelectorAll<HTMLElement>(".card.removed") ?? [])].map(
          (card) => card.dataset.uri,
        ),
      ).toEqual(["old-41", "old-42", "old-43", "old-44", "old-45"]);

      await vi.runAllTimersAsync();
      await pending;
      await element.updateComplete;
      expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(10);
      expect(element.shadowRoot?.querySelector<HTMLElement>(".card")?.dataset.uri).toBe("new-1");
    } finally {
      matchMedia.mockRestore();
      element.remove();
      vi.useRealTimers();
    }
  });

  describe("keeping the person's place", () => {
    const posts = (count: number, prefix = "post") =>
      Array.from({ length: count }, (_, index) => item(`${prefix}-${String(index + 1)}`));

    async function mountList(items: FeedItemView[]) {
      const element = document.createElement("settings-feed-preview");
      element.items = items;
      document.body.appendChild(element);
      await element.updateComplete;
      return element;
    }
    const uris = (element: SettingsFeedPreview, selector = ".card") =>
      [...(element.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [])].map(
        (card) => card.dataset.uri,
      );
    const pageLabel = (element: SettingsFeedPreview) =>
      element.shadowRoot?.querySelector(".pagination span")?.textContent;
    const pageButton = (element: SettingsFeedPreview, which: "Previous" | "Next") => {
      const found = element.shadowRoot?.querySelector<HTMLButtonElement>(
        `button[aria-label="${which} preview page"]`,
      );
      if (!found) throw new Error("No page button");
      return found;
    };
    async function goToPage(element: SettingsFeedPreview, page: number) {
      for (let at = 1; at < page; at++) {
        pageButton(element, "Next").click();
        await element.updateComplete;
      }
    }
    const whyButton = (element: SettingsFeedPreview, uri: string) => {
      const found = element.shadowRoot?.querySelector<HTMLButtonElement>(
        `[data-uri="${uri}"] .why-btn`,
      );
      if (!found) throw new Error(`No Why? button for ${uri}`);
      return found;
    };
    const focusedPost = (element: SettingsFeedPreview) =>
      element.shadowRoot?.activeElement?.closest<HTMLElement>("[data-uri]")?.dataset.uri;

    // Cards stacked in DOM order, each as tall as `height` says.
    function layout(height: (uri: string) => number, offset = 0) {
      return vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: HTMLElement) {
          const card = this.closest<HTMLElement>("[data-uri]");
          let top = offset;
          for (let at = card?.previousElementSibling; at; at = at.previousElementSibling) {
            top += height((at as HTMLElement).dataset.uri ?? "");
          }
          const size = height(card?.dataset.uri ?? "");
          // The list starts at the left edge; its cards sit 12px inside it.
          const [left, width] = card ? [12, 300] : [0, 324];
          return { top, bottom: top + size, height: size, left, width } as DOMRect;
        });
    }

    // Runs `test` with full motion, recording which cards slide and from where.
    async function withMotion(
      test: (
        slides: () => [string | undefined, string][],
        heights: () => [string | undefined, string[]][],
        cancels: () => Animation["cancel"][],
      ) => Promise<void>,
      finished: () => Promise<void> = () => Promise.resolve(),
    ) {
      vi.useFakeTimers();
      const media = mockReducedMotion(false);
      const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
      const animate = vi.fn(function (this: HTMLElement, frames: Keyframe[]) {
        void frames;
        return { finished: finished(), cancel: vi.fn() } as unknown as Animation;
      });
      Object.defineProperty(HTMLElement.prototype, "animate", {
        configurable: true,
        value: animate,
      });
      try {
        await test(
          () =>
            animate.mock.calls.flatMap((call, index): [string | undefined, string][] => {
              const transform = call[0][0]?.transform;
              if (transform === undefined) return [];
              const element = animate.mock.contexts[index] as HTMLElement;
              return [[element.dataset.uri, String(transform)]];
            }),
          () =>
            animate.mock.calls.flatMap((call, index): [string | undefined, string[]][] => {
              if (call[0][0]?.height === undefined) return [];
              const bones = animate.mock.contexts[index] as HTMLElement;
              const uri = bones.closest<HTMLElement>("[data-uri]")?.dataset.uri;
              return [[uri, call[0].map((frame) => String(frame.height))]];
            }),
          () => animate.mock.results.map((result) => (result.value as Animation).cancel),
        );
      } finally {
        if (original) Object.defineProperty(HTMLElement.prototype, "animate", original);
        else delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
        media.mockRestore();
        vi.restoreAllMocks();
        vi.useRealTimers();
      }
    }
    async function move(element: SettingsFeedPreview, next: FeedItemView[]) {
      const pending = element.animateTo(next);
      await vi.runAllTimersAsync();
      await pending;
      await element.updateComplete;
    }

    // The rule of the component's CSS that starts with `selector`.
    const rule = (selector: string) => {
      const css = SettingsFeedPreview.styles.cssText;
      const at = css.indexOf(selector);
      return at === -1 ? "" : css.slice(at, css.indexOf("}", at));
    };
    // Moves to `next` and stops once the posts have started to slide.
    async function startMove(element: SettingsFeedPreview, next: FeedItemView[]) {
      const pending = element.animateTo(next);
      await vi.advanceTimersByTimeAsync(PREVIEW_ANIMATION_TIMINGS.fadeOut);
      await element.updateComplete;
      // Wrapped: an async function would wait for the movement itself.
      return { pending };
    }
    const card = (element: SettingsFeedPreview, uri: string) => {
      const found = element.shadowRoot?.querySelector<HTMLElement>(`.card[data-uri="${uri}"]`);
      if (!found) throw new Error(`No card for ${uri}`);
      return found;
    };

    it("turns every leaving post into a skeleton at once, where it is", async () => {
      await withMotion(async () => {
        const element = await mountList(["a", "b", "c"].map(item));
        const pending = element.animateTo(["x", "b", "y"].map(item));
        await element.updateComplete;

        expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-out");
        expect(uris(element)).toEqual(["a", "b", "c"]);
        expect(uris(element, ".card:has(> .bones)")).toEqual(["a", "c"]);
        expect(card(element, "a").querySelector(".bones")?.getAttribute("aria-hidden")).toBe(
          "true",
        );

        await vi.runAllTimersAsync();
        await pending;
        await element.updateComplete;
        expect(element.shadowRoot?.querySelector(".bones")).toBeNull();
        element.remove();
      });
    });

    it.each([
      ["tall to short", 300, 100],
      ["short to tall", 100, 300],
    ])(
      "changes only the skeleton's height, showing nothing else of the new post, %s",
      async (_name, from, to) => {
        // The slide is held open, to look at the list while it runs.
        const slides: Array<() => void> = [];
        const held = () => new Promise<void>((resolve) => slides.push(resolve));
        await withMotion(async (_slides, heights) => {
          layout((uri) => (uri === "old" ? from : uri === "new" ? to : 100));
          const element = await mountList(["old", "b"].map(item));

          const { pending } = await startMove(element, ["new", "b"].map(item));

          expect(heights()).toEqual([["new", [`${String(from)}px`, `${String(to)}px`]]]);
          const arrived = card(element, "new");
          expect(arrived.classList).toContain("new");
          expect(arrived.parentElement?.classList).toContain("move");
          expect(arrived.lastElementChild?.classList).toContain("bones");
          // Not clipped when taller than the card, and no border or background of
          // the card around it when shorter.
          expect(rule(".move .card.new.linked")).toContain("overflow: visible");
          expect(rule(".move .card.new.linked")).toContain("border-color: transparent");
          expect(rule(".move .card.new.linked")).toContain("background: transparent");
          expect(rule(".move .card.new > :not(.bones)")).toContain("opacity: 0");

          slides.forEach((resolve) => {
            resolve();
          });
          await vi.runAllTimersAsync();
          await pending;
          element.remove();
        }, held);
      },
    );

    it("pairs leaving and arriving posts top to bottom", async () => {
      await withMotion(async (slides) => {
        layout(() => 100);
        const element = await mountList(["a", "b", "c", "d"].map(item));

        const { pending } = await startMove(element, ["b", "x", "d", "y"].map(item));

        // "x" starts where "a" was, "y" where "c" was.
        expect(slides()).toEqual([
          ["b", "translateY(100px)"],
          ["x", "translateY(-100px)"],
          ["d", "translateY(100px)"],
          ["y", "translateY(-100px)"],
        ]);
        await vi.runAllTimersAsync();
        await pending;
        element.remove();
      });
    });

    it("gives the extra new posts a skeleton at their final place", async () => {
      await withMotion(async (slides) => {
        layout(() => 100);
        const element = await mountList(["a", "b"].map(item));

        const { pending } = await startMove(element, ["x", "b", "y"].map(item));

        expect(uris(element, ".card.new:has(> .bones)")).toEqual(["x", "y"]);
        expect(slides().map(([uri]) => uri)).toEqual([]);
        await vi.runAllTimersAsync();
        await pending;
        element.remove();
      });
    });

    it("sends the extra skeletons to the end, then takes them away", async () => {
      await withMotion(async (slides) => {
        layout(() => 100);
        const element = await mountList(["a", "b", "c", "d"].map(item));

        const { pending } = await startMove(element, ["x", "b"].map(item));

        expect(uris(element)).toEqual(["x", "b", "c", "d"]);
        expect(uris(element, ".card.removed:has(> .bones)")).toEqual(["c", "d"]);
        // "c" was third and is still third; "d" likewise.
        expect(slides()).toEqual([]);

        await vi.runAllTimersAsync();
        await pending;
        await element.updateComplete;
        expect(uris(element)).toEqual(["x", "b"]);
        expect(element.shadowRoot?.querySelector(".bones")).toBeNull();
        element.remove();
      });
    });

    it("cancels the slide and drops the skeletons when a newer list arrives", async () => {
      const running: Array<() => void> = [];
      const held = () => new Promise<void>((resolve) => running.push(resolve));
      await withMotion(async (slides, heights, cancels) => {
        layout((uri) => (uri === "a" ? 300 : 100));
        const element = await mountList(["a", "b", "c"].map(item));
        const { pending } = await startMove(element, ["x", "b"].map(item));

        const feed = element.shadowRoot?.querySelector(".feed");
        expect(feed?.classList).toContain("move");
        expect(slides().map(([uri]) => uri)).toEqual(["b", "c"]);
        expect(heights().map(([uri]) => uri)).toEqual(["x"]);

        element.items = ["n", "m"].map(item);
        await element.updateComplete;

        expect(cancels()).toHaveLength(3);
        for (const cancel of cancels()) expect(cancel).toHaveBeenCalledTimes(1);
        running.forEach((resolve) => {
          resolve();
        });
        await vi.runAllTimersAsync();
        await pending;

        expect(uris(element)).toEqual(["n", "m"]);
        expect(element.shadowRoot?.querySelector(".bones")).toBeNull();
        expect(element.shadowRoot?.querySelector(".feed")?.className.trim()).toBe("feed idle");
        element.remove();
      }, held);
    });

    const places = (element: SettingsFeedPreview) => [
      ...(element.shadowRoot?.querySelectorAll<HTMLElement>(".place") ?? []),
    ];
    const box = ({ style }: HTMLElement) => [style.top, style.left, style.width, style.height];

    it("keeps a still skeleton in each place of the new list until the posts land", async () => {
      const running: Array<() => void> = [];
      const held = () => new Promise<void>((resolve) => running.push(resolve));
      await withMotion(async () => {
        layout((uri) => (uri === "x" ? 300 : 100), 40);
        const element = await mountList(["a", "b", "c", "d"].map(item));

        // Two posts leave for one: the list ends up a card shorter.
        const { pending } = await startMove(element, ["b", "x", "a"].map(item));

        // Not for "d", which is on its way out at the end.
        expect(places(element).map(box)).toEqual([
          ["0px", "12px", "300px", "100px"],
          ["100px", "12px", "300px", "300px"],
          ["400px", "12px", "300px", "100px"],
        ]);
        for (const place of places(element)) {
          expect(place.getAttribute("aria-hidden")).toBe("true");
          expect(place.querySelector(".bones")).not.toBeNull();
          expect(place.dataset["uri"]).toBeUndefined();
        }
        expect(rule(".place {")).toContain("position: absolute");
        expect(rule(".place {")).toContain("z-index: -1");
        expect(rule(".place {")).toContain("pointer-events: none");

        running.forEach((resolve) => {
          resolve();
        });
        await vi.advanceTimersByTimeAsync(0);
        await element.updateComplete;
        expect(element.shadowRoot?.querySelector(".feed")?.classList).toContain("fade-in");
        expect(places(element)).toEqual([]);

        await vi.runAllTimersAsync();
        await pending;
        element.remove();
      }, held);
    });

    it.each([
      [
        "a newer list arrives",
        (element: SettingsFeedPreview) => {
          element.items = ["n"].map(item);
        },
      ],
      [
        "the movement is cut short",
        (element: SettingsFeedPreview) => {
          element.settleAsOrigin(["n"].map(item));
        },
      ],
    ])("takes the still skeletons away at once when %s", async (_name, stop) => {
      const running: Array<() => void> = [];
      const held = () => new Promise<void>((resolve) => running.push(resolve));
      await withMotion(async () => {
        layout(() => 100);
        const element = await mountList(["a", "b"].map(item));
        const { pending } = await startMove(element, ["b", "x"].map(item));
        expect(places(element)).toHaveLength(2);

        stop(element);
        await element.updateComplete;

        expect(places(element)).toEqual([]);
        running.forEach((resolve) => {
          resolve();
        });
        await vi.runAllTimersAsync();
        await pending;
        element.remove();
      }, held);
    });

    it("stays on the page and animates that page's posts", async () => {
      await withMotion(async () => {
        const before = posts(45);
        const element = await mountList(before);
        await goToPage(element, 2);
        const next = [...before];
        next[20] = item("arrival");
        const pending = element.animateTo(next);
        await element.updateComplete;

        expect(uris(element, ".card.removed")).toEqual(["post-21"]);
        await vi.runAllTimersAsync();
        await pending;
        await element.updateComplete;
        expect(pageLabel(element)).toBe("Page 2 of 3");
        expect(uris(element)[0]).toBe("arrival");
        element.remove();
      });
    });

    it("goes to the last page when the new list has fewer", async () => {
      await withMotion(async () => {
        const element = await mountList(posts(45));
        await goToPage(element, 3);

        await move(element, posts(25));

        expect(pageLabel(element)).toBe("Page 2 of 2");
        expect(uris(element)).toHaveLength(5);
        element.remove();
      });
    });

    it("slides a card whose position changed but not its rank", async () => {
      await withMotion(async (slides) => {
        layout((uri) => (uri === "a" ? 300 : 100));
        const element = await mountList(["a", "b", "c"].map(item));

        await move(element, ["d", "b", "c"].map(item));

        expect(slides()).toEqual([
          ["b", "translateY(200px)"],
          ["c", "translateY(200px)"],
        ]);
        element.remove();
      });
    });

    it("gives focus back to the same post's button after a reorder", async () => {
      const element = await mountList(["a", "b", "c"].map(item));
      whyButton(element, "b").focus();
      whyButton(element, "b").blur();

      element.items = ["c", "a", "b"].map(item);
      await element.updateComplete;

      expect(focusedPost(element)).toBe("b");
      element.remove();
    });

    it("gives the first visible Why? focus when the focused post left the page", async () => {
      // The first card is scrolled above what is shown.
      const rects = layout(() => 100, -100);
      const element = await mountList(["a", "b", "c"].map(item));
      whyButton(element, "c").focus();
      whyButton(element, "c").blur();

      element.items = ["a", "b"].map(item);
      await element.updateComplete;

      expect(focusedPost(element)).toBe("b");
      rects.mockRestore();
      element.remove();
    });

    it("gives a page button its focus back once it is enabled again", async () => {
      const element = await mountList(posts(45));
      pageButton(element, "Next").focus();
      pageButton(element, "Next").blur();

      element.loading = true;
      await element.updateComplete;
      expect(element.shadowRoot?.activeElement).toBeNull();
      element.loading = false;
      await element.updateComplete;

      expect(element.shadowRoot?.activeElement).toBe(pageButton(element, "Next"));
      element.remove();
    });

    it("gives a Why? focus when the page button is gone", async () => {
      const element = await mountList(posts(45));
      pageButton(element, "Next").focus();
      pageButton(element, "Next").blur();

      element.items = posts(5);
      await element.updateComplete;

      expect(focusedPost(element)).toBe("post-1");
      element.remove();
    });

    it.each(["focus moved elsewhere", "a click landed elsewhere"])(
      "does not take focus back after %s",
      async (how) => {
        const element = await mountList(["a", "b"].map(item));
        const outside = document.createElement("button");
        document.body.appendChild(outside);
        whyButton(element, "a").focus();
        if (how === "focus moved elsewhere") {
          outside.focus();
          outside.blur();
        } else {
          whyButton(element, "a").blur();
          outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        }

        element.items = ["b", "a"].map(item);
        await element.updateComplete;

        expect(element.shadowRoot?.activeElement).toBeNull();
        outside.remove();
        element.remove();
      },
    );

    it("focuses a Why? on screen for a post not on this page", async () => {
      const rects = layout(() => 100, -100);
      const element = await mountList(["a", "b"].map(item));

      element.focusWhyButton("elsewhere");

      expect(focusedPost(element)).toBe("b");
      rects.mockRestore();
      element.remove();
    });
  });

  it.each([
    ["a phone", true, 0],
    ["a desktop", false, 500],
  ])("turning a page on %s leaves the list scrolled to %s", async (_name, phone, top) => {
    const matchMedia = mockReducedMotion(phone);
    const scroller = document.createElement("div");
    scroller.className = "feed-scroll";
    const element = document.createElement("settings-feed-preview");
    element.items = Array.from({ length: 25 }, (_, index) => item(`post-${String(index + 1)}`));
    scroller.appendChild(element);
    document.body.appendChild(scroller);
    await element.updateComplete;
    scroller.scrollTop = 500;

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-label="Next preview page"]')
      ?.click();
    await element.updateComplete;

    expect(scroller.scrollTop).toBe(top);
    matchMedia.mockRestore();
    scroller.remove();
  });

  it("paginates every returned item without showing hydration counts", async () => {
    const element = document.createElement("settings-feed-preview");
    element.items = Array.from({ length: 45 }, (_, index) => item(`post-${String(index + 1)}`));
    element.filteringCounts = {
      storedItemCount: 50,
      displayedItemCount: 45,
      publiclyFilteredCount: 2,
      unavailableCount: 3,
    };
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(20);
    expect(element.shadowRoot?.querySelector(".slate-summary")).toBeNull();
    expect(element.shadowRoot?.querySelector(".filter-summary")).toBeNull();
    expect(element.shadowRoot?.textContent).not.toContain("shown of");
    expect(element.shadowRoot?.textContent).not.toContain("filtered");
    expect(element.shadowRoot?.textContent).not.toContain("unavailable");
    expect(element.shadowRoot?.querySelector(".pagination")?.textContent).toContain("Page 1 of 3");

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-label="Next preview page"]')
      ?.click();
    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(20);
    expect(element.shadowRoot?.querySelector(".pagination")?.textContent).toContain("Page 2 of 3");

    element.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-label="Next preview page"]')
      ?.click();
    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll(".card")).toHaveLength(5);
    expect(element.shadowRoot?.querySelector(".pagination")?.textContent).toContain("Page 3 of 3");
    element.remove();
  });
});
