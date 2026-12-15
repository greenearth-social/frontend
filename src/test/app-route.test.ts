import { describe, expect, it } from "vitest";
import {
  feedScopedPath,
  isTuneControl,
  keptRouteQuery,
  parseKnownRoute,
  parseRouteQuery,
  presetKeyFromQuery,
  presetPath,
  resolveFeedScopedRoute,
  tuneControlFromQuery,
  tunePath,
  whyPath,
  whyUriFromQuery,
} from "../utils/app-route";

describe("preset routes", () => {
  it.each(["calmer", "people", "ideas", "balanced"] as const)(
    "builds and reads back the %s link",
    (key) => {
      expect(presetPath(key)).toBe(`/settings/your-feed?preset=${key}`);
      expect(presetKeyFromQuery(parseRouteQuery(`#${presetPath(key)}`))).toBe(key);
    },
  );

  it.each(["", "?preset=", "?preset=nope", "?preset=Calmer", "?tune=tone"])(
    "reads no key from %s",
    (query) => {
      expect(presetKeyFromQuery(parseRouteQuery(`/settings/your-feed${query}`))).toBeNull();
    },
  );

  it("keeps only a valid preset, and only on a settings route", () => {
    const query = (value: string) => new URLSearchParams(value);
    expect(keptRouteQuery("settings", query("preset=calmer&tune=tone"))).toBe("?preset=calmer");
    expect(keptRouteQuery("settings", query("preset=nope"))).toBe("");
    expect(keptRouteQuery("feed", query("preset=calmer"))).toBe("");
    expect(keptRouteQuery("feedback", query("preset=calmer"))).toBe("");
  });
});

describe("why and tune routes", () => {
  const uri = "at://did:plc:abc123/app.bsky.feed.post/3kxyz?x=1&y=2#frag";

  it("builds a why path that keeps the feed route and encodes the post", () => {
    const path = whyPath("your-feed", uri);
    expect(path.startsWith("/feed/your-feed?why=")).toBe(true);
    expect(path).not.toMatch(/\?why=.*[?&#]/);
    // The route still resolves to the feed page for your feed.
    expect(resolveFeedScopedRoute(path.split("?")[0] ?? "", null)?.path).toBe("/feed/your-feed");
  });

  it("reads the post back from the hash, however it was encoded", () => {
    expect(whyUriFromQuery(parseRouteQuery(`#${whyPath("your-feed", uri)}`))).toBe(uri);
    expect(whyUriFromQuery(parseRouteQuery("/feed/your-feed"))).toBeNull();
    expect(whyUriFromQuery(parseRouteQuery("/feed/your-feed?why="))).toBeNull();
  });

  it("builds a tune path for each control and reads it back", () => {
    for (const control of ["source", "tone", "politics", "author", "topic"] as const) {
      const path = tunePath("your-feed", control);
      expect(path).toBe(`/settings/your-feed?tune=${control}`);
      expect(tuneControlFromQuery(parseRouteQuery(path))).toBe(control);
    }
  });

  it("ignores an unknown or missing tune control", () => {
    expect(tuneControlFromQuery(parseRouteQuery("/settings/your-feed?tune=sparkle"))).toBeNull();
    expect(tuneControlFromQuery(parseRouteQuery("/settings/your-feed?tune="))).toBeNull();
    expect(tuneControlFromQuery(parseRouteQuery("/settings/your-feed"))).toBeNull();
    expect(isTuneControl("tone")).toBe(true);
    expect(isTuneControl("Tone")).toBe(false);
    expect(isTuneControl(null)).toBe(false);
  });

  it("parses a query from a hash with other parameters", () => {
    const query = parseRouteQuery("#/settings/your-feed?other=1&tune=topic");
    expect(tuneControlFromQuery(query)).toBe("topic");
    expect(query.get("other")).toBe("1");
  });
});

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
