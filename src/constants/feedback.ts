/**
 * The longest feedback note, in UTF-16 code units: what a textarea's
 * maxlength counts, and what JavaScript's string length returns. Notes are
 * posted to Discord, which allows 2,000 characters per message; 1,600 leaves
 * room for any text the PostHog Discord template adds around the note.
 *
 * firestore.rules repeats this number for the feedback collection. Change
 * both together (a unit test checks that they match).
 */
export const FEEDBACK_MAX_LENGTH = 1600;

/** The character counter appears from 90% of the limit. */
export const FEEDBACK_COUNTER_FROM = (FEEDBACK_MAX_LENGTH * 9) / 10;
