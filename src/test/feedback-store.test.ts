import { afterEach, describe, expect, it, vi } from "vitest";
import { FEEDBACK_MAX_LENGTH } from "../constants/feedback";
import {
  FeedbackRecordError,
  type FeedbackRecord,
  type FeedbackSubmission,
  type FeedbackSubmitResult,
} from "../services/feedback/types";
import type { RootStore } from "../stores/root-store";
import { FeedbackStore } from "../stores/feedback-store";

type FeedName = "your-feed" | "best-of-friends" | "random";

const BASE_VALUES = {
  sourceWeights: {
    following: 0.3,
    networkLikes: 0.2,
    authorsTopics: 0.25,
    popular: 0.25,
    llm: 0,
  },
  freshness: 5,
  politics: 1,
  purpose: 0.5,
  authorPenalty: 0.6,
  topicPenalty: 0.4,
};

// Firestore and PostHog are both mocked: nothing here reaches a network.
function makeRoot(currentRequestId: string | null = null) {
  const calls: string[] = [];
  const save = vi.fn((_id: string, _record: FeedbackRecord) => {
    calls.push("record");
    return Promise.resolve();
  });
  const submit = vi.fn(
    (submission: FeedbackSubmission): Promise<FeedbackSubmitResult> => {
      calls.push("event");
      return Promise.resolve({
        sent: true,
        payload: {
          event: "survey sent",
          distinct_id: submission.distinctId,
          properties: { feedback_submission_id: submission.submissionId },
        },
      });
    },
  );
  const preferencesStore = {
    hasLoaded: true,
    load: vi.fn(() => Promise.resolve()),
    valuesFor(feedName: FeedName) {
      if (feedName === "best-of-friends") return { ...BASE_VALUES, freshness: 2, purpose: 0.65 };
      if (feedName === "random") return { ...BASE_VALUES, freshness: 1, purpose: 0.5 };
      return { ...BASE_VALUES, politics: 0 };
    },
    presetFor: vi.fn((feedName: FeedName) => (feedName === "your-feed" ? "calmer" : null)),
  };
  const feedbackService = {
    mode: "test",
    unavailableReason: null,
    unavailableReasonFor: vi.fn().mockReturnValue(null),
    submit,
  };
  const root = {
    authStore: { currentUser: { uid: "did:plc:alice" } },
    feedStore: {
      currentRequestId,
      currentApiReleaseSha: "api-sha",
      feedList: [
        {
          requestId: "greenearth-request",
          feedName: "your-feed",
          generatedAt: "2026-08-01T10:00:00Z",
          apiReleaseSha: "greenearth-api-sha",
        },
        {
          requestId: "friends-request",
          feedName: "best-of-friends",
          generatedAt: "2026-08-01T11:00:00Z",
          apiReleaseSha: "friends-api-sha",
        },
      ],
      filteringCountsByRequest: {
        "friends-request": {
          storedItemCount: 30,
          displayedItemCount: 25,
          publiclyFilteredCount: 3,
          unavailableCount: 2,
        },
      },
    },
    preferencesStore,
    services: {
      feedbackService,
      feedbackRecordService: { save },
    },
  } as unknown as RootStore;
  return { root, submit, save, calls, preferencesStore, feedbackService };
}

function sentSubmission(submit: ReturnType<typeof makeRoot>["submit"], call = 0) {
  const sent = submit.mock.calls[call]?.[0];
  if (!sent) throw new Error(`No PostHog submission ${String(call)}`);
  return sent;
}

function savedRecord(save: ReturnType<typeof makeRoot>["save"], call = 0) {
  const args = save.mock.calls[call];
  if (!args) throw new Error(`No Firestore save ${String(call)}`);
  return { id: args[0], record: args[1] };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("FeedbackStore snapshot context", () => {
  it("sends the explicit selected feed with its matching snapshot", async () => {
    window.location.hash = "/settings";
    const { root, submit } = makeRoot("friends-request");

    await new FeedbackStore(root).submit("controls", "Let me tune this feed.", "best-of-friends");

    const sent = sentSubmission(submit);
    expect(sent).toMatchObject({
      distinctId: "did:plc:alice",
      surface: "controls",
      appRoute: "/settings",
      feedName: "best-of-friends",
      feedLabel: "Best of Friends",
      apiReleaseSha: "friends-api-sha",
      snapshot: {
        requestId: "friends-request",
        feedName: "best-of-friends",
      },
    });
    expect(sent.submissionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent).not.toHaveProperty("preferences");
  });

  it("does not attach the current snapshot when another feed is selected", async () => {
    const { root, submit } = makeRoot("greenearth-request");

    await new FeedbackStore(root).submit("general", "Random feedback.", "random");

    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        feedName: "random",
        feedLabel: "Random",
        apiReleaseSha: null,
        snapshot: null,
      }),
    );
  });

  it("uses the selected feed summary API SHA without attaching another feed's snapshot", async () => {
    const { root, submit } = makeRoot("greenearth-request");

    await new FeedbackStore(root).submit(
      "howItWorks",
      "How does this feed work?",
      "best-of-friends",
    );

    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        feedName: "best-of-friends",
        apiReleaseSha: "friends-api-sha",
        snapshot: null,
      }),
    );
  });
});

describe("FeedbackStore write path", () => {
  it("saves the record first, then sends to PostHog, with the same id", async () => {
    const { root, submit, save, calls } = makeRoot();

    const result = await new FeedbackStore(root).submit(
      "general",
      "Love it.",
      "your-feed",
    );

    expect(calls).toEqual(["record", "event"]);
    const { id } = savedRecord(save);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(sentSubmission(submit).submissionId).toBe(id);
    expect(result.sent).toBe(true);
  });

  it("does not send to PostHog until the record is saved", async () => {
    const { root, submit, save } = makeRoot();
    let finishSave: () => void = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        }),
    );

    const pending = new FeedbackStore(root).submit("general", "Love it.", "your-feed");
    await vi.waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    expect(submit).not.toHaveBeenCalled();

    finishSave();
    await pending;
    expect(submit).toHaveBeenCalledOnce();
  });

  it("stores the selected feed's loaded settings and preset", async () => {
    const { root, save, preferencesStore } = makeRoot();

    await new FeedbackStore(root).submit("controls", "Politics feedback.", "your-feed");

    expect(preferencesStore.load).toHaveBeenCalledOnce();
    expect(savedRecord(save).record).toEqual({
      uid: "did:plc:alice",
      note: "Politics feedback.",
      schema_version: 1,
      surface: "controls",
      feed_name: "your-feed",
      settings: {
        source_weights: {
          following: 0.3,
          network_likes: 0.2,
          authors_topics: 0.25,
          popular: 0.25,
          llm: 0,
        },
        freshness: 5,
        politics: 0,
        purpose: 0.5,
        author_penalty: 0.6,
        topic_penalty: 0.4,
        preset: "calmer",
      },
    });
  });

  it("waits for the settings to load before saving", async () => {
    const { root, save, submit, preferencesStore } = makeRoot();
    let finishLoad: () => void = () => {};
    preferencesStore.hasLoaded = false;
    preferencesStore.load.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishLoad = () => {
            preferencesStore.hasLoaded = true;
            resolve();
          };
        }),
    );

    const pending = new FeedbackStore(root).submit("general", "Hello.", "best-of-friends");
    await Promise.resolve();
    expect(save).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();

    finishLoad();
    await pending;
    expect(savedRecord(save).record.settings).toMatchObject({ freshness: 2, purpose: 0.65 });
  });

  it("stores settings: null when the settings can't load, never the defaults", async () => {
    const { root, save, submit, preferencesStore } = makeRoot();
    preferencesStore.hasLoaded = false;

    await new FeedbackStore(root).submit("general", "Hello.", "your-feed");

    expect(savedRecord(save).record.settings).toBeNull();
    expect(submit).toHaveBeenCalledOnce();
  });

  it("stores settings: null when loading the settings hangs", async () => {
    vi.useFakeTimers();
    const { root, save, preferencesStore } = makeRoot();
    preferencesStore.hasLoaded = false;
    preferencesStore.load.mockReturnValueOnce(new Promise<void>(() => {}));

    const pending = new FeedbackStore(root).submit("general", "Hello.", "your-feed");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(savedRecord(save).record.settings).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["blank", "   "],
    ["over the limit", "x".repeat(FEEDBACK_MAX_LENGTH + 1)],
  ])("sends nothing anywhere when the record can't be built (%s)", async (_label, note) => {
    const { root, save, submit } = makeRoot();

    await expect(new FeedbackStore(root).submit("general", note, "your-feed")).rejects.toThrow(
      RangeError,
    );

    expect(save).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when signed out", async () => {
    const { root, save, submit } = makeRoot();
    (root.authStore as { currentUser: unknown }).currentUser = null;

    await expect(
      new FeedbackStore(root).submit("general", "Hello.", "your-feed"),
    ).rejects.toThrow("Sign in to send feedback.");

    expect(save).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("stores nothing when PostHog feedback is unavailable on this surface", async () => {
    const { root, save, submit, feedbackService } = makeRoot();
    feedbackService.unavailableReasonFor.mockReturnValue("Feedback is temporarily unavailable.");

    await expect(
      new FeedbackStore(root).submit("general", "Hello.", "your-feed"),
    ).rejects.toThrow("Feedback is temporarily unavailable.");

    expect(save).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends a second, separate note with a new id", async () => {
    const { root, save } = makeRoot();
    const store = new FeedbackStore(root);

    await store.submit("general", "Hello.", "your-feed");
    await store.submit("general", "Hello.", "your-feed");

    expect(save).toHaveBeenCalledTimes(2);
    expect(savedRecord(save, 1).id).not.toBe(savedRecord(save, 0).id);
  });

  it("saves once when the same note is submitted twice while sending", async () => {
    const { root, save, submit } = makeRoot();
    const store = new FeedbackStore(root);

    const first = store.submit("general", "Hello.", "your-feed");
    const second = store.submit("general", "Hello.", "your-feed");
    await Promise.all([first, second]);

    expect(second).toBe(first);
    expect(save).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
  });
});

describe("FeedbackStore retries", () => {
  it("retries only PostHog, with the same id, when the record was saved", async () => {
    const { root, save, submit } = makeRoot();
    submit.mockRejectedValueOnce(new Error("We couldn't confirm your feedback was received."));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't confirm your feedback was received.",
    );
    expect(save).toHaveBeenCalledOnce();

    await expect(store.submit("general", "Keep me.", "your-feed")).resolves.toMatchObject({
      sent: true,
    });
    expect(save).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledTimes(2);
    expect(sentSubmission(submit, 1)).toBe(sentSubmission(submit, 0));
    expect(sentSubmission(submit, 1).submissionId).toBe(savedRecord(save).id);
  });

  it("still sends to PostHog when the record fails, then retries only the record", async () => {
    const { root, save, submit, calls } = makeRoot();
    save.mockRejectedValueOnce(new FeedbackRecordError("other", "boom"));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't save your feedback.",
    );
    expect(calls).toEqual(["event"]);

    await expect(store.submit("general", "Keep me.", "your-feed")).resolves.toMatchObject({
      sent: true,
    });
    expect(calls).toEqual(["event", "record"]);
    expect(submit).toHaveBeenCalledOnce();
    expect(savedRecord(save, 1).id).toBe(sentSubmission(submit).submissionId);
    expect(savedRecord(save, 1).id).toBe(savedRecord(save, 0).id);
  });

  it("retries both with the same id when both failed", async () => {
    const { root, save, submit } = makeRoot();
    save.mockRejectedValueOnce(new FeedbackRecordError("other", "boom"));
    submit.mockRejectedValueOnce(new Error("offline"));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't save your feedback.",
    );
    await store.submit("general", "Keep me.", "your-feed");

    expect(save).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(2);
    const ids = new Set([
      savedRecord(save, 0).id,
      savedRecord(save, 1).id,
      sentSubmission(submit, 0).submissionId,
      sentSubmission(submit, 1).submissionId,
    ]);
    expect(ids.size).toBe(1);
  });

  it("counts permission-denied after a timeout as saved", async () => {
    const { root, save, submit } = makeRoot();
    save
      .mockRejectedValueOnce(new FeedbackRecordError("timeout", "timed out"))
      .mockRejectedValueOnce(new FeedbackRecordError("permission-denied", "exists"));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't confirm your feedback was saved in time.",
    );
    await expect(store.submit("general", "Keep me.", "your-feed")).resolves.toMatchObject({
      sent: true,
    });

    expect(save).toHaveBeenCalledTimes(2);
    expect(savedRecord(save, 1).id).toBe(savedRecord(save, 0).id);
    expect(submit).toHaveBeenCalledOnce();

    // The note is done: a third send is a new note, not another retry.
    await store.submit("general", "Keep me.", "your-feed");
    expect(savedRecord(save, 2).id).not.toBe(savedRecord(save, 0).id);
  });

  it("treats permission-denied without an earlier timeout as a failure", async () => {
    const { root, save } = makeRoot();
    save.mockRejectedValue(new FeedbackRecordError("permission-denied", "refused"));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't save your feedback.",
    );
    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow(
      "We couldn't save your feedback.",
    );
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("keeps the first attempt's record and settings on retry", async () => {
    const { root, save, preferencesStore } = makeRoot();
    save.mockRejectedValueOnce(new FeedbackRecordError("other", "boom"));
    preferencesStore.hasLoaded = false;
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "Keep me.", "your-feed")).rejects.toThrow();
    preferencesStore.hasLoaded = true;
    await store.submit("general", "Keep me.", "your-feed");

    expect(preferencesStore.load).toHaveBeenCalledOnce();
    expect(savedRecord(save, 1).record).toBe(savedRecord(save, 0).record);
    expect(savedRecord(save, 1).record.settings).toBeNull();
  });

  it("starts a new note with a new id when the text changed after a failure", async () => {
    const { root, save } = makeRoot();
    save.mockRejectedValueOnce(new FeedbackRecordError("other", "boom"));
    const store = new FeedbackStore(root);

    await expect(store.submit("general", "First try.", "your-feed")).rejects.toThrow();
    await store.submit("general", "First try, edited.", "your-feed");

    expect(savedRecord(save, 1).id).not.toBe(savedRecord(save, 0).id);
    expect(savedRecord(save, 1).record.note).toBe("First try, edited.");
  });
});
