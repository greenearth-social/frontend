import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firestore = vi.hoisted(() => ({
  doc: vi.fn((_db: unknown, collection: string, id: string) => ({ path: `${collection}/${id}` })),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));

vi.mock("firebase/firestore/lite", () => firestore);

import type { Firestore } from "firebase/firestore/lite";
import { FirestoreFeedbackRecordService } from "../services/firebase/firestore-feedback-record-service";
import { FeedbackRecordError, type FeedbackRecord } from "../services/feedback/types";

const db = { type: "firestore-lite" } as unknown as Firestore;
const ID = "0f8e4c2a-1b3d-4e5f-8a9b-0c1d2e3f4a5b";
const record: FeedbackRecord = {
  uid: "did:plc:alice",
  note: "The feed feels too political this week.",
  schema_version: 1,
  surface: "general",
  feed_name: "your-feed",
  settings: null,
};

function service(getDb: () => Firestore | null = () => db) {
  return new FirestoreFeedbackRecordService(getDb);
}

async function failure(promise: Promise<unknown>): Promise<FeedbackRecordError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof FeedbackRecordError)) {
    throw new Error(`Expected a FeedbackRecordError, got ${String(error)}`);
  }
  return error;
}

describe("FirestoreFeedbackRecordService", () => {
  beforeEach(() => {
    firestore.doc.mockClear();
    firestore.setDoc.mockReset();
    firestore.setDoc.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates feedback/{submissionId} with the record and the server's time", async () => {
    await expect(service().save(ID, record)).resolves.toBeUndefined();

    expect(firestore.doc).toHaveBeenCalledWith(db, "feedback", ID);
    expect(firestore.setDoc).toHaveBeenCalledOnce();
    expect(firestore.setDoc).toHaveBeenCalledWith(
      { path: `feedback/${ID}` },
      { ...record, created_at: "SERVER_TIMESTAMP" },
    );
  });

  it("clears its timer once the write is confirmed", async () => {
    vi.useFakeTimers();
    await service().save(ID, record);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times out after 10 seconds", async () => {
    vi.useFakeTimers();
    firestore.setDoc.mockReturnValue(new Promise(() => {}));
    const saving = failure(service().save(ID, record));

    await vi.advanceTimersByTimeAsync(9_999);
    let settled = false;
    void saving.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect((await saving).kind).toBe("timeout");
  });

  it("reports a refusal by the rules as permission-denied", async () => {
    firestore.setDoc.mockRejectedValue(
      Object.assign(new Error("Missing or insufficient permissions."), {
        code: "permission-denied",
      }),
    );
    const error = await failure(service().save(ID, record));
    expect(error.kind).toBe("permission-denied");
    expect(error.message).not.toContain("insufficient");
  });

  it.each([
    ["an offline request", Object.assign(new Error("offline"), { code: "unavailable" })],
    ["an unexpected error", new TypeError("boom")],
    ["a thrown string", "boom"],
  ])("reports %s as other", async (_name, reason) => {
    firestore.setDoc.mockRejectedValue(reason);
    expect((await failure(service().save(ID, record))).kind).toBe("other");
  });

  it("fails without writing when no database is set up", async () => {
    const error = await failure(service(() => null).save(ID, record));
    expect(error.kind).toBe("other");
    expect(firestore.setDoc).not.toHaveBeenCalled();
  });
});
