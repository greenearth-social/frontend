import type { FeedbackSurface } from "../../config/runtime-config";
import type { AlgorithmId } from "../../constants/algorithms";
import type { Preferences, PresetKey } from "../types";

export type FeedbackMode = "posthog" | "test" | "unavailable";

export interface FeedbackSnapshotContext {
  requestId: string;
  feedName: string;
  generatedAt: string;
  storedItemCount: number;
  displayedItemCount: number;
  publiclyFilteredCount: number;
  unavailableCount: number;
}

export interface FeedbackSubmission {
  submissionId: string;
  distinctId: string;
  surface: FeedbackSurface;
  response: string;
  appRoute: string;
  feedName: AlgorithmId;
  feedLabel: string;
  apiReleaseSha: string | null;
  // No settings here: they go to the Firestore record only (#173).
  snapshot: FeedbackSnapshotContext | null;
}

export interface FeedbackEventPayload {
  event: "survey sent";
  distinct_id: string;
  properties: Record<string, string | number | boolean | null>;
}

export interface FeedbackSubmitResult {
  sent: boolean;
  payload: FeedbackEventPayload;
}

// ---------------------------------------------------------------------------
// Feedback records: one Firestore document per note, in `feedback/{id}`.
// The document id is the submission id that PostHog's event also carries.
// firestore.rules accepts exactly this shape; change both together.
// ---------------------------------------------------------------------------

/** The surface as PostHog's `feedback_surface` writes it. */
export type FeedbackRecordSurface = "general" | "controls" | "how_it_works";

/** The sender's settings for the feed the note is about. */
export interface FeedbackSettingsRecord {
  source_weights: {
    following: number;
    network_likes: number;
    authors_topics: number;
    popular: number;
    llm: number;
  };
  freshness: number;
  politics: number;
  purpose: number;
  author_penalty: number;
  topic_penalty: number;
  preset: PresetKey | null;
}

/** The document, without `created_at`, which the service sets to server time. */
export interface FeedbackRecord {
  uid: string;
  note: string;
  schema_version: 1;
  surface: FeedbackRecordSurface;
  feed_name: AlgorithmId;
  settings: FeedbackSettingsRecord | null;
}

export interface FeedbackRecordInput {
  uid: string;
  note: string;
  surface: FeedbackSurface;
  feedName: AlgorithmId;
  /**
   * The saved settings. null when they haven't loaded, so the defaults shown
   * before loading are never stored as if they were the sender's.
   */
  settings: { preferences: Preferences; preset: PresetKey | null } | null;
}

export type FeedbackRecordErrorKind = "timeout" | "permission-denied" | "other";

/**
 * A failed save. After a "timeout" the write may still land later; a retry
 * with the same id then gets "permission-denied", because the rules refuse
 * a second write to an existing note.
 */
export class FeedbackRecordError extends Error {
  constructor(
    readonly kind: FeedbackRecordErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "FeedbackRecordError";
  }
}

export interface IFeedbackRecordService {
  /** Creates `feedback/{submissionId}`. Rejects with a FeedbackRecordError. */
  save(submissionId: string, record: FeedbackRecord): Promise<void>;
}

export interface IFeedbackService {
  readonly mode: FeedbackMode;
  readonly unavailableReason: string | null;
  unavailableReasonFor(surface: FeedbackSurface): string | null;
  submit(submission: FeedbackSubmission): Promise<FeedbackSubmitResult>;
}
