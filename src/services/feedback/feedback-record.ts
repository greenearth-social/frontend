import type { FeedbackSurface } from "../../config/runtime-config";
import { FEEDBACK_MAX_LENGTH } from "../../constants/feedback";
import type {
  FeedbackRecord,
  FeedbackRecordInput,
  FeedbackRecordSurface,
  FeedbackSettingsRecord,
} from "./types";

export const FEEDBACK_COLLECTION = "feedback";

/** The same values as PostHog's `feedback_surface`, so the two can be matched. */
export const FEEDBACK_RECORD_SURFACES: Record<FeedbackSurface, FeedbackRecordSurface> = {
  general: "general",
  controls: "controls",
  howItWorks: "how_it_works",
};

/**
 * Builds the Firestore document for a note, in the shape firestore.rules
 * accepts. Each setting is copied by name, so nothing else on the settings
 * object (such as a custom prompt's text) can reach the document.
 * Throws a RangeError for a note the rules would refuse.
 */
export function buildFeedbackRecord(input: FeedbackRecordInput): FeedbackRecord {
  if (!input.note.trim()) {
    throw new RangeError("A feedback note can't be empty.");
  }
  if (input.note.length > FEEDBACK_MAX_LENGTH) {
    throw new RangeError(
      `A feedback note can't be longer than ${String(FEEDBACK_MAX_LENGTH)} characters.`,
    );
  }
  return {
    uid: input.uid,
    note: input.note,
    schema_version: 1,
    surface: FEEDBACK_RECORD_SURFACES[input.surface],
    feed_name: input.feedName,
    settings: input.settings ? settingsRecord(input.settings) : null,
  };
}

function settingsRecord({
  preferences,
  preset,
}: NonNullable<FeedbackRecordInput["settings"]>): FeedbackSettingsRecord {
  const weights = preferences.sourceWeights;
  return {
    source_weights: {
      following: weights.following,
      network_likes: weights.networkLikes,
      authors_topics: weights.authorsTopics,
      popular: weights.popular,
      llm: weights.llm,
    },
    freshness: preferences.freshness,
    politics: preferences.politics,
    purpose: preferences.purpose,
    author_penalty: preferences.authorPenalty,
    topic_penalty: preferences.topicPenalty,
    preset,
  };
}
