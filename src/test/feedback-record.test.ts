import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FEEDBACK_COUNTER_FROM, FEEDBACK_MAX_LENGTH } from "../constants/feedback";
import { buildFeedbackRecord } from "../services/feedback/feedback-record";
import type { FeedbackRecordInput } from "../services/feedback/types";
import type { Preferences } from "../services/types";

const preferences: Preferences = {
  sourceWeights: {
    following: 0.3,
    networkLikes: 0.2,
    authorsTopics: 0.25,
    popular: 0.15,
    llm: 0.1,
  },
  freshness: 4,
  politics: 1.5,
  purpose: 0.75,
  authorPenalty: 0.6,
  topicPenalty: 0.8,
  llmFilter: 1,
};

function input(overrides: Partial<FeedbackRecordInput> = {}): FeedbackRecordInput {
  return {
    uid: "did:plc:alice",
    note: "The feed feels too political this week.",
    surface: "general",
    feedName: "your-feed",
    settings: { preferences, preset: "calmer" },
    ...overrides,
  };
}

describe("feedback limit", () => {
  it("is 1,600, with the counter from 90%", () => {
    expect(FEEDBACK_MAX_LENGTH).toBe(1600);
    expect(FEEDBACK_COUNTER_FROM).toBe(1440);
  });

  it("matches the limit in firestore.rules", () => {
    // Vitest runs from the repository root, where firestore.rules lives.
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
    expect(rules).toContain(`data.note.size() <= ${String(FEEDBACK_MAX_LENGTH)}`);
  });
});

describe("buildFeedbackRecord", () => {
  it("builds the document firestore.rules accepts", () => {
    expect(buildFeedbackRecord(input())).toEqual({
      uid: "did:plc:alice",
      note: "The feed feels too political this week.",
      schema_version: 1,
      surface: "general",
      feed_name: "your-feed",
      settings: {
        source_weights: {
          following: 0.3,
          network_likes: 0.2,
          authors_topics: 0.25,
          popular: 0.15,
          llm: 0.1,
        },
        freshness: 4,
        politics: 1.5,
        purpose: 0.75,
        author_penalty: 0.6,
        topic_penalty: 0.8,
        preset: "calmer",
      },
    });
  });

  it("stores null, not defaults, when the settings haven't loaded", () => {
    expect(buildFeedbackRecord(input({ settings: null })).settings).toBeNull();
  });

  it("keeps a missing preset as null", () => {
    expect(
      buildFeedbackRecord(input({ settings: { preferences, preset: null } })).settings?.preset,
    ).toBeNull();
  });

  it.each([
    ["general", "general"],
    ["controls", "controls"],
    ["howItWorks", "how_it_works"],
  ] as const)("writes the %s surface as PostHog does: %s", (surface, stored) => {
    expect(buildFeedbackRecord(input({ surface })).surface).toBe(stored);
  });

  it("copies only the named settings, never a custom prompt's text", () => {
    const withPrompt = {
      ...preferences,
      prompt: "Show me more posts about birds",
      llmPrompt: { promptKey: "k1", prompt: "Show me more posts about birds" },
    } as Preferences;

    const record = buildFeedbackRecord(input({ settings: { preferences: withPrompt, preset: null } }));

    expect(Object.keys(record.settings ?? {}).sort()).toEqual([
      "author_penalty",
      "freshness",
      "politics",
      "preset",
      "purpose",
      "source_weights",
      "topic_penalty",
    ]);
    expect(JSON.stringify(record)).not.toContain("birds");
  });

  it("keeps the note exactly as given", () => {
    expect(buildFeedbackRecord(input({ note: "  Line one\nline two " })).note).toBe(
      "  Line one\nline two ",
    );
  });

  it("accepts a note at the limit, also when emoji fill it", () => {
    const emoji = "😀".repeat(FEEDBACK_MAX_LENGTH / 2);
    expect(buildFeedbackRecord(input({ note: emoji })).note).toBe(emoji);
    expect(buildFeedbackRecord(input({ note: "a".repeat(FEEDBACK_MAX_LENGTH) })).note).toHaveLength(
      FEEDBACK_MAX_LENGTH,
    );
  });

  it.each([
    ["empty", ""],
    ["blank", "  \n\t "],
    ["over the limit", "a".repeat(FEEDBACK_MAX_LENGTH + 1)],
  ])("refuses a note that is %s", (_name, note) => {
    expect(() => buildFeedbackRecord(input({ note }))).toThrow(RangeError);
  });
});
