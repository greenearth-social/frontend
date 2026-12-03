import { describe, expect, it, vi } from "vitest";
import type { FeedItemView } from "../models/feed-debug-snapshot";
import {
  deletionCascadeDelay,
  previewPageTransition,
  PREVIEW_ANIMATION_TIMINGS,
  rankMovement,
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

describe("settings feed rank movement", () => {
  const before = ["a", "b", "c", "d", "e"].map(item);

  it("uses single chevrons while retaining the movement distance", () => {
    const after = ["d", "a", "c", "b", "e"].map(item);

    expect(rankMovement("a", before, after)).toMatchObject({
      kind: "down",
      delta: -1,
      icon: "arrow-down",
      label: "Moved down 1 position",
    });
    expect(rankMovement("d", before, after)).toMatchObject({
      kind: "up",
      delta: 3,
      icon: "arrow-up",
      label: "Moved up 3 positions",
    });
  });

  it("uses a neutral minus for unchanged posts and a seedling for additions", () => {
    const after = ["a", "new", "c", "d", "e"].map(item);

    expect(rankMovement("a", before, after)).toEqual({
      kind: "unchanged",
      delta: 0,
      icon: "minus",
      label: "Rank unchanged",
    });
    expect(rankMovement("new", before, after)).toEqual({
      kind: "new",
      delta: null,
      icon: "seedling",
      label: "New post",
    });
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

  it("keeps the source pill and shows no media label pills", async () => {
    const mediaItem = item("media-card");
    mediaItem.mediaLabels = ["image"];
    mediaItem.imageUrls = ["one.jpg"];
    const element = await render(mediaItem);

    expect(element.shadowRoot?.querySelector(".metadata .candidate-pill")?.textContent).toBe(
      "Author/Topic",
    );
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

    expect(root?.querySelectorAll("a.card .post-image")).toHaveLength(2);
    expect(root?.querySelector("a.card a")).toBeNull();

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
    expect(root?.querySelector("video, iframe, button, .video-box wa-icon")).toBeNull();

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
    expect(root?.querySelector("video, iframe, button, .video-box wa-icon")).toBeNull();
    element.remove();
  });

  it("puts the counts and the movement badge in one row", async () => {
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
    expect(row?.lastElementChild?.classList).toContain("movement");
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
    expect(root?.querySelector(".engagement .movement")).not.toBeNull();
    element.remove();
  });
});

describe("settings feed movement presentation", () => {
  it("uses the 1.5x animation timings and reduced-motion crossfade", () => {
    expect(PREVIEW_ANIMATION_TIMINGS).toEqual({
      fadeOut: 450,
      fadeOutStagger: 225,
      move: 1550,
      fadeIn: 450,
      fadeInStagger: 225,
      reducedMotion: 160,
    });
    expect(SettingsFeedPreview.styles.cssText).toContain("opacity 450ms ease");
    expect(SettingsFeedPreview.styles.cssText).toContain(
      "transition-delay: var(--removal-delay, 0ms)",
    );
    expect(SettingsFeedPreview.styles.cssText).toContain("animation: reveal-card 450ms ease both");
    expect(SettingsFeedPreview.styles.cssText).toContain(
      "animation-delay: var(--reveal-delay, 0ms)",
    );
  });

  it("starts each top-to-bottom deletion fade when the previous fade is halfway done", () => {
    expect(deletionCascadeDelay(0, 4)).toBe(0);
    expect(deletionCascadeDelay(1, 4)).toBe(225);
    expect(deletionCascadeDelay(2, 4)).toBe(450);
    expect(deletionCascadeDelay(3, 4)).toBe(675);
  });

  it("starts each top-to-bottom reveal when the previous reveal is halfway done", () => {
    expect(revealCascadeDelay(0, 4)).toBe(0);
    expect(revealCascadeDelay(1, 4)).toBe(225);
    expect(revealCascadeDelay(2, 4)).toBe(450);
    expect(revealCascadeDelay(3, 4)).toBe(675);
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

  it("settles an incoming feed baseline after the previous feed is cleared", async () => {
    const element = document.createElement("settings-feed-preview");
    element.items = ["feed-a-1", "feed-a-2"].map(item);
    document.body.appendChild(element);
    await element.updateComplete;

    element.items = [];
    await element.updateComplete;
    element.items = ["feed-b-1", "feed-b-2"].map(item);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelectorAll(".movement.unchanged")).toHaveLength(2);
    expect(element.shadowRoot?.querySelector(".movement.new")).toBeNull();
    element.remove();
  });

  it("uses outcome colors and settles a restored slate to unchanged markers", async () => {
    const before = ["a", "b", "c"].map(item);
    const after = ["c", "a", "new"].map(item);
    const element = document.createElement("settings-feed-preview");
    element.items = before;
    document.body.appendChild(element);
    await element.updateComplete;

    element.items = after;
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".movement.up")).not.toBeNull();
    expect(element.shadowRoot?.querySelector(".movement.new")?.getAttribute("aria-label")).toBe(
      "New post",
    );

    element.settleAsOrigin(after);
    await element.updateComplete;
    expect(element.shadowRoot?.querySelectorAll(".movement.unchanged")).toHaveLength(3);
    expect(
      element.shadowRoot?.querySelector(".movement.up, .movement.down, .movement.new"),
    ).toBeNull();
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

    const card = element.shadowRoot?.querySelector<HTMLAnchorElement>("a.card");
    expect(card?.href).toBe("https://bsky.app/profile/did:plc:author/post/post-1");
    expect(card?.target).toBe("_blank");
    expect(card?.rel).toBe("noopener noreferrer");
    expect(card?.textContent).toContain("Post");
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

  it("returns to the first page when a new preview replaces a later page", async () => {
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
        "Page 1 of 2",
      );
      expect(element.shadowRoot?.querySelector<HTMLElement>(".card")?.dataset.uri).toBe(
        "off-page-new",
      );
    } finally {
      animation.mockRestore();
      matchMedia.mockRestore();
      element.remove();
    }
  });

  it("keeps a newer feed baseline when it arrives during an animation", async () => {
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
    let rejectAnimation: ((reason: Error) => void) | undefined;
    const animation = {
      finished: new Promise<void>((_resolve, reject) => {
        rejectAnimation = reject;
      }),
      cancel: vi.fn(() => {
        rejectAnimation?.(new Error("cancelled"));
      }),
    } as unknown as Animation;
    const element = document.createElement("settings-feed-preview");
    Object.defineProperty(element, "animate", {
      configurable: true,
      value: vi.fn(() => animation),
    });
    element.items = [item("feed-a-baseline")];
    document.body.appendChild(element);
    await element.updateComplete;

    try {
      const pending = element.animateTo([item("feed-a-preview")]);
      await element.updateComplete;
      element.items = [item("feed-b-baseline")];
      await element.updateComplete;
      await pending;

      expect(animation.cancel).toHaveBeenCalledOnce();
      expect(element.shadowRoot?.querySelector<HTMLElement>(".card")?.dataset.uri).toBe(
        "feed-b-baseline",
      );
      expect(element.shadowRoot?.querySelector(".movement.new")).toBeNull();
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
