import { getFirestore } from "firebase-admin/firestore";
import type { Timestamp } from "firebase-admin/firestore";
import { revokeRefreshToken } from "./oauth-revocation.js";

export const OAUTH_GRANTS_COLLECTION = "oauth_grants";
const DID_RE = /^did:[a-z]+:[a-zA-Z0-9._:%-]*[a-zA-Z0-9._-]$/;
const MAX_DID_LENGTH = 2048;
const IV_BYTES = 12;

export interface GrantSecrets {
  refresh_token: string;
  dpop_private_jwk: JsonWebKey;
}

export interface GrantDoc {
  did: string;
  status: "active" | "revoked";
  issuer?: string;
  scope?: string;
  ciphertext?: string;
  // Written as Date; Firestore returns Timestamp on read.
  created_at?: Timestamp | Date;
  updated_at?: Timestamp | Date;
  revoked_at?: Timestamp | Date;
}

function sessionKeyHex(): string {
  const value =
    process.env.OAUTH_SESSION_ENCRYPTION_KEY || process.env.OAUTH_SESSION_ENCRYPTION_KEY_STAGE;
  if (!value) throw new Error("OAUTH_SESSION_ENCRYPTION_KEY not configured");
  return value;
}

async function sessionKey(): Promise<CryptoKey> {
  const hex = sessionKeyHex();
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("OAUTH_SESSION_ENCRYPTION_KEY must be 32 bytes of hex");
  }
  return crypto.subtle.importKey(
    "raw",
    new Uint8Array(Buffer.from(hex, "hex")),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptGrantSecrets(secrets: GrantSecrets, did: string): Promise<string> {
  const key = await sessionKey();
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(did) },
    key,
    new TextEncoder().encode(JSON.stringify(secrets)),
  );
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return Buffer.from(combined).toString("base64url");
}

export async function decryptGrantSecrets(blob: string, did: string): Promise<GrantSecrets> {
  const key = await sessionKey();
  const combined = new Uint8Array(Buffer.from(blob, "base64url"));
  if (combined.length <= IV_BYTES) throw new Error("Malformed grant ciphertext");
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: combined.slice(0, IV_BYTES),
      additionalData: new TextEncoder().encode(did),
    },
    key,
    combined.slice(IV_BYTES),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as GrantSecrets;
}

export function grantDatabaseId(): string {
  return (
    process.env.GE_FIRESTORE_DATABASE ||
    (process.env.OAUTH_SESSION_ENCRYPTION_KEY ? "greenearth-prod" : "greenearth-stage")
  );
}

export function isValidDid(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_DID_LENGTH && DID_RE.test(value);
}

function grantRef(did: string) {
  if (!isValidDid(did)) throw new Error("Malformed DID");
  return getFirestore(grantDatabaseId()).collection(OAUTH_GRANTS_COLLECTION).doc(did);
}

export async function loadGrant(did: string): Promise<GrantDoc | null> {
  const snap = await grantRef(did).get();
  return snap.exists ? (snap.data() as GrantDoc) : null;
}

export type TombstoneWrite = "tombstoned" | "gone" | "superseded";

/**
 * Tombstones `oauth_grants/{did}` only if it still holds the grant identified by
 * `revokedCiphertext` (unique per saved grant: fresh IV every encryption).
 * "gone": already a tombstone or deleted, nothing written.
 * "superseded": a newer grant replaced it, nothing written.
 */
export async function tombstoneRevokedGrant(
  did: string,
  revokedCiphertext: string,
): Promise<TombstoneWrite> {
  const ref = grantRef(did);
  return getFirestore(grantDatabaseId()).runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? (snap.data() as GrantDoc) : null;
    if (!current || current.status === "revoked") return "gone";
    if (current.ciphertext !== revokedCiphertext) return "superseded";
    tx.set(ref, { did, status: "revoked", revoked_at: new Date() });
    return "tombstoned";
  });
}

export const PENDING = "oauth_pending";
export const DELETIONS = "account_deletions";
const database = () => getFirestore(grantDatabaseId());

export async function deletionPending(did: string): Promise<boolean> {
  return (await database().collection(DELETIONS).doc(did).get()).data()?.["paused"] === true;
}

type Pending = GrantDoc & { attempts: number; due: number; leaseUntil?: number; lease?: string };

// A lease belongs to a single immutable copy, never to the current grant.
export async function retryOne(id: string, force = false): Promise<boolean> {
  const db = database();
  const ref = db.collection(PENDING).doc(id);
  const lease = crypto.randomUUID();
  const old = await db.runTransaction(async (tx) => {
    const doc = (await tx.get(ref)).data() as Pending | undefined;
    const now = Date.now();
    if (!doc || (doc.leaseUntil ?? 0) > now || (!force && doc.due > now)) return null;
    tx.set(ref, { ...doc, lease, leaseUntil: now + 90000, due: now + 90000 });
    return doc;
  });
  if (!old) return false;
  let success = false;
  try {
    if (!old.ciphertext || !old.issuer) throw new Error("Incomplete grant");
    const secrets = await decryptGrantSecrets(old.ciphertext, old.did);
    const outcome = await revokeRefreshToken({
      issuer: old.issuer,
      refreshToken: secrets.refresh_token,
      dpopPrivateJwk: secrets.dpop_private_jwk,
    });
    success = outcome === "revoked" || outcome === "already_revoked";
    console.log("Previous OAuth grant revocation", { outcome });
  } catch {
    console.error("Previous OAuth grant could not be revoked");
  }
  const attempts = old.attempts + 1;
  if (!success && attempts >= 5) console.error("Persistent OAuth cleanup failure", { attempts });
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (current?.["lease"] !== lease) return false;
    if (success) tx.delete(ref);
    else
      tx.set(ref, {
        ...old,
        attempts,
        lease: "",
        leaseUntil: 0,
        due: Date.now() + Math.min(3600000, 60000 * 2 ** Math.min(6, attempts - 1)),
      });
    return success;
  });
}

export async function retryDue(): Promise<void> {
  const overdue = await database()
    .collection(PENDING)
    .where("queuedAt", "<=", Date.now() - 3600000)
    .limit(1)
    .get();
  if (!overdue.empty) console.error("OAuth cleanup pending for over one hour");
  const due = await database()
    .collection(PENDING)
    .where("due", "<=", Date.now())
    .orderBy("due")
    .limit(12)
    .get();
  for (let i = 0; i < due.docs.length; i += 4) {
    await Promise.all(due.docs.slice(i, i + 4).map((doc) => retryOne(doc.id)));
  }
}

export async function persistLoginGrant(input: {
  did: string;
  issuer: string;
  scope: string;
  refreshToken: string;
  dpopPrivateJwk: JsonWebKey;
}): Promise<boolean> {
  const { did, issuer, scope, refreshToken, dpopPrivateJwk } = input;
  const id = crypto.randomUUID();
  let action: "reject" | "replace" | "login";
  try {
    const active = grantRef(did);
    const db = database();
    const pending = db.collection(PENDING).doc(id);
    const marker = db.collection(DELETIONS).doc(did);
    const ciphertext = await encryptGrantSecrets(
      { refresh_token: refreshToken, dpop_private_jwk: dpopPrivateJwk },
      did,
    );
    action = await db.runTransaction(async (tx) => {
      const state = (await tx.get(marker)).data();
      if (state?.["paused"]) {
        // Deletion may have started during the exchange. Retain this token for
        // retry if cleanup fails, and fence the operator's final version check.
        tx.set(pending, {
          did,
          issuer,
          ciphertext,
          status: "active",
          attempts: 0,
          queuedAt: Date.now(),
          due: Date.now(),
        });
        tx.set(marker, { ...state, last_pending: id });
        return "reject";
      }
      const old = (await tx.get(active)).data() as GrantDoc | undefined;
      const now = new Date();
      if (old?.status === "active") {
        tx.set(pending, { ...old, did, attempts: 0, queuedAt: now.getTime(), due: now.getTime() });
      }
      tx.set(active, {
        did,
        issuer,
        scope,
        ciphertext,
        status: "active",
        created_at: now,
        updated_at: now,
      });
      return old?.status === "active" ? "replace" : "login";
    });
  } catch {
    console.error("OAuth grant persistence failed");
    await revokeRefreshToken({ issuer, refreshToken, dpopPrivateJwk }).catch(() => undefined);
    return false;
  }
  // A failed cleanup must never revoke the new grant after its transaction committed.
  if (action !== "login") {
    await retryOne(id).catch(() => {
      console.error("OAuth cleanup deferred");
    });
  }
  return action !== "reject";
}
