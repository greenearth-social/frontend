import { doc, serverTimestamp, setDoc, type Firestore } from "firebase/firestore/lite";
import { FEEDBACK_COLLECTION } from "../feedback/feedback-record";
import {
  FeedbackRecordError,
  type FeedbackRecord,
  type IFeedbackRecordService,
} from "../feedback/types";

const SAVE_TIMEOUT_MS = 10_000;

/**
 * Creates one `feedback/{submissionId}` document per note. Firestore Lite
 * sends the write once and has no offline queue, so a failure is reported
 * rather than retried silently in the background.
 */
export class FirestoreFeedbackRecordService implements IFeedbackRecordService {
  constructor(
    private readonly getDb: () => Firestore | null,
    private readonly timeoutMs = SAVE_TIMEOUT_MS,
  ) {}

  async save(submissionId: string, record: FeedbackRecord): Promise<void> {
    const db = this.getDb();
    if (!db) {
      throw new FeedbackRecordError("other", "Feedback storage is not set up.");
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new FeedbackRecordError("timeout", "Saving the feedback note timed out."));
      }, this.timeoutMs);
    });
    // The write can't be cancelled: after a timeout it may still land.
    const write = setDoc(doc(db, FEEDBACK_COLLECTION, submissionId), {
      ...record,
      created_at: serverTimestamp(),
    });

    try {
      await Promise.race([write, timedOut]);
    } catch (error) {
      throw toRecordError(error);
    } finally {
      clearTimeout(timer);
    }
  }
}

function toRecordError(error: unknown): FeedbackRecordError {
  if (error instanceof FeedbackRecordError) return error;
  const code =
    typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (code === "permission-denied") {
    return new FeedbackRecordError("permission-denied", "Firestore refused the feedback note.");
  }
  return new FeedbackRecordError("other", "The feedback note could not be saved.");
}
