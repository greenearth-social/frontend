import { describe, expect, it } from "vitest";
import type { FeedItemView, GeneratorDiagnostic } from "../models/feed-debug-snapshot";
import { sourceMix } from "../models/source-mix";

function item(uri: string, ...generators: string[]): FeedItemView {
  return {
    atUri: uri,
    postUrl: null,
    finalPosition: 1,
    author: "@alice.test",
    displayName: "Alice",
    avatarUrl: null,
    createdAt: "",
    content: "",
    mediaLabels: [],
    imageUrls: [],
    videoUrl: null,
    videoThumbnailUrl: null,
    linkCard: null,
    generators: generators.map((name) => ({ name, score: 1 })),
    rankPosition: 1,
    rankScore: 0.5,
    afterRankPosition: 1,
    modelScores: [],
    politicsAdjustment: null,
    diversification: null,
    replyCount: 0,
    repostCount: 0,
    likeCount: 0,
  };
}

function diagnostic(name: string, returnedCount: number): GeneratorDiagnostic {
  return {
    name,
    weight: 0.2,
    requestedCount: 50,
    returnedCount,
    contributedCount: 1,
    status: "success",
    reason: null,
    mode: "primary",
  };
}

function many(count: number, prefix: string, ...generators: string[]): FeedItemView[] {
  return Array.from({ length: count }, (_, index) => item(`${prefix}${String(index)}`, ...generators));
}

const percents = (items: FeedItemView[]) =>
  Object.fromEntries(sourceMix(items, []).slices.map((slice) => [slice.label, slice.percent]));

describe("sourceMix shares", () => {
  it("gives each post to one source and adds up to 100", () => {
    const mix = sourceMix(
      [...many(3, "f", "followed_users"), ...many(1, "p", "popularity")],
      [],
    );
    expect(mix.slices.map((slice) => [slice.label, slice.percent])).toEqual([
      ["Following", 75],
      ["Popular", 25],
    ]);
  });

  it("uses largest-remainder rounding, ties to the earlier legend entry", () => {
    // The six mock posts: 2 Following, 1 each of Author/Topic, Prompt, Popular, Similar.
    const items = [
      item("1", "followed_users", "two_tower"),
      item("2", "popularity"),
      item("3", "two_tower"),
      item("4", "llm_query_vector"),
      item("5", "post_similarity"),
      item("6", "followed_users"),
    ];
    const slices = sourceMix(items, []).slices;
    expect(slices.map((slice) => [slice.label, slice.percent])).toEqual([
      ["Author/Topic", 17],
      ["Following", 33],
      ["Prompt", 17],
      ["Popular", 17],
      ["Similar", 16],
    ]);
    expect(slices.reduce((sum, slice) => sum + slice.percent, 0)).toBe(100);
  });

  it("always adds up to 100 for awkward counts", () => {
    for (const total of [3, 7, 11, 13, 29]) {
      const items = [
        ...many(total, "a", "followed_users"),
        ...many(total + 1, "b", "popularity"),
        ...many(total + 2, "c", "network_likes"),
      ];
      const sum = sourceMix(items, []).slices.reduce((s, slice) => s + slice.percent, 0);
      expect(sum).toBe(100);
    }
  });

  it("names a post for the first of its sources in the Source box's order", () => {
    expect(percents([item("1", "popularity", "followed_users", "network_likes")])).toEqual({
      Following: 100,
    });
  });

  it("merges the two two-tower generators into Author/Topic", () => {
    expect(
      percents([item("1", "two_tower"), item("2", "two_tower_empty_history")]),
    ).toEqual({ "Author/Topic": 100 });
  });

  it("leaves a post with no source out of the shares", () => {
    const mix = sourceMix([item("1"), item("2", "popularity")], []);
    expect(mix.shownCount).toBe(2);
    expect(mix.slices.map((slice) => [slice.label, slice.percent])).toEqual([["Popular", 100]]);
  });

  it("returns no slices when no post names a source, or there are no posts", () => {
    expect(sourceMix([item("1")], []).slices).toEqual([]);
    expect(sourceMix([], [])).toEqual({ shownCount: 0, foundCount: null, slices: [] });
  });

  it("keeps an unknown generator under its own name, after the legend entries", () => {
    const mix = sourceMix([item("1", "mystery_source"), item("2", "popularity")], []);
    expect(mix.slices.map((slice) => slice.label)).toEqual(["Popular", "mystery_source"]);
  });

  it("drops a source that rounds down to 0%", () => {
    const mix = sourceMix([...many(300, "a", "followed_users"), item("b", "popularity")], []);
    expect(mix.slices.map((slice) => [slice.label, slice.percent])).toEqual([["Following", 100]]);
  });

  it("gives each slice a colour token", () => {
    const [slice] = sourceMix([item("1", "popularity")], []).slices;
    expect(slice?.color).toBe("var(--color-data-popular)");
  });
});

describe("sourceMix found count", () => {
  const items = many(6, "p", "popularity");

  it("adds up every source's returned count", () => {
    const mix = sourceMix(items, [diagnostic("popularity", 24), diagnostic("two_tower", 30)]);
    expect(mix.shownCount).toBe(6);
    expect(mix.foundCount).toBe(54);
  });

  it("counts several rows for one source (staged fallbacks)", () => {
    expect(sourceMix(items, [diagnostic("popularity", 4), diagnostic("popularity", 5)]).foundCount).toBe(9);
  });

  it("is null without diagnostics", () => {
    expect(sourceMix(items, []).foundCount).toBeNull();
  });

  it("is null when the sum is below the number shown", () => {
    expect(sourceMix(items, [diagnostic("popularity", 5)]).foundCount).toBeNull();
  });

  it("is the shown count at the edge", () => {
    expect(sourceMix(items, [diagnostic("popularity", 6)]).foundCount).toBe(6);
  });

  it("is null when every source returned nothing", () => {
    expect(sourceMix([], [diagnostic("popularity", 0)]).foundCount).toBeNull();
  });
});
