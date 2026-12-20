import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RevokeInput, RevokeResult } from "../../functions/src/auth/oauth-revocation";

const mocks = vi.hoisted(() => ({
  store: new Map<string, Record<string, unknown>>(),
  databases: [] as string[],
  collections: [] as string[],
  transactions: 0,
  failSet: false,
  revoke: vi.fn<(input: RevokeInput) => Promise<RevokeResult>>(),
}));

vi.mock("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js", () => {
  type Data = Record<string, unknown>;
  const ref = (name: string, id: string) => {
    const key = name === "oauth_grants" ? id : name + "/" + id;
    return {
      id,
      key,
      get: () =>
        Promise.resolve({ exists: mocks.store.has(key), data: () => mocks.store.get(key) }),
      set: (data: Data) => {
        if (mocks.failSet) throw new Error("offline");
        mocks.store.set(key, data);
      },
    };
  };
  type Ref = ReturnType<typeof ref>;
  return {
    getFirestore: (database: string) => {
      mocks.databases.push(database);
      return {
        collection: (name: string) => {
          mocks.collections.push(name);
          return {
            doc: (id: string) => ref(name, id),
            where: (field: string, op: string, value: number | string) => {
              const docs = Array.from(mocks.store.entries())
                .filter(
                  ([key, data]) =>
                    key.startsWith(name + "/") &&
                    (op === "==" ? data[field] === value : Number(data[field]) <= Number(value)),
                )
                .map(([key]) => ({ id: key.slice(name.length + 1) }));
              const result = {
                get: () => Promise.resolve({ docs, empty: !docs.length, size: docs.length }),
              };
              return { limit: () => result, orderBy: () => ({ limit: () => result }) };
            },
          };
        },
        runTransaction: async <T>(
          fn: (tx: {
            get: (r: Ref) => ReturnType<Ref["get"]>;
            set: (r: Ref, data: Data) => void;
            delete: (r: Ref) => void;
          }) => Promise<T>,
        ) => {
          mocks.transactions++;
          const writes: (() => void)[] = [];
          const result = await fn({
            get: (r) => r.get(),
            set: (r, data) =>
              writes.push(() => {
                r.set(data);
              }),
            delete: (r) =>
              writes.push(() => {
                mocks.store.delete(r.key);
              }),
          });
          writes.forEach((write) => {
            write();
          });
          return result;
        },
      };
    },
  };
});

vi.mock("../../functions/src/auth/oauth-revocation", () => ({
  revokeRefreshToken: mocks.revoke,
}));

import {
  OAUTH_GRANTS_COLLECTION,
  decryptGrantSecrets,
  encryptGrantSecrets,
  grantDatabaseId,
  loadGrant,
  retryDue,
  persistLoginGrant,
  tombstoneRevokedGrant,
} from "../../functions/src/auth/oauth-grants";

const DID = "did:plc:abc";
const KEY = "11".repeat(32);
const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: "x", y: "y", d: "private-d" };
const input = {
  did: DID,
  issuer: "https://pds.example",
  scope: "atproto transition:generic",
  refreshToken: "r1-secret",
  dpopPrivateJwk: jwk,
};

function revokeCall(index: number): RevokeInput {
  const call = mocks.revoke.mock.calls[index];
  if (!call) throw new Error(`revokeRefreshToken call ${String(index)} missing`);
  return call[0];
}

let errorSpy: ReturnType<typeof vi.spyOn>;
let logSpy: ReturnType<typeof vi.spyOn>;

function loggedText(): string {
  return JSON.stringify([logSpy.mock.calls, errorSpy.mock.calls]);
}

beforeEach(() => {
  mocks.store.clear();
  mocks.databases.length = 0;
  mocks.collections.length = 0;
  mocks.failSet = false;
  mocks.revoke.mockReset().mockResolvedValue("revoked");
  process.env.OAUTH_SESSION_ENCRYPTION_KEY = KEY;
  delete process.env.OAUTH_SESSION_ENCRYPTION_KEY_STAGE;
  delete process.env.GE_FIRESTORE_DATABASE;
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.OAUTH_SESSION_ENCRYPTION_KEY;
  delete process.env.OAUTH_SESSION_ENCRYPTION_KEY_STAGE;
  delete process.env.GE_FIRESTORE_DATABASE;
});

describe("grant encryption", () => {
  it("round-trips", async () => {
    const blob = await encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID);
    expect(blob).not.toContain("private-d");
    expect(await decryptGrantSecrets(blob, DID)).toEqual({
      refresh_token: "r",
      dpop_private_jwk: jwk,
    });
  });

  it("uses a fresh IV for every encryption", async () => {
    const secrets = { refresh_token: "r", dpop_private_jwk: jwk };
    const a = await encryptGrantSecrets(secrets, DID);
    const b = await encryptGrantSecrets(secrets, DID);
    expect(a).not.toBe(b);
  });

  it("binds the ciphertext to the DID", async () => {
    const blob = await encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID);
    await expect(decryptGrantSecrets(blob, "did:plc:other")).rejects.toThrow();
  });

  it("rejects a different key and a tampered blob", async () => {
    const blob = await encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID);
    process.env.OAUTH_SESSION_ENCRYPTION_KEY = "22".repeat(32);
    await expect(decryptGrantSecrets(blob, DID)).rejects.toThrow();
    process.env.OAUTH_SESSION_ENCRYPTION_KEY = KEY;
    for (const index of [0, 12, -1]) {
      const bytes = Buffer.from(blob, "base64url");
      const at = index < 0 ? bytes.length + index : index;
      bytes[at] = (bytes[at] ?? 0) ^ 0x01;
      await expect(decryptGrantSecrets(bytes.toString("base64url"), DID)).rejects.toThrow();
    }
  });

  it("reads the stage key when the prod key is not bound", async () => {
    delete process.env.OAUTH_SESSION_ENCRYPTION_KEY;
    process.env.OAUTH_SESSION_ENCRYPTION_KEY_STAGE = KEY;
    const blob = await encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID);
    expect((await decryptGrantSecrets(blob, DID)).refresh_token).toBe("r");
  });

  it("fails without a configured key", async () => {
    delete process.env.OAUTH_SESSION_ENCRYPTION_KEY;
    await expect(
      encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID),
    ).rejects.toThrow(/not configured/);
  });

  it("rejects a key that is not 32 bytes of hex", async () => {
    process.env.OAUTH_SESSION_ENCRYPTION_KEY = "not-hex";
    await expect(
      encryptGrantSecrets({ refresh_token: "r", dpop_private_jwk: jwk }, DID),
    ).rejects.toThrow(/32 bytes/);
  });
});

describe("grantDatabaseId", () => {
  it("picks the database from which secret is bound, overridable for devenv", () => {
    expect(grantDatabaseId()).toBe("greenearth-prod");
    delete process.env.OAUTH_SESSION_ENCRYPTION_KEY;
    process.env.OAUTH_SESSION_ENCRYPTION_KEY_STAGE = KEY;
    expect(grantDatabaseId()).toBe("greenearth-stage");
    process.env.GE_FIRESTORE_DATABASE = "(default)";
    expect(grantDatabaseId()).toBe("(default)");
  });
});

describe("grant documents", () => {
  it("rejects malformed DIDs before touching Firestore", async () => {
    for (const bad of [
      "",
      "did:plc:",
      "did:plc:a/b",
      "did:plc:a b",
      `did:plc:${"a".repeat(2048)}`,
    ]) {
      await expect(loadGrant(bad)).rejects.toThrow(/Malformed DID/);
    }
    expect(mocks.databases).toEqual([]);
  });

  it("writes a token-free tombstone over the grant it was given", async () => {
    await persistLoginGrant(input);
    const ciphertext = (await loadGrant(DID))?.ciphertext ?? "";
    expect(await tombstoneRevokedGrant(DID, ciphertext)).toBe("tombstoned");
    const written = mocks.store.get(DID);
    expect(Object.keys(written ?? {}).sort()).toEqual(["did", "revoked_at", "status"]);
    expect(written?.["revoked_at"]).toBeInstanceOf(Date);
    const doc = await loadGrant(DID);
    expect(doc).toMatchObject({ did: DID, status: "revoked" });
    expect(doc?.ciphertext).toBeUndefined();
  });

  it("does not tombstone a newer grant, an existing tombstone or a deleted doc", async () => {
    await persistLoginGrant(input);
    const stale = (await loadGrant(DID))?.ciphertext ?? "";
    await persistLoginGrant({ ...input, refreshToken: "r2-secret" });
    const newer = structuredClone(mocks.store.get(DID));
    expect(await tombstoneRevokedGrant(DID, stale)).toBe("superseded");
    expect(mocks.store.get(DID)).toEqual(newer);

    const tombstone = { did: DID, status: "revoked", revoked_at: new Date(0) };
    mocks.store.set(DID, tombstone);
    expect(await tombstoneRevokedGrant(DID, stale)).toBe("gone");
    expect(mocks.store.get(DID)).toBe(tombstone);

    mocks.store.delete(DID);
    expect(await tombstoneRevokedGrant(DID, stale)).toBe("gone");
    expect(mocks.store.has(DID)).toBe(false);
  });

  it("rejects a malformed DID before touching Firestore", async () => {
    await expect(tombstoneRevokedGrant("did:plc:a/b", "x")).rejects.toThrow(/Malformed DID/);
    expect(mocks.databases).toEqual([]);
  });
});

describe("persistLoginGrant", () => {
  it("stores an active grant with no plaintext token in oauth_grants/{did}", async () => {
    expect(await persistLoginGrant(input)).toBe(true);

    expect(mocks.databases).toContain("greenearth-prod");
    expect(mocks.collections).toContain(OAUTH_GRANTS_COLLECTION);
    expect(OAUTH_GRANTS_COLLECTION).toBe("oauth_grants");
    const doc = await loadGrant(DID);
    expect(doc).toMatchObject({
      did: DID,
      status: "active",
      issuer: "https://pds.example",
      scope: "atproto transition:generic",
    });
    const written = mocks.store.get(DID);
    expect(written?.["created_at"]).toBeInstanceOf(Date);
    expect(written?.["updated_at"]).toBeInstanceOf(Date);
    const serialized = JSON.stringify(doc);
    expect(serialized).not.toContain("r1-secret");
    expect(serialized).not.toContain("private-d");
    expect(doc?.ciphertext).toBeTruthy();
    expect(mocks.revoke).not.toHaveBeenCalled();
  });

  it("revokes the previous grant on re-login after safe replacement", async () => {
    await persistLoginGrant(input);
    await persistLoginGrant({ ...input, refreshToken: "r2-secret" });

    expect(mocks.revoke).toHaveBeenCalledTimes(1);
    expect(revokeCall(0)).toEqual({
      issuer: "https://pds.example",
      refreshToken: "r1-secret",
      dpopPrivateJwk: jwk,
    });
    const doc = await loadGrant(DID);
    const stored = await decryptGrantSecrets(doc?.ciphertext ?? "", DID);
    expect(stored.refresh_token).toBe("r2-secret");
  });

  it.each(["revoked", "already_revoked", "failed"] as const)(
    "logs the previous grant's revocation outcome (%s) without secrets",
    async (outcome) => {
      await persistLoginGrant(input);
      mocks.revoke.mockResolvedValue(outcome);
      await persistLoginGrant({ ...input, refreshToken: "r2-secret" });

      expect(logSpy).toHaveBeenCalledWith("Previous OAuth grant revocation", { outcome });
      const logged = loggedText();
      for (const secret of ["r1-secret", "r2-secret", "private-d", KEY]) {
        expect(logged).not.toContain(secret);
      }
    },
  );

  it("does not try to revoke a tombstoned grant", async () => {
    mocks.store.set(DID, { did: DID, status: "revoked", revoked_at: new Date() });
    expect(await persistLoginGrant(input)).toBe(true);
    expect(mocks.revoke).not.toHaveBeenCalled();
    expect((await loadGrant(DID))?.status).toBe("active");
  });

  it("still saves the new grant if revoking the old one fails", async () => {
    await persistLoginGrant(input);
    mocks.revoke.mockResolvedValue("failed");
    expect(await persistLoginGrant({ ...input, refreshToken: "r2-secret" })).toBe(true);
  });

  it("still saves the new grant if the old one cannot be decrypted", async () => {
    await persistLoginGrant(input);
    const old = mocks.store.get(DID) ?? {};
    mocks.store.set(DID, { ...old, ciphertext: "garbage" });

    expect(await persistLoginGrant({ ...input, refreshToken: "r2-secret" })).toBe(true);
    expect(mocks.revoke).not.toHaveBeenCalled();
    const stored = await decryptGrantSecrets((await loadGrant(DID))?.ciphertext ?? "", DID);
    expect(stored.refresh_token).toBe("r2-secret");
    expect(errorSpy.mock.calls.map((call) => call[0])).toContain(
      "Previous OAuth grant could not be revoked",
    );
    const logged = loggedText();
    for (const secret of ["r1-secret", "r2-secret", "private-d", KEY, "garbage"]) {
      expect(logged).not.toContain(secret);
    }
  });

  it("fails closed and revokes the just-issued grant when the save fails", async () => {
    mocks.failSet = true;

    expect(await persistLoginGrant(input)).toBe(false);

    expect(mocks.revoke).toHaveBeenCalledWith(
      expect.objectContaining({ refreshToken: "r1-secret", issuer: "https://pds.example" }),
    );
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain("r1-secret");
    expect(logged).not.toContain("private-d");
  });

  it("fails closed when no encryption key is configured", async () => {
    delete process.env.OAUTH_SESSION_ENCRYPTION_KEY;

    expect(await persistLoginGrant(input)).toBe(false);

    expect(mocks.store.size).toBe(0);
    expect(mocks.revoke).toHaveBeenCalledWith(
      expect.objectContaining({ refreshToken: "r1-secret" }),
    );
  });

  it("fails closed for a malformed DID", async () => {
    expect(await persistLoginGrant({ ...input, did: "did:plc:a/b" })).toBe(false);
    expect(mocks.store.size).toBe(0);
  });

  it("still fails closed if the cleanup revoke rejects", async () => {
    mocks.failSet = true;
    mocks.revoke.mockRejectedValue(new Error("unexpected"));
    expect(await persistLoginGrant(input)).toBe(false);
  });
});

it("recovers failed superseded grants without touching the current one", async () => {
  await persistLoginGrant(input);
  mocks.revoke.mockResolvedValueOnce("failed");
  await persistLoginGrant({ ...input, refreshToken: "new" });
  const entry = Array.from(mocks.store.entries()).find(([k]) => k.startsWith("oauth_pending/"));
  expect(entry?.[1]["attempts"]).toBe(1);
  expect(JSON.stringify(entry)).not.toContain("r1-secret");
  await retryDue();
  expect(mocks.revoke).toHaveBeenCalledTimes(1);
  if (!entry) throw new Error("missing pending grant");
  entry[1]["due"] = 0;
  entry[1]["leaseUntil"] = Date.now() + 10000;
  await retryDue();
  expect(mocks.revoke).toHaveBeenCalledTimes(1);
  entry[1]["leaseUntil"] = 0;
  await retryDue();
  expect(revokeCall(1).refreshToken).toBe("r1-secret");
  expect(mocks.store.size).toBe(1);
  expect(
    (await decryptGrantSecrets((await loadGrant(DID))?.ciphertext ?? "", DID)).refresh_token,
  ).toBe("new");
});

it("refuses new grants during deletion", async () => {
  mocks.store.set("account_deletions/" + DID, { paused: true });
  expect(await persistLoginGrant(input)).toBe(false);
  expect(mocks.store.has(DID)).toBe(false);
  expect(mocks.revoke).toHaveBeenCalledTimes(1);
});

it("queues cleanup if a deletion races the token exchange and the provider is down", async () => {
  mocks.store.set("account_deletions/" + DID, { paused: true, phase: "queued" });
  mocks.revoke.mockResolvedValue("failed");
  expect(await persistLoginGrant(input)).toBe(false);
  expect(mocks.store.has(DID)).toBe(false);
  const marker = mocks.store.get("account_deletions/" + DID);
  expect(marker?.["phase"]).toBe("queued");
  const key = "oauth_pending/" + String(marker?.["last_pending"]);
  expect(mocks.store.get(key)?.["attempts"]).toBe(1);
});

it("reports an aged backlog without leaking grant data or bypassing backoff", async () => {
  mocks.store.set("oauth_pending/old", { queuedAt: 1, due: Date.now() + 60000, did: DID });
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await retryDue();
    expect(error).toHaveBeenCalledWith("OAuth cleanup pending for over one hour");
    expect(mocks.revoke).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});
