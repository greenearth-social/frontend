import type { FeedbackRecord, IFeedbackRecordService } from "../feedback/types";

/** Mock mode stores nothing: each save succeeds without writing anywhere. */
export class MockFeedbackRecordService implements IFeedbackRecordService {
  save(_submissionId: string, _record: FeedbackRecord): Promise<void> {
    return Promise.resolve();
  }
}
