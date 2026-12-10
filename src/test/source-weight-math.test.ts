import { describe, expect, it } from "vitest";
import {
  applySourceLocks,
  blendSourceWeightsToRank,
  redistributeSourceWeights,
  SOURCE_RANK_PRESETS,
  sourceDialPosition,
  sourceRankPosition,
  sourceWeightRange,
  sourceWeightsAtRank,
  sourceWeightsForDial,
} from "../utils/source-weight-math";

describe("source-weight math", () => {
  it("preserves the other three sources proportionally", () => {
    expect(
      redistributeSourceWeights(
        { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
        "following",
        0.4,
      ),
    ).toEqual({ following: 0.4, networkLikes: 0.17, authorsTopics: 0.22, popular: 0.21, llm: 0 });
  });

  it("allows every source to reach zero or one while preserving exact cents", () => {
    const maximum = redistributeSourceWeights(
      { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
      "networkLikes",
      1,
    );
    expect(maximum).toEqual({
      following: 0,
      networkLikes: 1,
      authorsTopics: 0,
      popular: 0,
      llm: 0,
    });
    expect(maximum.following + maximum.networkLikes + maximum.authorsTopics + maximum.popular).toBe(
      1,
    );

    const quantized = redistributeSourceWeights(
      { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
      "following",
      0.537,
    );
    expect(quantized.following).toBe(0.54);
    expect(Object.values(quantized).every((value) => Number.isInteger(value * 100))).toBe(true);
    expect(
      quantized.following + quantized.networkLikes + quantized.authorsTopics + quantized.popular,
    ).toBe(1);
  });

  it("splits the remainder deterministically when the other sources are zero", () => {
    expect(
      redistributeSourceWeights(
        { following: 1, networkLikes: 0, authorsTopics: 0, popular: 0, llm: 0 },
        "following",
        0,
        ["llm"],
      ),
    ).toEqual({ following: 0, networkLikes: 0.34, authorsTopics: 0.33, popular: 0.33, llm: 0 });
  });

  it("shares weight with an unlocked llm source like any other", () => {
    expect(
      redistributeSourceWeights(
        { following: 0.5, networkLikes: 0.1, authorsTopics: 0.1, popular: 0.1, llm: 0.2 },
        "following",
        0,
      ),
    ).toEqual({ following: 0, networkLikes: 0.2, authorsTopics: 0.2, popular: 0.2, llm: 0.4 });
  });

  it("keeps locked sources fixed and redistributes whole percentage points", () => {
    const current = {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    };
    const changed = redistributeSourceWeights(current, "following", 0.41, [
      "networkLikes",
      "popular",
    ]);
    expect(changed).toEqual({
      following: 0.41,
      networkLikes: 0.2,
      authorsTopics: 0.14,
      popular: 0.25,
      llm: 0,
    });
    expect(
      Object.values(changed).every(
        (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-9,
      ),
    ).toBe(true);
  });

  it("constrains edits and Source Rank to the remaining unlocked budget", () => {
    const current = {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    };
    expect(
      sourceWeightRange(current, "popular", ["following", "networkLikes", "authorsTopics", "llm"]),
    ).toEqual({ min: 0.25, max: 0.25 });
    const friendsPreset = SOURCE_RANK_PRESETS[0];
    if (!friendsPreset) throw new Error("Expected Friends preset");
    expect(applySourceLocks(current, friendsPreset, ["networkLikes"])).toEqual({
      following: 0.8,
      networkLikes: 0.2,
      authorsTopics: 0,
      popular: 0,
      llm: 0,
    });
  });

  it("matches all five API presets and interpolates between them", () => {
    expect(SOURCE_RANK_PRESETS).toEqual([
      { following: 1, networkLikes: 0, authorsTopics: 0, popular: 0, llm: 0 },
      { following: 0.7, networkLikes: 0.1, authorsTopics: 0.1, popular: 0.1, llm: 0 },
      { following: 0.5, networkLikes: 0.2, authorsTopics: 0.15, popular: 0.15, llm: 0 },
      { following: 0.3, networkLikes: 0.2, authorsTopics: 0.25, popular: 0.25, llm: 0 },
      { following: 0, networkLikes: 0.1, authorsTopics: 0.45, popular: 0.45, llm: 0 },
    ]);
    SOURCE_RANK_PRESETS.forEach((preset, index) => {
      expect(sourceWeightsAtRank(index)).toEqual(preset);
      expect(sourceRankPosition(preset)).toBeCloseTo(index, 6);
      const values = Object.values(preset) as number[];
      expect(values.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 10);
      expect(values.every((value) => Number.isInteger(value * 100))).toBe(true);
    });
    const halfway = sourceWeightsAtRank(2.5);
    expect(halfway).toEqual({
      following: 0.4,
      networkLikes: 0.2,
      authorsTopics: 0.2,
      popular: 0.2,
      llm: 0,
    });
  });

  it("allows Following to reach zero while preserving unlocked and locked budgets", () => {
    const current = {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    };
    expect(redistributeSourceWeights(current, "following", 0)).toEqual({
      following: 0,
      networkLikes: 0.28,
      authorsTopics: 0.36,
      popular: 0.36,
      llm: 0,
    });
    expect(redistributeSourceWeights(current, "following", 0, ["networkLikes"])).toEqual({
      following: 0,
      networkLikes: 0.2,
      authorsTopics: 0.4,
      popular: 0.4,
      llm: 0,
    });
  });

  it("places Network Likes in the middle and blends custom mixes without jumping", () => {
    const networkOnly = { following: 0, networkLikes: 1, authorsTopics: 0, popular: 0, llm: 0 };
    expect(sourceRankPosition(networkOnly)).toBeCloseTo(2.5, 6);
    expect(blendSourceWeightsToRank(networkOnly, 2.5)).toEqual(networkOnly);
    expect(sourceRankPosition(blendSourceWeightsToRank(networkOnly, 2.75))).toBeCloseTo(2.75, 1);
    expect(blendSourceWeightsToRank(networkOnly, 4)).toEqual(SOURCE_RANK_PRESETS[4]);
  });

  it("reads each preset back as its own dial position", () => {
    SOURCE_RANK_PRESETS.forEach((preset, index) => {
      expect(sourceDialPosition(preset)).toBeCloseTo(index, 6);
    });
  });

  it("leaves a Prompt share out of the dial position", () => {
    // The default-like mix with 20% moved to Prompt: the other four keep their
    // proportions, so the dial stays on position 3.
    const withPrompt = {
      following: 0.24,
      networkLikes: 0.16,
      authorsTopics: 0.2,
      popular: 0.2,
      llm: 0.2,
    };
    expect(sourceDialPosition(withPrompt)).toBeCloseTo(3, 6);
    expect(
      sourceDialPosition({ following: 0, networkLikes: 0, authorsTopics: 0, popular: 0, llm: 1 }),
    ).toBe(0);
  });

  it("sets a dial position's preset, rounding to the nearest stop", () => {
    const current = SOURCE_RANK_PRESETS[3];
    if (!current) throw new Error("Missing preset");
    SOURCE_RANK_PRESETS.forEach((preset, index) => {
      expect(sourceWeightsForDial(current, index)).toEqual(preset);
    });
    expect(sourceWeightsForDial(current, 1.4)).toEqual(SOURCE_RANK_PRESETS[1]);
    expect(sourceWeightsForDial(current, 1.5)).toEqual(SOURCE_RANK_PRESETS[2]);
  });

  it("keeps a Prompt share and fits the preset into the rest", () => {
    const current = {
      following: 0.24,
      networkLikes: 0.16,
      authorsTopics: 0.2,
      popular: 0.2,
      llm: 0.2,
    };
    const moved = sourceWeightsForDial(current, 0);
    expect(moved).toEqual({
      following: 0.8,
      networkLikes: 0,
      authorsTopics: 0,
      popular: 0,
      llm: 0.2,
    });
    const atFour = sourceWeightsForDial(current, 4);
    expect(
      atFour.following + atFour.networkLikes + atFour.authorsTopics + atFour.popular + atFour.llm,
    ).toBeCloseTo(1, 10);
    expect(atFour.llm).toBe(0.2);
  });
});
