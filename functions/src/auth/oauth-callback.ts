import { onRequest } from "firebase-functions/v2/https";
import type { Request, Response } from "express";
import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { importJWK } from "jose";
import {
  createClientAssertion,
  createDpopProof,
  getClientPrivateKey,
  decryptState,
} from "./helpers.js";
import {
  assertOAuthIdentityMatch,
  discoverAuthorizationServerForDid,
  fetchAuthServerMetadata,
} from "./auth-discovery.js";
import { publicHttpsRequest, responseHeader } from "./safe-http.js";
import { deletionPending, persistLoginGrant } from "./oauth-grants.js";

const OAUTH_REQUEST_TIMEOUT_MS = 10_000;
const OAUTH_RESPONSE_LIMIT_BYTES = 64 * 1024;

if (getApps().length === 0) {
  initializeApp();
}

const auth = getAuth();

interface OAuthSessionState {
  codeVerifier: string;
  authServerIssuer: string;
  expectedDid?: string;
  handle?: string;
  pds?: string;
  dpopPrivateJwk: string;
  dpopPublicJwk: string;
  returnUrl: string;
  redirectUri: string;
}

export type OAuthFailureCategory = "access_denied" | "provider_error" | "callback_failed";

export function oauthFailureRedirectPath(category: OAuthFailureCategory): string {
  return `/#/auth/finish?error=${encodeURIComponent(category)}`;
}

function redirectOAuthFailure(
  res: Response,
  category: OAuthFailureCategory,
  diagnostic: string,
): void {
  console.error("OAuth callback failed:", { category, diagnostic });
  res.redirect(302, oauthFailureRedirectPath(category));
}

export async function oauthCallbackHandler(req: Request, res: Response): Promise<void> {
  try {
    const appOrigin = process.env.APP_ORIGIN;
    const kid = process.env.BLUESKY_OAUTH_CLIENT_KID;

    if (!appOrigin) {
      redirectOAuthFailure(res, "callback_failed", "APP_ORIGIN not configured");
      return;
    }

    if (!kid) {
      redirectOAuthFailure(res, "callback_failed", "BLUESKY_OAUTH_CLIENT_KID not configured");
      return;
    }

    const state = req.query.state as string | undefined;
    const iss = req.query.iss as string | undefined;
    const code = req.query.code as string | undefined;
    const error = req.query.error as string | undefined;

    if (error) {
      redirectOAuthFailure(
        res,
        error === "access_denied" ? "access_denied" : "provider_error",
        "Authorization server returned an OAuth error",
      );
      return;
    }

    if (!state || !iss || !code) {
      redirectOAuthFailure(res, "callback_failed", "Missing required callback parameters");
      return;
    }

    // 1. Decrypt and authenticate the OAuth session state
    let session: OAuthSessionState;
    try {
      session = await decryptState<OAuthSessionState>(state);
    } catch {
      redirectOAuthFailure(res, "callback_failed", "Invalid or tampered state parameter");
      return;
    }

    // 2. Validate the callback issuer against the issuer bound at OAuth start.
    if (session.authServerIssuer !== iss) {
      redirectOAuthFailure(res, "callback_failed", "Issuer mismatch");
      return;
    }

    if (session.expectedDid && await deletionPending(session.expectedDid)) {
      redirectOAuthFailure(res, "callback_failed", "Account deletion in progress");
      return;
    }

    // 3. Discover auth server token endpoint
    let authServerMeta: Record<string, string>;
    try {
      authServerMeta = (await fetchAuthServerMetadata(
        session.authServerIssuer,
      )) as unknown as Record<string, string>;
    } catch {
      redirectOAuthFailure(res, "callback_failed", "Failed to fetch auth server metadata");
      return;
    }

    const tokenEndpoint = authServerMeta["token_endpoint"];
    if (!tokenEndpoint) {
      redirectOAuthFailure(res, "callback_failed", "Auth server missing token endpoint");
      return;
    }

    // 4. Exchange code for tokens
    const clientKey = await getClientPrivateKey();
    const clientId = `${appOrigin}/.well-known/oauth-client-metadata`;
    const redirectUri = session.redirectUri;

    const dpopPrivateJwk = JSON.parse(session.dpopPrivateJwk) as JsonWebKey;
    const dpopPublicJwk = JSON.parse(session.dpopPublicJwk) as JsonWebKey;
    const dpopPrivateKey = (await importJWK(dpopPrivateJwk, "ES256")) as CryptoKey;

    const tokenUrl = new URL(tokenEndpoint);
    const tokenUrlString = `${tokenUrl.origin}${tokenUrl.pathname}`;
    const dpopProof = await createDpopProof("POST", tokenUrlString, dpopPrivateKey, dpopPublicJwk);

    const clientAssertion = await createClientAssertion(
      clientId,
      session.authServerIssuer,
      clientKey,
      kid,
    );

    const tokenBody = new URLSearchParams({
      client_id: clientId,
      grant_type: "authorization_code",
      code: code,
      code_verifier: session.codeVerifier,
      redirect_uri: redirectUri,
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      client_assertion: clientAssertion,
    });

    let tokenRes = await publicHttpsRequest(tokenUrlString, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        DPoP: dpopProof,
      },
      body: tokenBody,
      timeoutMs: OAUTH_REQUEST_TIMEOUT_MS,
      maxResponseBytes: OAUTH_RESPONSE_LIMIT_BYTES,
    });

    // Retry with new DPoP nonce if needed (can be 400 or 401)
    let errorBody = "";
    if (tokenRes.status < 200 || tokenRes.status >= 300) {
      errorBody = tokenRes.body.toString("utf8");
      const newNonce = responseHeader(tokenRes.headers, "dpop-nonce");
      if (newNonce && errorBody.includes("use_dpop_nonce")) {
        const retryDpopProof = await createDpopProof(
          "POST",
          tokenUrlString,
          dpopPrivateKey,
          dpopPublicJwk,
          newNonce,
        );
        tokenRes = await publicHttpsRequest(tokenUrlString, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            DPoP: retryDpopProof,
          },
          body: tokenBody,
          timeoutMs: OAUTH_REQUEST_TIMEOUT_MS,
          maxResponseBytes: OAUTH_RESPONSE_LIMIT_BYTES,
        });
        errorBody = "";
      }
    }

    if (tokenRes.status < 200 || tokenRes.status >= 300) {
      redirectOAuthFailure(
        res,
        "callback_failed",
        `Token exchange failed with status ${String(tokenRes.status)}`,
      );
      return;
    }

    let tokenData: { access_token?: string; sub?: string; refresh_token?: string; scope?: string };
    try {
      tokenData = JSON.parse(tokenRes.body.toString("utf8")) as {
        access_token?: string;
        sub?: string;
        refresh_token?: string;
        scope?: string;
      };
    } catch {
      redirectOAuthFailure(res, "callback_failed", "Token response invalid");
      return;
    }

    const did = tokenData.sub;
    if (!did) {
      redirectOAuthFailure(res, "callback_failed", "Token response missing sub (DID)");
      return;
    }
    if (session.expectedDid) {
      try {
        assertOAuthIdentityMatch(session.authServerIssuer, iss, session.expectedDid, did);
      } catch (identityError: unknown) {
        const message =
          identityError instanceof Error ? identityError.message : "OAuth identity mismatch";
        redirectOAuthFailure(res, "callback_failed", message);
        return;
      }
    } else {
      try {
        const authenticatedIdentity = await discoverAuthorizationServerForDid(did);
        if (authenticatedIdentity.issuer !== session.authServerIssuer) {
          redirectOAuthFailure(
            res,
            "callback_failed",
            "Authorization server is not authoritative for this account",
          );
          return;
        }
      } catch (identityError: unknown) {
        const message =
          identityError instanceof Error
            ? identityError.message
            : "Could not verify the authenticated account";
        redirectOAuthFailure(res, "callback_failed", message);
        return;
      }
    }

    // 4b. Persist the grant so an admin (or the user) can revoke it later. A grant we cannot
    // store is a grant we cannot revoke, so fail the login closed. Providers that issue no
    // refresh token leave no long-lived grant to store.
    if (tokenData.refresh_token) {
      const stored = await persistLoginGrant({
        did,
        issuer: session.authServerIssuer,
        scope: tokenData.scope ?? "",
        refreshToken: tokenData.refresh_token,
        dpopPrivateJwk,
      });
      if (!stored) {
        redirectOAuthFailure(res, "callback_failed", "Failed to store OAuth grant");
        return;
      }
    }

    if (await deletionPending(did)) {
      redirectOAuthFailure(res, "callback_failed", "Account deletion in progress");
      return;
    }

    // 5. Mint Firebase custom token
    let firebaseToken: string;
    try {
      firebaseToken = await auth.createCustomToken(did);
    } catch (err: unknown) {
      console.error("createCustomToken failed:", err);
      redirectOAuthFailure(res, "callback_failed", "Failed to create Firebase custom token");
      return;
    }

    // 5b. Resolve DID to handle and display name, set on Firebase user
    try {
      const plcRes = await fetch(`https://plc.directory/${did}`);
      console.log("PLC resolve status:", plcRes.status);
      if (plcRes.ok) {
        const plcDoc = (await plcRes.json()) as { alsoKnownAs?: string[] };
        const handle = plcDoc.alsoKnownAs?.[0]?.replace("at://", "");
        console.log("Resolved handle:", handle);
        if (handle) {
          const profileRes = await fetch(
            `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${did}`,
          );
          console.log("Profile resolve status:", profileRes.status);
          let displayName = handle;
          if (profileRes.ok) {
            const profile = (await profileRes.json()) as { displayName?: string };
            displayName = profile.displayName || handle;
            console.log("Resolved displayName:", displayName);
          }
          try {
            await auth.updateUser(did, { displayName: `${displayName}|${handle}` });
            console.log("updateUser success for", did);
          } catch (err: unknown) {
            const code = (err as { code?: string }).code;
            console.log("updateUser failed:", code, String(err));
            if (code === "auth/user-not-found") {
              await auth.createUser({ uid: did, displayName: `${displayName}|${handle}` });
              console.log("createUser success for", did);
            }
          }
        }
      }
    } catch (err: unknown) {
      console.error("Profile resolution error:", String(err));
    }

    // 6. Redirect to frontend with token
    const returnUrl = session.returnUrl || "/";
    const finishUrl = `${appOrigin}/#/auth/finish?token=${encodeURIComponent(firebaseToken)}&return_url=${encodeURIComponent(returnUrl)}`;
    res.redirect(302, finishUrl);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (!res.headersSent) {
      redirectOAuthFailure(res, "callback_failed", message);
    } else {
      console.error("OAuth callback failed after headers were sent:", message);
    }
  }
}

export const oauthCallback = onRequest(
  {
    secrets: [
      "BLUESKY_OAUTH_CLIENT_PRIVATE_KEY",
      "OAUTH_STATE_ENCRYPTION_KEY",
      "OAUTH_SESSION_ENCRYPTION_KEY",
    ],
  },
  oauthCallbackHandler,
);

export const oauthCallbackStage = onRequest(
  {
    secrets: [
      "BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE",
      "OAUTH_STATE_ENCRYPTION_KEY",
      "OAUTH_SESSION_ENCRYPTION_KEY_STAGE",
    ],
  },
  oauthCallbackHandler,
);
