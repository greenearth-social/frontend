import type { FeedbackSurface } from "../config/runtime-config";
import { ALGORITHMS, type AlgorithmId } from "../constants/algorithms";
import { buildFeedbackRecord } from "../services/feedback/feedback-record";
import {
  FeedbackRecordError,
  type FeedbackRecord,
  type FeedbackRecordInput,
  type FeedbackSnapshotContext,
  type FeedbackSubmission,
  type FeedbackSubmitResult,
} from "../services/feedback/types";
import type { RootStore } from "./root-store";

// The preferences request has no timeout of its own. A note never waits on it
// for longer than the saves themselves may take; it is then sent without settings.
const SETTINGS_WAIT_MS = 10_000;

const SIGN_IN_ERROR = "Sign in to send feedback.";
const STILL_SENDING_ERROR = "Your feedback is still sending.";
const RECORD_TIMEOUT_ERROR =
  "We couldn't confirm your feedback was saved in time. Your feedback is still here. Please try again.";
const RECORD_ERROR = "We couldn't save your feedback. Your feedback is still here. Please try again.";
const DELIVERY_ERROR = "We couldn't send your feedback. Please try again.";

/**
 * A note that is not fully sent yet. A retry of the same note reuses it: the
 * same submission id, and only the saves that haven't finished.
 */
interface PendingNote {
  key: string;
  submission: FeedbackSubmission;
  record: FeedbackRecord;
  recordSaved: boolean;
  // After a timeout the first write may still land, so a later
  // "permission-denied" on the same id means it did (the rules refuse overwrites).
  recordTimedOut: boolean;
  eventResult: FeedbackSubmitResult | null;
}

export class FeedbackStore {
  private pending: PendingNote | null = null;
  private inFlight: { key: string; promise: Promise<FeedbackSubmitResult> } | null = null;

  constructor(private root: RootStore) {}

  get mode() {
    return this.root.services.feedbackService.mode;
  }

  get unavailableReason() {
    return this.root.services.feedbackService.unavailableReason;
  }

  unavailableReasonFor(surface: FeedbackSurface): string | null {
    return this.root.services.feedbackService.unavailableReasonFor(surface);
  }

  /**
   * Saves the note to Firestore with the sender's settings, then sends it to
   * PostHog without them. Resolves only when both have succeeded. On a
   * failure the note stays pending, and submitting the same note again
   * retries only the part that is missing.
   */
  submit(
    surface: FeedbackSurface,
    response: string,
    feedName: AlgorithmId,
  ): Promise<FeedbackSubmitResult> {
    const user = this.root.authStore.currentUser;
    if (!user) return Promise.reject(new Error(SIGN_IN_ERROR));
    // Nothing is stored for a note that PostHog can't receive.
    const unavailable = this.unavailableReasonFor(surface);
    if (unavailable) return Promise.reject(new Error(unavailable));

    const key = JSON.stringify([user.uid, surface, feedName, response]);
    if (this.inFlight) {
      return this.inFlight.key === key
        ? this.inFlight.promise
        : Promise.reject(new Error(STILL_SENDING_ERROR));
    }
    const promise = this.#send(key, user.uid, surface, response, feedName).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = { key, promise };
    return promise;
  }

  async #send(
    key: string,
    uid: string,
    surface: FeedbackSurface,
    response: string,
    feedName: AlgorithmId,
  ): Promise<FeedbackSubmitResult> {
    let note = this.pending?.key === key ? this.pending : null;
    if (!note) {
      const settings = await this.#loadedSettings(feedName);
      if (this.root.authStore.currentUser?.uid !== uid) throw new Error(SIGN_IN_ERROR);
      // Throws for a note the rules would refuse, before anything is sent.
      const record = buildFeedbackRecord({ uid, note: response, surface, feedName, settings });
      note = {
        key,
        submission: this.#submission(uid, surface, response, feedName),
        record,
        recordSaved: false,
        recordTimedOut: false,
        eventResult: null,
      };
      this.pending = note;
    }
    const { submissionId } = note.submission;

    let recordError: FeedbackRecordError | null = null;
    if (!note.recordSaved) {
      try {
        await this.root.services.feedbackRecordService.save(submissionId, note.record);
        note.recordSaved = true;
      } catch (error) {
        const failure =
          error instanceof FeedbackRecordError
            ? error
            : new FeedbackRecordError("other", "The feedback note could not be saved.");
        if (failure.kind === "permission-denied" && note.recordTimedOut) {
          note.recordSaved = true;
        } else {
          if (failure.kind === "timeout") note.recordTimedOut = true;
          recordError = failure;
        }
      }
    }

    // PostHog is tried even when the record failed, so the team still gets
    // the note; a retry then saves only the record.
    let eventError: unknown = null;
    let eventResult = note.eventResult;
    if (!eventResult) {
      try {
        eventResult = await this.root.services.feedbackService.submit(note.submission);
        note.eventResult = eventResult;
      } catch (error) {
        eventError = error;
      }
    }

    if (recordError) {
      throw new Error(recordError.kind === "timeout" ? RECORD_TIMEOUT_ERROR : RECORD_ERROR);
    }
    if (!eventResult) {
      throw eventError instanceof Error ? eventError : new Error(DELIVERY_ERROR);
    }
    if (this.pending === note) this.pending = null;
    return eventResult;
  }

  /**
   * The sender's saved settings for the feed, or null when they couldn't be
   * loaded: the defaults shown before loading are never sent as theirs.
   */
  async #loadedSettings(feedName: AlgorithmId): Promise<FeedbackRecordInput["settings"]> {
    const preferences = this.root.preferencesStore;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<false>((resolve) => {
      timer = setTimeout(() => {
        resolve(false);
      }, SETTINGS_WAIT_MS);
    });
    const finished = preferences.load().then(
      () => true,
      () => false,
    );
    try {
      await Promise.race([finished, timedOut]);
    } finally {
      clearTimeout(timer);
    }
    if (!preferences.hasLoaded) return null;
    return {
      preferences: preferences.valuesFor(feedName),
      preset: preferences.presetFor(feedName),
    };
  }

  #submission(
    uid: string,
    surface: FeedbackSurface,
    response: string,
    feedName: AlgorithmId,
  ): FeedbackSubmission {
    const currentRequestId = this.root.feedStore.currentRequestId;
    const currentSummary = currentRequestId
      ? this.root.feedStore.feedList.find((feed) => feed.requestId === currentRequestId)
      : undefined;
    const requestId = currentSummary?.feedName === feedName ? currentRequestId : null;
    const summary = requestId
      ? this.root.feedStore.feedList.find((feed) => feed.requestId === requestId)
      : undefined;
    const filtering = requestId
      ? this.root.feedStore.filteringCountsByRequest[requestId]
      : undefined;
    const latestSummaryForFeed = this.root.feedStore.feedList
      .filter((feed) => feed.feedName === feedName)
      .reduce<(typeof this.root.feedStore.feedList)[number] | undefined>(
        (latest, feed) => (!latest || feed.generatedAt > latest.generatedAt ? feed : latest),
        undefined,
      );
    const apiReleaseSha =
      (requestId ? summary?.apiReleaseSha : latestSummaryForFeed?.apiReleaseSha) ?? null;
    const snapshot: FeedbackSnapshotContext | null =
      requestId && summary && filtering
        ? {
            requestId,
            feedName: summary.feedName,
            generatedAt: summary.generatedAt,
            storedItemCount: filtering.storedItemCount,
            displayedItemCount: filtering.displayedItemCount,
            publiclyFilteredCount: filtering.publiclyFilteredCount,
            unavailableCount: filtering.unavailableCount,
          }
        : null;
    const route = window.location.hash.slice(1).split("?")[0] || "/feed";

    return {
      submissionId: globalThis.crypto.randomUUID(),
      distinctId: uid,
      surface,
      response,
      appRoute: route,
      feedName,
      feedLabel: ALGORITHMS[feedName].label,
      apiReleaseSha,
      snapshot,
    };
  }
}
