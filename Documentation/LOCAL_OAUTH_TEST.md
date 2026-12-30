# Local OAuth End-to-End Test

> **Startup order**: emulators → Vite → tunnel. Restart Vite whenever you change `.env.local`.

This guide walks through testing the Bluesky OAuth flow locally using Firebase emulators and an HTTPS tunnel. No production Firestore data is read or written during this test.

## How it works

During local testing, three services run together:

```
Tunnel (HTTPS) → Vite dev server :3000
                    ├── /auth/bluesky        → proxy → Functions emulator :5001
                    ├── /oauth/callback       → proxy → Functions emulator :5001
                    ├── /.well-known/oauth-client-metadata, jwks.json
                    │                         → proxy → Functions emulator :5001
                    ├── /api/*                → proxy → api :8000
                    └── everything else       → SPA
```

The `vite.config.ts` proxy rules forward the OAuth and metadata paths to the Functions emulator. Everything else is served as the SPA. Sign-in works without an api on port 8000, but the feed and
settings can't load.

## What you need

- A Bluesky-hosted account and, when testing federation, an account on a custom PDS
- Node.js 24, the version CI and the Cloud Functions use
- Firebase CLI (`npm install -g firebase-tools`)
- Tailscale Funnel or ngrok for a public HTTPS URL
- Firebase web app config (apiKey, authDomain, appId, messagingSenderId)
- Firebase Admin service account key (for Cloud Functions custom-token minting)

## 1. Generate the OAuth key pair

The Cloud Functions need an ES256 key pair to act as a confidential OAuth client. From the root of this repository:

```sh
node scripts/generate-oauth-keys.cjs
```

This creates `functions/keys/private-key.json` and `functions/keys/public-jwks.json`.

Add the key ID to `functions/.env`:

```sh
BLUESKY_OAUTH_CLIENT_KID=key-1
```

## 2. Configure environment files

### Frontend: `.env.local`

Copy `.env.example` to `.env.local` and fill in the values:

```sh
cp .env.example .env.local
```

```sh
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=greenearth-471522
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...

VITE_USE_MOCK_SERVICES=false
VITE_USE_FIREBASE_EMULATORS=true

# Add your tunnel domain (see step 3)
VITE_ALLOWED_HOSTS=localhost,my-app.ngrok-free.app
```

`VITE_USE_MOCK_SERVICES` must be `false`: the mock auth service accepts any token, so the real one would never be checked.

**Important**: `VITE_ALLOWED_HOSTS` must include your tunnel hostname (e.g. `my-app.ngrok-free.app` or your Tailscale domain). Vite rejects requests from unknown hosts by default. **Restart Vite** after changing this value.

### Cloud Functions: `functions/.env`

Copy `functions/.env.example` to `functions/.env` and fill in the values:

```sh
cp functions/.env.example functions/.env
```

```sh
FIREBASE_PROJECT_ID=greenearth-471522
GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
APP_ORIGIN=https://your-app.tunnel.ts.net
BLUESKY_OAUTH_CLIENT_KID=key-1
OAUTH_STATE_ENCRYPTION_KEY=...
```

`OAUTH_STATE_ENCRYPTION_KEY` encrypts the OAuth session, which travels in the `state` parameter. Generate one with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keys are read from `functions/keys/private-key.json` and `functions/keys/public-jwks.json` (created by the key generation script).

`GOOGLE_APPLICATION_CREDENTIALS` should point to the service account JSON downloaded from Firebase console → Project settings → Service accounts → Generate new private key.

## 3. Start the HTTPS tunnel

First, update `.env.local` with your tunnel hostname in `VITE_ALLOWED_HOSTS`.

Then start the tunnel pointing at port 3000:

### Option A: Tailscale Funnel

```sh
tailscale funnel --bg 3000
```

Your `APP_ORIGIN` will be something like `https://your-machine.your-tailnet.ts.net`.

### Option B: ngrok

```sh
ngrok http 3000
```

Use the generated `https://*.ngrok-free.app` URL as `APP_ORIGIN`.

## 4. Start Firebase emulators

Run this **before** starting the Vite dev server:

```sh
npm run emulators
```

This starts:
- Auth emulator at `http://127.0.0.1:9099`
- Firestore emulator at `127.0.0.1:8080`
- Functions emulator at `127.0.0.1:5001`

## 5. Start the Vite dev server

In a new terminal:

```sh
npm run dev
```

Vite runs on port `3000`.

## 6. Verify metadata endpoints

Visit these URLs (through your tunnel) before triggering OAuth:

```text
https://<your-tunnel>/.well-known/oauth-client-metadata
https://<your-tunnel>/.well-known/jwks.json
```

Both should return valid JSON with HTTP 200 and `Content-Type: application/json`.

## 7. Trigger the OAuth flow

Open the app through the tunnel, in a browser on the machine that runs the emulators: the app
connects to the Auth emulator at `127.0.0.1`. Enter the full handle under **Your Bluesky
handle** and select **Continue with Bluesky**. This is the same for Bluesky-hosted accounts and
accounts on a custom PDS. The Functions emulator resolves the handle to its DID, discovers the PDS
and authorization server, and redirects the browser to that server.

For a direct smoke test of the start endpoint, visit:

```text
https://<your-tunnel>/auth/bluesky?return_url=/feed
https://<your-tunnel>/auth/bluesky?handle=<custom-pds-handle>&return_url=/feed
```

You should be redirected to the authorization domain for that account's PDS,
see its consent screen, and then be redirected back to:

```text
https://<your-tunnel>/#/auth/finish?token=...&return_url=/feed
```

The frontend will call `signInWithCustomToken(token)` and redirect to `#/feed`.

Repeat this step with:

1. A `*.bsky.social` handle, which should use Bluesky's authorization server.
2. A handle hosted by a custom PDS, which should use the authorization server
   declared by that PDS rather than `bsky.social`.

## 8. Verify no prod data was touched

- The OAuth functions don't use Firestore: the session is in the encrypted `state` parameter. The app's own Firestore writes, for feedback notes, go to the emulator.
- All custom tokens are minted against the Auth emulator.
- No requests are sent to `greenearth-stage` or `greenearth-prod` while `VITE_USE_FIREBASE_EMULATORS=true` and the Functions env points to emulators.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Tunnel URL shows feed landing page instead of JSON/metadata | Functions emulator not running or Vite process started before emulators | Start emulators first, then restart Vite |
| Vite rejects tunnel requests (403/blocked) | `VITE_ALLOWED_HOSTS` missing tunnel domain | Add tunnel hostname to `VITE_ALLOWED_HOSTS` in `.env.local` and restart Vite |
| Bluesky shows "client_id could not be fetched" | Metadata URL is not publicly reachable or returns wrong content type | Check tunnel is up and `APP_ORIGIN` matches the tunnel URL exactly |
| The app says the handle cannot be resolved | The handle has no valid `_atproto` TXT record or `/.well-known/atproto-did` response | Repair the handle-to-DID mapping and confirm the DID document claims the same handle |
| The app says the DID document does not declare a PDS | The DID document lacks an `#atproto_pds` service | Add the account's current PDS service to its DID document |
| The app rejects an authorization server URL | PDS OAuth metadata points to a non-HTTPS, local/private, redirected, or malformed endpoint | Publish standards-compliant protected-resource and authorization-server metadata on public HTTPS origins |
| `/.well-known/oauth-client-metadata` 404 | `firebase.json` rewrite not active or Functions emulator not running | Restart `npm run emulators` from the frontend repository |
| `/.well-known/oauth-client-metadata` returns "APP_ORIGIN not configured" | Missing env in functions | Verify `functions/.env` has `APP_ORIGIN` set |
| `jwks_uri` fetch fails | JWKS endpoint returns error or wrong content type | Verify `BLUESKY_OAUTH_PUBLIC_JWKS` is set and valid JSON |
| Sign-in fails with "OAUTH_STATE_ENCRYPTION_KEY not configured" | Missing env in functions | Add the key to `functions/.env` (step 2) and restart the emulators |
| Sign-in returns to the form, and the functions log says "Invalid or tampered state parameter" | `OAUTH_STATE_ENCRYPTION_KEY` changed during the sign-in | Start the sign-in again |
| Custom token minting fails | Missing `GOOGLE_APPLICATION_CREDENTIALS` or wrong project | Verify service account key path and `FIREBASE_PROJECT_ID` |
| Frontend says "Not signed in" after redirect | `VITE_USE_FIREBASE_EMULATORS=false` or wrong Firebase config | Ensure `.env.local` has emulators enabled |
| `ERR_CONNECTION_REFUSED` on proxy routes | Functions emulator port mismatch | Confirm emulators are running on port 5001 |

## Deployment

See `Documentation/CI_CD.md` for the full CI/CD pipeline, one-time setup, and configuration reference.

### Security notes

- The Firebase custom token is passed in the URL hash fragment (`/#/auth/finish?token=...`). Hash fragments are never sent to the server.
- After sign-in or callback failure, the callback URL is immediately replaced with `#/feed`.
- Access tokens are not persisted: they are used only during the OAuth callback. The DPoP key travels inside the encrypted `state` parameter.
- Firestore reads are gated by security rules (`request.auth.uid` matches the `did` in the path).
