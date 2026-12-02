import { describe, expect, it } from "vitest";
import {
  feedScopedPath,
  parseKnownRoute,
  resolveFeedScopedRoute,
} from "../utils/app-route";

describe("feed-scoped routes", () => {
  it("builds and parses canonical routes", () => {
    expect(feedScopedPath("settings", "best-of-friends")).toBe(
      "/settings/best-of-friends",
    );
    expect(parseKnownRoute("/feedback/random")).toEqual({
      page: "feedback",
      feedName: "random",
    });
  });

  it("resolves bare and legacy routes with a hidden remembered feed to your feed", () => {
    expect(resolveFeedScopedRoute("/feed", "random")?.path).toBe("/feed/your-feed");
    expect(resolveFeedScopedRoute("/controls", "best-of-friends")?.path).toBe(
      "/settings/your-feed",
    );
    expect(resolveFeedScopedRoute("/how-it-works", null)?.path).toBe(
      "/settings/your-feed",
    );
  });

  it.each(
    (["feed", "settings", "feedback"] as const).flatMap((page) =>
      (["best-of-friends", "random"] as const).map((feed) => ({ page, feed })),
    ),
  )("resolves /$page/$feed to your feed", ({ page, feed }) => {
    expect(resolveFeedScopedRoute(`/${page}/${feed}`, null)).toEqual({
      page,
      feedName: "your-feed",
      path: `/${page}/your-feed`,
    });
  });

  it("uses GreenEarth for an invalid feed segment", () => {
    expect(resolveFeedScopedRoute("/feedback/removed-feed", "random")?.path).toBe(
      "/feedback/your-feed",
    );
  });

  it("rejects unknown pages and extra path segments", () => {
    expect(resolveFeedScopedRoute("/unknown", "your-feed")).toBeNull();
    expect(resolveFeedScopedRoute("/feed/random/extra", "your-feed")).toBeNull();
  });
});
