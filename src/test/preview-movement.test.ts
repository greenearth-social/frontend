import { describe, expect, it } from "vitest";
import { previewMovement, TOP_POST_COUNT } from "../models/preview-movement";

function posts(...names: string[]): { atUri: string }[] {
  return names.map((name) => ({ atUri: `at://${name}` }));
}

function range(count: number, prefix = "p"): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`);
}

function movementOf(baseline: string[], current: string[], name: string) {
  return previewMovement(posts(...baseline), posts(...current)).byUri.get(`at://${name}`);
}

describe("previewMovement per post", () => {
  it("is up by the number of places gained, within the top 10", () => {
    expect(movementOf(["a", "b", "c"], ["c", "a", "b"], "c")).toEqual({ kind: "up", delta: 2 });
  });

  it("is down by the number of places lost", () => {
    expect(movementOf(["a", "b", "c"], ["b", "c", "a"], "a")).toEqual({ kind: "down", delta: 2 });
  });

  it("is none when the index is the same", () => {
    expect(movementOf(["a", "b", "c"], ["a", "c", "b"], "a")).toEqual({ kind: "none", delta: 0 });
  });

  it("is new when the post is not in the baseline at all", () => {
    expect(movementOf(["a", "b"], ["x", "a", "b"], "x")).toEqual({ kind: "new", delta: null });
  });

  it("measures positions in the whole slate, not in a page", () => {
    const baseline = range(45);
    const current = ["p40", ...range(40), ...range(5, "q")];
    expect(movementOf(baseline, current, "p40")).toEqual({ kind: "up", delta: 40 });
    expect(movementOf(baseline, current, "p0")).toEqual({ kind: "down", delta: 1 });
    expect(movementOf(baseline, current, "p25")).toEqual({ kind: "down", delta: 1 });
  });

  it("gives every current post exactly one entry", () => {
    const result = previewMovement(posts("a", "b"), posts("b", "x", "a"));
    expect([...result.byUri.keys()]).toEqual(["at://b", "at://x", "at://a"]);
  });

  it("uses the first place of a post that is listed twice", () => {
    const result = previewMovement(posts("a", "b"), posts("b", "a", "b"));
    expect(result.byUri.get("at://b")).toEqual({ kind: "up", delta: 1 });
    expect(result.byUri.size).toBe(2);
  });
});

describe("previewMovement top 10 counts", () => {
  it("counts up for a post that was at 11 or lower in the baseline", () => {
    const baseline = range(15);
    const current = ["p12", ...range(15).filter((name) => name !== "p12")];
    const { top } = previewMovement(posts(...baseline), posts(...current));
    // p12 moved up; p0-p8 each moved down one; p9 fell out of the top 10.
    expect(top).toEqual({ left: 1, up: 1, down: 9, same: false });
  });

  it("counts up when the baseline index is greater than the current index, within the top 10", () => {
    const { top } = previewMovement(posts("a", "b", "c"), posts("c", "a", "b"));
    expect(top).toEqual({ left: 0, up: 1, down: 2, same: false });
  });

  it("counts down when the baseline index is smaller than the current index", () => {
    const { top } = previewMovement(posts("a", "b", "c"), posts("b", "a", "c"));
    expect(top).toEqual({ left: 0, up: 1, down: 1, same: false });
  });

  it("does not count a post that keeps its index", () => {
    const { top } = previewMovement(posts("a", "b", "c"), posts("a", "c", "b"));
    expect(top.up).toBe(1);
    expect(top.down).toBe(1);
  });

  it("counts left for a baseline top-10 post that is still listed at 11 or lower", () => {
    const baseline = range(12);
    const current = [...range(12).filter((name) => name !== "p3"), "p3"];
    const result = previewMovement(posts(...baseline), posts(...current));
    expect(result.byUri.get("at://p3")).toEqual({ kind: "down", delta: 8 });
    expect(result.top.left).toBe(1);
    // p10 moved up into the top 10 (counted as up); p4-p9 each moved up one.
    expect(result.top.up).toBe(7);
    expect(result.top.down).toBe(0);
  });

  it("counts left for a baseline top-10 post that is gone from the slate", () => {
    const { top } = previewMovement(posts(...range(10)), posts(...range(9)));
    expect(top).toEqual({ left: 1, up: 0, down: 0, same: false });
  });

  it("counts a new post in no number, only what it pushes out", () => {
    const baseline = range(10);
    const current = ["new", ...range(9)];
    const result = previewMovement(posts(...baseline), posts(...current));
    expect(result.byUri.get("at://new")).toEqual({ kind: "new", delta: null });
    // Nine posts moved down one, p9 left; the new post itself is in no count.
    expect(result.top).toEqual({ left: 1, up: 0, down: 9, same: false });
  });

  it("counts a new post at 11 or lower in nothing", () => {
    const baseline = range(10);
    const current = [...range(10), "new"];
    expect(previewMovement(posts(...baseline), posts(...current)).top).toEqual({
      left: 0,
      up: 0,
      down: 0,
      same: true,
    });
  });

  it("ignores moves below the top 10", () => {
    const baseline = range(14);
    const current = [...range(10), "p12", "p13", "p10", "p11"];
    const result = previewMovement(posts(...baseline), posts(...current));
    expect(result.byUri.get("at://p12")).toEqual({ kind: "up", delta: 2 });
    expect(result.top.same).toBe(true);
  });

  it("is the same when the first 10 keep their order", () => {
    const baseline = range(12);
    const result = previewMovement(posts(...baseline), posts(...baseline));
    expect(result.top).toEqual({ left: 0, up: 0, down: 0, same: true });
    expect([...result.byUri.values()].every((movement) => movement.kind === "none")).toBe(true);
  });

  it("works with fewer than 10 posts", () => {
    expect(previewMovement(posts("a", "b", "c"), posts("c", "b", "a")).top).toEqual({
      left: 0,
      up: 1,
      down: 1,
      same: false,
    });
    expect(previewMovement(posts("a", "b"), posts("a", "b")).top.same).toBe(true);
  });

  it("marks every post new and counts nothing when the baseline is empty", () => {
    const result = previewMovement([], posts("a", "b"));
    expect([...result.byUri.values()]).toEqual([
      { kind: "new", delta: null },
      { kind: "new", delta: null },
    ]);
    expect(result.top).toEqual({ left: 0, up: 0, down: 0, same: true });
  });

  it("counts every baseline top-10 post as left when the current slate is empty", () => {
    const result = previewMovement(posts(...range(12)), []);
    expect(result.byUri.size).toBe(0);
    expect(result.top).toEqual({ left: 10, up: 0, down: 0, same: false });
  });

  it("handles two empty slates", () => {
    expect(previewMovement([], []).top).toEqual({ left: 0, up: 0, down: 0, same: true });
  });
});

// A small seeded generator so every run shuffles the same way.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function shuffled<T>(values: T[], random: () => number): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap] as T, result[index] as T];
  }
  return result;
}

describe("previewMovement chips agree with the counts", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])("on shuffle seed %i", (seed) => {
    const random = seeded(seed);
    const baselineNames = range(30);
    const baseline = posts(...baselineNames);
    // Drop a few posts and add a few new ones, then shuffle.
    const kept = shuffled(baselineNames, random).slice(0, 22);
    const current = posts(...shuffled([...kept, "n1", "n2", "n3", "n4"], random));
    const { byUri, top } = previewMovement(baseline, current);

    const chips = current.map((post) => byUri.get(post.atUri));
    const topChips = chips.slice(0, TOP_POST_COUNT);
    expect(top.up).toBe(topChips.filter((chip) => chip?.kind === "up").length);
    expect(top.down).toBe(topChips.filter((chip) => chip?.kind === "down").length);

    const currentTop = new Set(current.slice(0, TOP_POST_COUNT).map((post) => post.atUri));
    expect(top.left).toBe(
      baseline.slice(0, TOP_POST_COUNT).filter((post) => !currentTop.has(post.atUri)).length,
    );
    expect(top.same).toBe(top.left === 0 && top.up === 0 && top.down === 0);

    // Each chip's size is the real index difference.
    current.forEach((post, index) => {
      const before = baseline.findIndex((candidate) => candidate.atUri === post.atUri);
      const chip = byUri.get(post.atUri);
      if (before < 0) expect(chip).toEqual({ kind: "new", delta: null });
      else if (before > index) expect(chip).toEqual({ kind: "up", delta: before - index });
      else if (before < index) expect(chip).toEqual({ kind: "down", delta: index - before });
      else expect(chip).toEqual({ kind: "none", delta: 0 });
    });
  });
});
