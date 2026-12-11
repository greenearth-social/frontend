import { describe, expect, it } from "vitest";
import {
  engagementLevel,
  explainPost,
  matchScore,
  politicalLevel,
  politicsMeterPercent,
  primaryGeneratorName,
  sortBySourceOrder,
  SOURCE_LOWERED_NOTE,
  SOURCE_RAISED_NOTE,
  SOURCE_TURNED_ON_NOTE,
  type ExplainContext,
} from "../models/post-explanation";
import {
  recordedRankScore,
  transformFeedItems,
  type ApiFeedItem,
  type FeedItemView,
  type GeneratorDiagnostic,
} from "../models/feed-debug-snapshot";
import sampleFixture from "./fixtures/sample-feed-debug.json";

function item(overrides: Partial<FeedItemView> = {}): FeedItemView {
  return {
    atUri: "at://post/1",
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
    generators: [{ name: "followed_users", score: 1 }],
    rankPosition: 1,
    rankScore: 0.6,
    afterRankPosition: 1,
    modelScores: [
      { name: "heavy_ranker", weight: 0.5, score: 0.5 },
      { name: "perspective", weight: 0.5, score: 0.5 },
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

// Weights in the order following, network likes, authors/topics, popular, prompt.
function diagnostics(
  following: number,
  networkLikes: number,
  authorsTopics: number,
  popular: number,
  prompt = 0,
): GeneratorDiagnostic[] {
  return [
    diagnostic("followed_users", following),
    diagnostic("network_likes", networkLikes),
    diagnostic("two_tower", authorsTopics),
    diagnostic("popularity", popular),
    diagnostic("llm_query_vector", prompt),
  ];
}

const DEFAULT_DIAGNOSTICS = diagnostics(0.3, 0.2, 0.25, 0.25);

function context(overrides: Partial<ExplainContext> = {}): ExplainContext {
  return {
    algorithmId: "your-feed",
    topRankScore: 0.6,
    generatorDiagnostics: DEFAULT_DIAGNOSTICS,
    supportsPolitics: true,
    ...overrides,
  };
}

describe("level words", () => {
  it.each([
    [-0.5, "Very low"],
    [0, "Very low"],
    [0.19, "Very low"],
    [0.2, "Low"],
    [0.39, "Low"],
    [0.4, "Medium"],
    [0.59, "Medium"],
    [0.6, "High"],
    [0.79, "High"],
    [0.8, "Very high"],
    [1, "Very high"],
    [1.4, "Very high"],
  ])("engagementLevel(%s) is %s", (score, word) => {
    expect(engagementLevel(score)).toBe(word);
  });

  it.each([
    [0, "Not political"],
    [0.19, "Not political"],
    [0.2, "Touches on politics"],
    [0.49, "Touches on politics"],
    [0.5, "Political"],
    [0.79, "Political"],
    [0.8, "Very political"],
    [1, "Very political"],
  ])("politicalLevel(%s) is %s", (score, word) => {
    expect(politicalLevel(score)).toBe(word);
  });
});

describe("match score", () => {
  it("is the post's rank score against the top one, rounded", () => {
    expect(matchScore(item({ rankScore: 0.6 }), 0.8)).toBe(75);
    expect(matchScore(item({ rankScore: 0.8 }), 0.8)).toBe(100);
    expect(matchScore(item({ rankScore: 0.5 }), 0.9)).toBe(56);
  });

  it("is clamped to 0–100", () => {
    expect(matchScore(item({ rankScore: 1.2 }), 0.8)).toBe(100);
    expect(matchScore(item({ rankScore: -0.2 }), 0.8)).toBe(0);
  });

  it("uses the same fallbacks as the chart for older snapshots", () => {
    const withAdjustment = item({
      rankScore: null,
      politicsAdjustment: {
        setting: 1,
        topicScore: 0.1,
        scoreMultiplier: 1,
        scoreBefore: 0.4,
        scoreAfter: 0.4,
      },
    });
    expect(recordedRankScore(withAdjustment)).toBe(0.4);
    expect(matchScore(withAdjustment, 0.8)).toBe(50);

    const onlyModels = item({
      rankScore: null,
      modelScores: [{ name: "heavy_ranker", weight: 1, score: 0.2 }],
    });
    expect(matchScore(onlyModels, 0.8)).toBe(25);
  });

  it("is null when the post or the load has no usable score", () => {
    expect(matchScore(item({ rankScore: null, modelScores: [] }), 0.8)).toBeNull();
    expect(matchScore(item({ rankScore: 0.5 }), null)).toBeNull();
    expect(matchScore(item({ rankScore: 0 }), 0)).toBeNull();
  });

  it("reads 100 for the top item of the sample fixture", () => {
    const items = transformFeedItems(sampleFixture.items as unknown as ApiFeedItem[]);
    const top = Math.max(...items.map((i) => recordedRankScore(i) ?? 0));
    const scores = items.map((i) => matchScore(i, top));
    expect(Math.max(...scores.map((s) => s ?? 0))).toBe(100);
    for (const i of items) {
      const explanation = explainPost(i, context({ topRankScore: top }));
      expect(explanation.matchScore).toBeGreaterThan(0);
      expect(explanation.matchScore).toBeLessThanOrEqual(100);
    }
  });
});

describe("Source step", () => {
  it("is No effect when the load matches the default weights", () => {
    const { source } = explainPost(item(), context());
    expect(source.effect).toBe("none");
    expect(source.note).toBeNull();
    expect(source.text).toBe("This post is from an account you follow.");
    expect(source.controls).toEqual(["source"]);
  });

  it("raises a source that supplies clearly more of the pool than by default", () => {
    const { source } = explainPost(item(), context({ generatorDiagnostics: diagnostics(0.4, 0.2, 0.2, 0.2) }));
    expect(source.effect).toBe("raised");
    expect(source.note).toBe(SOURCE_RAISED_NOTE);
  });

  it("lowers a source that supplies clearly less", () => {
    const { source } = explainPost(item(), context({ generatorDiagnostics: diagnostics(0.1, 0.2, 0.35, 0.35) }));
    expect(source.effect).toBe("lowered");
    expect(source.note).toBe(SOURCE_LOWERED_NOTE);
  });

  it("switches at a ratio of 1.1 and 0.9, not just below", () => {
    // following 0.33 of a total of 1 against a default share of 0.3 → 1.1
    const onRaised = diagnostics(0.33, 0.2, 0.25, 0.22);
    const belowRaised = diagnostics(0.329, 0.2, 0.25, 0.221);
    expect(explainPost(item(), context({ generatorDiagnostics: onRaised })).source.effect).toBe("raised");
    expect(explainPost(item(), context({ generatorDiagnostics: belowRaised })).source.effect).toBe("none");

    // following 0.27 of 1 → 0.9
    const onLowered = diagnostics(0.27, 0.2, 0.25, 0.28);
    const aboveLowered = diagnostics(0.271, 0.2, 0.25, 0.279);
    expect(explainPost(item(), context({ generatorDiagnostics: onLowered })).source.effect).toBe("lowered");
    expect(explainPost(item(), context({ generatorDiagnostics: aboveLowered })).source.effect).toBe("none");
  });

  it("works on shares, so weights that don't add up to 1 give the same answer", () => {
    const doubled = diagnostics(0.8, 0.4, 0.4, 0.4);
    expect(explainPost(item(), context({ generatorDiagnostics: doubled })).source.effect).toBe("raised");
    const scaledDefault = diagnostics(3, 2, 2.5, 2.5);
    expect(explainPost(item(), context({ generatorDiagnostics: scaledDefault })).source.effect).toBe("none");
  });

  it("raises the prompt source when settings turned it on, and ignores it at weight 0", () => {
    const prompted = item({ generators: [{ name: "llm_query_vector", score: 0.7 }] });
    const on = explainPost(prompted, context({ generatorDiagnostics: diagnostics(0.25, 0.15, 0.2, 0.2, 0.2) }));
    expect(on.source.effect).toBe("raised");
    expect(on.source.note).toBe(SOURCE_TURNED_ON_NOTE);
    expect(on.source.text).toBe("This post matches your prompt.");

    expect(explainPost(prompted, context()).source.effect).toBe("none");
  });

  it("has no effect for generators that aren't a source weight", () => {
    for (const name of ["post_similarity", "random_posts", "something_new"]) {
      const { source } = explainPost(
        item({ generators: [{ name, score: null }] }),
        context({ generatorDiagnostics: diagnostics(0.6, 0.1, 0.1, 0.2) }),
      );
      expect(source.effect).toBe("none");
      expect(source.note).toBeNull();
    }
    expect(
      explainPost(item({ generators: [{ name: "something_new", score: null }] }), context()).source.text,
    ).toBe("This post was found by something_new.");
  });

  it("counts the empty-history generator under the authors-and-topics weight", () => {
    const post = item({ generators: [{ name: "two_tower_empty_history", score: 0.5 }] });
    const raised = diagnostics(0.2, 0.15, 0.4, 0.25);
    const asEmptyHistory = [
      diagnostic("followed_users", 0.2),
      diagnostic("network_likes", 0.15),
      diagnostic("two_tower_empty_history", 0.4),
      diagnostic("popularity", 0.25),
    ];
    expect(explainPost(post, context({ generatorDiagnostics: raised })).source.effect).toBe("raised");
    expect(explainPost(post, context({ generatorDiagnostics: asEmptyHistory })).source.effect).toBe("raised");
  });

  it("uses the strongest ratio when several generators found the post", () => {
    const post = item({
      generators: [
        { name: "popularity", score: 0.4 },
        { name: "followed_users", score: 0.9 },
      ],
    });
    // Following is lowered (0.1), popular is raised (0.45): the post counts as raised.
    const { source } = explainPost(post, context({ generatorDiagnostics: diagnostics(0.1, 0.2, 0.25, 0.45) }));
    expect(source.effect).toBe("raised");
    // Named in a fixed order, with the rest listed once by label.
    expect(source.primary).toBe("followed_users");
    expect(source.alsoFoundBy).toEqual(["Popular"]);
  });

  it("lists other generators once, by label", () => {
    const { source } = explainPost(
      item({
        generators: [
          { name: "two_tower", score: 0.5 },
          { name: "two_tower_empty_history", score: 0.5 },
          { name: "popularity", score: 0.5 },
          { name: "followed_users", score: 0.5 },
        ],
      }),
      context(),
    );
    expect(source.primary).toBe("followed_users");
    expect(source.alsoFoundBy).toEqual(["Author/Topic", "Popular"]);
  });

  it("ignores generators without a weight key when working out shares", () => {
    const withExtra = [...DEFAULT_DIAGNOSTICS, diagnostic("post_similarity", 0.5)];
    for (const name of [
      "followed_users",
      "network_likes",
      "two_tower",
      "popularity",
    ]) {
      const { source } = explainPost(
        item({ generators: [{ name, score: 0.5 }] }),
        context({ generatorDiagnostics: withExtra }),
      );
      expect(source.effect).toBe("none");
    }
  });

  it("has no effect without diagnostics or without any positive weight", () => {
    expect(explainPost(item(), context({ generatorDiagnostics: [] })).source.effect).toBe("none");
    expect(
      explainPost(item(), context({ generatorDiagnostics: diagnostics(0, 0, 0, 0) })).source.effect,
    ).toBe("none");
  });

  it("says so when no generator was recorded", () => {
    const { source } = explainPost(item({ generators: [] }), context());
    expect(source.effect).toBe("none");
    expect(source.primary).toBeNull();
    expect(source.text).toBe("No source was recorded for this post.");
  });

  it("has no effect and no setting link outside your feed", () => {
    const { source } = explainPost(
      item(),
      context({ algorithmId: "best-of-friends", generatorDiagnostics: diagnostics(0.9, 0, 0.1, 0) }),
    );
    expect(source.effect).toBe("none");
    expect(source.controls).toEqual([]);
  });
});

describe("Tone step", () => {
  function tone(engaging: number, constructive: number, engagingWeight: number, constructiveWeight: number) {
    return explainPost(
      item({
        modelScores: [
          { name: "heavy_ranker", weight: engagingWeight, score: engaging },
          { name: "perspective", weight: constructiveWeight, score: constructive },
        ],
      }),
      context(),
    ).tone;
  }

  it("is No effect on an even mix, whatever the scores", () => {
    expect(tone(0.9, 0.1, 0.5, 0.5)?.effect).toBe("none");
    expect(tone(0.1, 0.9, 1, 1)?.effect).toBe("none");
  });

  it("raises a post that does well on the side the setting leans toward", () => {
    // 60% constructive, post is 0.3 more constructive: Δ = +0.03
    expect(tone(0.4, 0.7, 0.4, 0.6)?.effect).toBe("raised");
    expect(tone(0.4, 0.7, 0.4, 0.6)?.effect).not.toBe("none");
  });

  it("lowers a post that does badly on the side the setting leans toward", () => {
    // 60% constructive, post is 0.3 more engaging: Δ = −0.03
    expect(tone(0.7, 0.4, 0.4, 0.6)?.effect).toBe("lowered");
  });

  it("switches at ±0.03, not just below", () => {
    expect(tone(0.4, 0.7, 0.4, 0.6)?.effect).toBe("raised");
    expect(tone(0.4, 0.69, 0.4, 0.6)?.effect).toBe("none");
    expect(tone(0.7, 0.4, 0.4, 0.6)?.effect).toBe("lowered");
    expect(tone(0.69, 0.4, 0.4, 0.6)?.effect).toBe("none");
  });

  it("uses the recorded weights as they are, not as fractions of one", () => {
    expect(tone(0.4, 0.7, 2, 3)?.effect).toBe("raised");
    expect(tone(0.4, 0.7, 0, 0)?.effect).toBe("none");
  });

  it("gives each meter a fill and a word", () => {
    const step = tone(0.85, 0.12, 0.5, 0.5);
    expect(step?.engaging).toEqual({ score: 0.85, percent: 85, level: "Very high" });
    expect(step?.constructive?.level).toBe("Very low");
    expect(step?.controls).toEqual(["tone"]);
  });

  it("clamps the fill of a score outside 0–1", () => {
    expect(tone(-0.2, 1.3, 0.5, 0.5)?.engaging?.percent).toBe(0);
    expect(tone(-0.2, 1.3, 0.5, 0.5)?.constructive?.percent).toBe(100);
  });

  it("accepts the empty-history engaging ranker", () => {
    const step = explainPost(
      item({
        modelScores: [
          { name: "heavy_ranker_empty_history", weight: 0.4, score: 0.4 },
          { name: "perspective", weight: 0.6, score: 0.7 },
        ],
      }),
      context(),
    ).tone;
    expect(step?.engaging?.level).toBe("Medium");
    expect(step?.effect).toBe("raised");
  });

  it("shows only the meter that was recorded, and has no effect", () => {
    const step = explainPost(
      item({ modelScores: [{ name: "perspective", weight: 1, score: 0.9 }] }),
      context(),
    ).tone;
    expect(step?.engaging).toBeNull();
    expect(step?.constructive?.level).toBe("Very high");
    expect(step?.effect).toBe("none");
    const none = explainPost(item({ modelScores: [] }), context()).tone;
    expect(none?.engaging).toBeNull();
    expect(none?.constructive).toBeNull();
    expect(none?.effect).toBe("none");
  });
});

describe("primaryGeneratorName", () => {
  it("picks the first generator in the fixed source order", () => {
    expect(
      primaryGeneratorName([{ name: "popularity" }, { name: "network_likes" }, { name: "two_tower" }]),
    ).toBe("network_likes");
    expect(primaryGeneratorName([{ name: "mystery" }, { name: "random_posts" }])).toBe("random_posts");
  });

  it("keeps the first of equals and returns null for none", () => {
    expect(primaryGeneratorName([{ name: "mystery_a" }, { name: "mystery_b" }])).toBe("mystery_a");
    expect(primaryGeneratorName([])).toBeNull();
  });

  it("sorts a copy into the fixed order, keeping ties and unknown names in place", () => {
    const input = [
      { name: "mystery_a" },
      { name: "popularity" },
      { name: "followed_users" },
      { name: "mystery_b" },
    ];
    expect(sortBySourceOrder(input).map((g) => g.name)).toEqual([
      "followed_users",
      "popularity",
      "mystery_a",
      "mystery_b",
    ]);
    expect(input.map((g) => g.name)[0]).toBe("mystery_a");
  });

  it("agrees with the Source step", () => {
    const generators = [
      { name: "popularity", score: 1 },
      { name: "followed_users", score: 1 },
    ];
    expect(explainPost(item({ generators }), context()).source.primary).toBe(
      primaryGeneratorName(generators),
    );
  });
});

describe("Politics step", () => {
  function politics(multiplier: number, topicScore: number | null = 0.9, supportsPolitics = true) {
    return explainPost(
      item({
        politicsAdjustment: {
          setting: 1,
          topicScore,
          scoreMultiplier: multiplier,
          scoreBefore: 0.5,
          scoreAfter: 0.5 * multiplier,
        },
      }),
      context({ supportsPolitics }),
    ).politics;
  }

  it.each([
    [2, "raised"],
    [1.15, "raised"],
    [1.149, "none"],
    [1.05, "none"],
    [1, "none"],
    [0.951, "none"],
    [0.851, "none"],
    [0.85, "lowered"],
    [0.5, "lowered"],
    [0.05, "lowered"],
    [0, "lowered"],
  ])("multiplier %s is %s", (multiplier, effect) => {
    expect(politics(multiplier)?.effect).toBe(effect);
  });

  it("never reports Hidden, because every post on this screen was shown", () => {
    for (const multiplier of [0, 0.01, 0.05]) {
      expect(politics(multiplier)?.effect).toBe("lowered");
    }
  });

  it("names how political the post is", () => {
    expect(politics(1, 0.1)?.level).toBe("Not political");
    expect(politics(1, 0.1)?.text).toBe("This post is rated “Not political”.");
    expect(politics(1, 0.95)?.level).toBe("Very political");
  });

  it.each([
    [0, 4],
    [0.02, 4],
    [0.04, 4],
    [0.05, 5],
    [0.5, 50],
    [0.994, 99],
    [1, 100],
    [1.4, 100],
  ])("fills the politics meter %s to %s percent", (topicScore, percent) => {
    expect(politics(1, topicScore)?.percent).toBe(percent);
    expect(politicsMeterPercent(topicScore)).toBe(percent);
  });

  it("has no meter when the post wasn't rated or has no adjustment", () => {
    expect(politics(1, null)?.percent).toBeNull();
    expect(
      explainPost(item({ politicsAdjustment: null }), context()).politics?.percent,
    ).toBeNull();
  });

  it("says when the post wasn't rated", () => {
    const step = politics(1, null);
    expect(step?.level).toBeNull();
    expect(step?.text).toBe("This post wasn’t rated for politics.");
  });

  it("has no effect and a plain text when no adjustment was recorded", () => {
    const step = explainPost(item({ politicsAdjustment: null }), context()).politics;
    expect(step?.effect).toBe("none");
    expect(step?.level).toBeNull();
    expect(step?.text).toBe("Politics didn’t change this post’s score.");
  });

  it("links to the setting only when the feed has a Politics control", () => {
    expect(politics(1, 0.5, true)?.controls).toEqual(["politics"]);
    expect(politics(1, 0.5, false)?.controls).toEqual([]);
    expect(
      explainPost(item(), context({ supportsPolitics: false })).politics?.controls,
    ).toEqual([]);
  });
});

describe("Variety step", () => {
  function variety(authorPenalty: number, contentPenalty: number) {
    return explainPost(
      item({
        diversification: { relevance: 0.9, score: 0.9, authorPenalty, contentPenalty },
      }),
      context(),
    ).variety;
  }

  it("has no effect without a penalty", () => {
    const step = variety(0, 0);
    expect(step?.effect).toBe("none");
    expect(step?.text).toBe("Variety didn’t change this post’s place.");
  });

  it("lowers a post with a visible author penalty", () => {
    const step = variety(0.1, 0);
    expect(step?.effect).toBe("lowered");
    expect(step?.text).toBe("This post is by the same person as a post higher up, so it ranks lower.");
  });

  it("lowers a post with a visible topic penalty", () => {
    expect(variety(0, 0.08)?.text).toBe(
      "This post is on the same topic as a post higher up, so it ranks lower.",
    );
  });

  it("names both causes when both are visible", () => {
    expect(variety(0.1, 0.2)?.text).toBe(
      "This post is by the same person and on the same topic as posts higher up, so it ranks lower.",
    );
  });

  it("switches at 0.005, not just below", () => {
    expect(variety(0.005, 0)?.effect).toBe("lowered");
    expect(variety(0.0049, 0)?.effect).toBe("none");
    expect(variety(0, 0.005)?.effect).toBe("lowered");
    expect(variety(0.002, 0.0029)?.effect).toBe("none");
  });

  it("names the larger cause when only the sum is big enough", () => {
    expect(variety(0.003, 0.003)?.effect).toBe("lowered");
    expect(variety(0.003, 0.003)?.text).toContain("same person");
    expect(variety(0.003, 0.003)?.text).not.toContain("same topic");
    expect(variety(0.002, 0.004)?.text).toContain("same topic");
    expect(variety(0.002, 0.004)?.text).not.toContain("same person");
  });

  it("never raises", () => {
    for (const [a, c] of [[0, 0], [0.5, 0.5], [0.0001, 0]] as const) {
      expect(variety(a, c)?.effect).not.toBe("raised");
    }
  });

  it("has no effect and says so when no diversification was recorded", () => {
    const step = explainPost(item({ diversification: null }), context()).variety;
    expect(step?.effect).toBe("none");
    expect(step?.text).toBe("No variety adjustment was recorded.");
  });

  it("links to both penalty settings", () => {
    expect(variety(0, 0)?.controls).toEqual(["author", "topic"]);
  });
});

describe("explainPost on Random", () => {
  it("has a Source step only and no match score", () => {
    const explanation = explainPost(
      item({ generators: [{ name: "random_posts", score: null }] }),
      context({ algorithmId: "random" }),
    );
    expect(explanation.showMatchScore).toBe(false);
    expect(explanation.matchScore).toBeNull();
    expect(explanation.source.effect).toBe("none");
    expect(explanation.source.text).toBe("This post was picked at random.");
    expect(explanation.source.controls).toEqual([]);
    expect(explanation.tone).toBeNull();
    expect(explanation.politics).toBeNull();
    expect(explanation.variety).toBeNull();
  });
});

describe("explainPost on the sample fixture", () => {
  it("gives every item four steps and a score", () => {
    const items = transformFeedItems(sampleFixture.items as unknown as ApiFeedItem[]);
    expect(items.length).toBeGreaterThan(0);
    const top = Math.max(...items.map((i) => recordedRankScore(i) ?? 0));
    for (const i of items) {
      const explanation = explainPost(i, context({ topRankScore: top }));
      expect(explanation.showMatchScore).toBe(true);
      expect(explanation.tone).not.toBeNull();
      expect(explanation.politics).not.toBeNull();
      expect(explanation.variety).not.toBeNull();
      // The fixture's penalties are all 0 and has no politics adjustment.
      expect(explanation.variety?.effect).toBe("none");
      expect(explanation.politics?.effect).toBe("none");
    }
  });
});
