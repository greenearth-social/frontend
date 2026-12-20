// @vitest-environment node
/**
 * Security-rule tests for the feedback collection (#173).
 *
 * They need the Firestore emulator, and are skipped without it (as in CI).
 * They load firestore.rules into a separate demo project, so they never read
 * or change the dev environment's own project. From internal-tools/devenv:
 *
 *   ./devctl exec frontend env FIRESTORE_EMULATOR_HOST=firebase:18080 \
 *     npx vitest run src/test/firestore-rules.test.ts
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import {
  Timestamp,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  type Firestore,
} from "firebase/firestore/lite";
import { buildFeedbackRecord } from "../services/feedback/feedback-record";
import { FeedbackRecordError, type FeedbackRecordInput } from "../services/feedback/types";
import { FirestoreFeedbackRecordService } from "../services/firebase/firestore-feedback-record-service";

const PROJECT_ID = "demo-mysky-rules";
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? "";
const NOTE_LIMIT = 1600;

const ALICE = "did:plc:alice0000000000000000000";
const BOB = "did:plc:bob000000000000000000000";

const FIELDS = [
  "uid",
  "note",
  "created_at",
  "schema_version",
  "surface",
  "feed_name",
  "settings",
] as const;

type Overrides = Record<string, unknown>;

function validSettings(overrides: Overrides = {}): Overrides {
  return {
    source_weights: {
      following: 0.3,
      network_likes: 0.2,
      authors_topics: 0.25,
      popular: 0.25,
      llm: 0,
    },
    freshness: 5,
    politics: 0.5,
    purpose: 0.5,
    author_penalty: 0.7,
    topic_penalty: 0.7,
    preset: "balanced",
    ...overrides,
  };
}

function validNote(overrides: Overrides = {}): Overrides {
  return {
    uid: ALICE,
    note: "The feed feels too political this week.",
    created_at: serverTimestamp(),
    schema_version: 1,
    surface: "general",
    feed_name: "your-feed",
    settings: validSettings(),
    ...overrides,
  };
}

function emulatorUrl(path: string): string {
  return `http://${EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}${path}`;
}

async function loadRules(): Promise<void> {
  const content = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
  const response = await fetch(emulatorUrl(":securityRules"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content }] } }),
  });
  const body = (await response.json()) as {
    issues?: { severity?: string; description?: string }[];
  };
  const errors = (body.issues ?? []).filter((issue) => issue.severity === "ERROR");
  if (!response.ok || errors.length > 0) {
    throw new Error(
      `The emulator refused firestore.rules: ${JSON.stringify(errors.length ? errors : body)}`,
    );
  }
}

async function clearDemoProject(): Promise<void> {
  const response = await fetch(emulatorUrl("/databases/(default)/documents"), {
    method: "DELETE",
  });
  if (!response.ok) throw new Error(`Could not clear ${PROJECT_ID}: ${String(response.status)}`);
}

const apps: FirebaseApp[] = [];

function client(uid: string | null): Firestore {
  const app = initializeApp(
    { projectId: PROJECT_ID, apiKey: "demo-key" },
    `rules-test-${String(apps.length)}`,
  );
  apps.push(app);
  const db = getFirestore(app);
  const [host = "", port = ""] = EMULATOR_HOST.split(":");
  if (uid) {
    connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { user_id: uid } });
  } else {
    connectFirestoreEmulator(db, host, Number(port));
  }
  return db;
}

async function expectDenied(request: Promise<unknown>): Promise<void> {
  await expect(request).rejects.toMatchObject({ code: "permission-denied" });
}

describe.skipIf(!EMULATOR_HOST)("feedback rules (Firestore emulator)", () => {
  let alice: Firestore;
  let bob: Firestore;
  let signedOut: Firestore;
  let notADid: Firestore;

  function create(db: Firestore, data: Overrides, id: string = crypto.randomUUID()) {
    return setDoc(doc(db, "feedback", id), data);
  }

  beforeAll(async () => {
    // Every refused request would otherwise print a full stack trace.
    setLogLevel("silent");
    await loadRules();
    alice = client(ALICE);
    bob = client(BOB);
    signedOut = client(null);
    notADid = client("mock-user-1");
  });

  beforeEach(async () => {
    await clearDemoProject();
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => deleteApp(app)));
  });

  it("keeps grants, pending work, deletion metadata and audits private", async () => {
    for (const name of ["oauth_grants","oauth_pending","oauth_revocations","account_deletions"]) {
      const ref = doc(alice, name, ALICE);
      await expectDenied(getDoc(ref));
      await expectDenied(setDoc(ref, {paused:false}));
      await expectDenied(deleteDoc(ref));
    }
  });

  it("suppresses direct feedback and identified analytics only for the paused account", async () => {
    const access = doc(alice, "collection_access", ALICE);
    expect((await getDoc(access)).exists()).toBe(false);
    const url = `http://${EMULATOR_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/account_deletions/${ALICE}`;
    const res = await fetch(url, {method:"PATCH", headers:{Authorization:"Bearer owner","Content-Type":"application/json"},
      body: JSON.stringify({fields:{paused:{booleanValue:true}}})});
    expect(res.ok).toBe(true);
    await expectDenied(getDoc(access));
    await expectDenied(create(alice,validNote()));
    await expect(create(bob,validNote({uid:BOB}))).resolves.toBeUndefined();
  });

  describe("accepts", () => {
    it("a valid note from its signed-in sender", async () => {
      await expect(create(alice, validNote())).resolves.toBeUndefined();
    });

    it("a note without settings, when they couldn't be loaded", async () => {
      await expect(create(alice, validNote({ settings: null }))).resolves.toBeUndefined();
    });

    it("settings with no preset", async () => {
      await expect(
        create(alice, validNote({ settings: validSettings({ preset: null }) })),
      ).resolves.toBeUndefined();
    });

    it("every surface and feed", async () => {
      for (const surface of ["general", "controls", "how_it_works"]) {
        for (const feedName of ["your-feed", "best-of-friends", "random"]) {
          await expect(
            create(alice, validNote({ surface, feed_name: feedName })),
          ).resolves.toBeUndefined();
        }
      }
    });

    it("a note at the limit, also when emoji fill it", async () => {
      // The page's maxlength counts UTF-16 units, so 800 emoji are 1,600 units.
      // The rule must accept them, which means it doesn't count bytes.
      const emoji = "😀".repeat(NOTE_LIMIT / 2);
      expect(emoji.length).toBe(NOTE_LIMIT);
      await expect(create(alice, validNote({ note: emoji }))).resolves.toBeUndefined();
      await expect(
        create(alice, validNote({ note: "a".repeat(NOTE_LIMIT) })),
      ).resolves.toBeUndefined();
    });
  });

  describe("the app's own write", () => {
    const input: FeedbackRecordInput = {
      uid: ALICE,
      note: "Built and saved the way the app does it.",
      surface: "howItWorks",
      feedName: "best-of-friends",
      settings: {
        preferences: {
          sourceWeights: {
            following: 0.4,
            networkLikes: 0.2,
            authorsTopics: 0.2,
            popular: 0.2,
            llm: 0,
          },
          freshness: 2,
          politics: 0,
          purpose: 1,
          authorPenalty: 0,
          topicPenalty: 1,
        },
        preset: null,
      },
    };

    it("is accepted, with and without settings", async () => {
      const records = new FirestoreFeedbackRecordService(() => alice);
      await expect(
        records.save(crypto.randomUUID(), buildFeedbackRecord(input)),
      ).resolves.toBeUndefined();
      await expect(
        records.save(crypto.randomUUID(), buildFeedbackRecord({ ...input, settings: null })),
      ).resolves.toBeUndefined();
    });

    it("reports a second save of the same id as permission-denied", async () => {
      const records = new FirestoreFeedbackRecordService(() => alice);
      const id = crypto.randomUUID();
      await records.save(id, buildFeedbackRecord(input));

      const error: unknown = await records.save(id, buildFeedbackRecord(input)).catch(
        (reason: unknown) => reason,
      );
      expect(error).toBeInstanceOf(FeedbackRecordError);
      expect((error as FeedbackRecordError).kind).toBe("permission-denied");
    });
  });

  describe("refuses", () => {
    it("a note over the limit", async () => {
      await expectDenied(create(alice, validNote({ note: "a".repeat(NOTE_LIMIT + 1) })));
    });

    it("an empty or blank note", async () => {
      await expectDenied(create(alice, validNote({ note: "" })));
      await expectDenied(create(alice, validNote({ note: "  \n\t " })));
    });

    it("a signed-out sender", async () => {
      await expectDenied(create(signedOut, validNote()));
    });

    it("a note claiming another sender", async () => {
      await expectDenied(create(alice, validNote({ uid: BOB })));
    });

    it("a sender whose uid is not a DID", async () => {
      await expectDenied(create(notADid, validNote({ uid: "mock-user-1" })));
    });

    it("a document id that is not a lowercase UUID", async () => {
      await expectDenied(create(alice, validNote(), "not-a-uuid"));
      await expectDenied(create(alice, validNote(), crypto.randomUUID().toUpperCase()));
    });

    it.each(FIELDS)("a note without %s", async (field) => {
      const data = Object.fromEntries(
        Object.entries(validNote()).filter(([key]) => key !== field),
      );
      await expectDenied(create(alice, data));
    });

    it("extra fields, at any level", async () => {
      await expectDenied(create(alice, validNote({ email: "alice@example.com" })));
      await expectDenied(
        create(alice, validNote({ settings: validSettings({ prompt: "More birds" }) })),
      );
      await expectDenied(
        create(
          alice,
          validNote({
            settings: validSettings({
              source_weights: {
                following: 0.3,
                network_likes: 0.2,
                authors_topics: 0.25,
                popular: 0.25,
                llm: 0,
                trending: 0,
              },
            }),
          }),
        ),
      );
    });

    it("a time set by the client", async () => {
      await expectDenied(create(alice, validNote({ created_at: Timestamp.now() })));
    });

    it.each<[string, Overrides]>([
      ["schema_version 2", { schema_version: 2 }],
      ["schema_version as text", { schema_version: "1" }],
      ["an unknown surface", { surface: "settings" }],
      ["an unknown feed", { feed_name: "other-feed" }],
      ["a note that is not text", { note: 42 }],
      ["settings that are not a map", { settings: "balanced" }],
      ["freshness above 5", { settings: validSettings({ freshness: 6 }) }],
      ["freshness below 0", { settings: validSettings({ freshness: -1 }) }],
      ["politics above 2", { settings: validSettings({ politics: 2.5 }) }],
      ["purpose above 1", { settings: validSettings({ purpose: 1.5 }) }],
      ["author penalty below 0", { settings: validSettings({ author_penalty: -0.1 }) }],
      ["topic penalty above 1", { settings: validSettings({ topic_penalty: 1.1 }) }],
      ["a setting as text", { settings: validSettings({ purpose: "0.5" }) }],
      ["an unknown preset", { settings: validSettings({ preset: "louder" }) }],
      [
        "a source weight above 1",
        {
          settings: validSettings({
            source_weights: {
              following: 0.3,
              network_likes: 0.2,
              authors_topics: 0.25,
              popular: 0.25,
              llm: 1.5,
            },
          }),
        },
      ],
      [
        "a source weight that is missing",
        {
          settings: validSettings({
            source_weights: { following: 0.3, network_likes: 0.2, authors_topics: 0.5 },
          }),
        },
      ],
    ])("%s", async (_name, overrides) => {
      await expectDenied(create(alice, validNote(overrides)));
    });

    it("reading, listing, changing or deleting a note, its sender included", async () => {
      const id = crypto.randomUUID();
      await create(alice, validNote(), id);
      const note = doc(alice, "feedback", id);

      await expectDenied(getDoc(note));
      await expectDenied(getDoc(doc(bob, "feedback", id)));
      await expectDenied(getDoc(doc(signedOut, "feedback", id)));
      await expectDenied(getDocs(collection(alice, "feedback")));
      await expectDenied(updateDoc(note, { note: "Changed my mind." }));
      await expectDenied(deleteDoc(note));
    });

    it("a second write to the same id, so a retry after a lost reply is denied", async () => {
      const id = crypto.randomUUID();
      await create(alice, validNote(), id);
      await expectDenied(create(alice, validNote(), id));
    });
  });
});
