// @vitest-environment node
import { expect, it, vi } from "vitest";

const revoke = vi.hoisted(() => vi.fn());
vi.mock("../../functions/src/auth/oauth-revocation", () => ({ revokeRefreshToken: revoke }));

it.skipIf(!process.env["OAUTH_TEST_EMULATOR"])(
  "keeps both concurrent grants through a provider outage",
  async () => {
    const host = process.env["OAUTH_TEST_EMULATOR"] ?? "";
    expect(host).toMatch(/^127\.0\.0\.1:\d+$/);
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", host);
    vi.stubEnv("GCLOUD_PROJECT", "demo-oauth-519");
    vi.stubEnv("GE_FIRESTORE_DATABASE", "(default)");
    vi.stubEnv("OAUTH_SESSION_ENCRYPTION_KEY", "ab".repeat(32));
    const { revokeGrant } = await import("../../functions/src/auth/oauth-revoke");
    const { persistLoginGrant, loadGrant, retryDue, decryptGrantSecrets } =
      await import("../../functions/src/auth/oauth-grants");
    const did = "did:plc:" + crypto.randomUUID();
    const login = (refreshToken: string) =>
      persistLoginGrant({
        did,
        issuer: "https://pds.example",
        scope: "atproto",
        refreshToken,
        dpopPrivateJwk: { kty: "EC" },
      });
    try {
      revoke.mockResolvedValue("failed");
      expect(await Promise.all([login("first"), login("second")])).toEqual([true, true]);
      expect(revoke).toHaveBeenCalledTimes(1);
      const current = (await loadGrant(did))?.ciphertext ?? "";
      const active = (await decryptGrantSecrets(current, did)).refresh_token;
      expect(revoke).not.toHaveBeenCalledWith(expect.objectContaining({ refreshToken: active }));
      revoke.mockResolvedValue("revoked");
      vi.spyOn(Date, "now").mockReturnValue(Date.now() + 120000);
      await Promise.all([retryDue(), retryDue()]);
      expect(revoke).toHaveBeenCalledTimes(2);
      expect((await loadGrant(did))?.ciphertext).toBe(current);
      expect(await revokeGrant(did)).toBe("revoked");
      expect(await revokeGrant(did)).toBe("already_revoked");
      expect((await loadGrant(did))?.ciphertext).toBeUndefined();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  },
  20000,
);
