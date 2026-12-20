# CI/CD Documentation

## Architecture

One SPA bundle, two environments. Pull requests can deploy the bundle to a stage preview channel. A successful CI run on `main` starts the approval-gated production deployment. Only the Firestore database name changes via a static `config.json` served alongside the bundle.

```
Git push to main
    │
    ▼
┌─────────────────────────────────────────────────┐
│ CI job                                          │
│  lint → typecheck → unit tests → build frontend │
│  → build Cloud Functions → upload artifacts     │
└────────────┬────────────────────────────────────┘
             │ (same artifact)
             ▼
┌───────────────────────────────────────────────────┐
│ Deploy stage                                      │
│  dist/config.json → { firestoreDatabase: "..." }  │
│  functions/.env    → APP_ORIGIN, KID, JWKS        │
│  → Firebase preview channel                       │
└────────────┬──────────────────────────────────────┘
             │ (manual approval via GitHub Environments)
             ▼
┌───────────────────────────────────────────────────┐
│ Deploy prod                                       │
│  dist/config.json → { firestoreDatabase: "..." }  │
│  functions/.env    → APP_ORIGIN, KID, JWKS        │
│  → Firebase live channel                          │
└───────────────────────────────────────────────────┘
```

## Files

| File | Purpose |
|------|---------|
| `.github/workflows/deploy.yml` | CI/CD pipeline |
| `public/config.json` | Default (dev) runtime config. Swapped per environment during deploy |
| `functions/.env` | Function env vars. Generated during deploy from GitHub Variables |
| `firebase.json` / `firebase.stage.json` | Hosting rewrites, named Firestore databases, emulator ports, function source directory |
| `firestore.rules` | Security rules: path-based `users` reads and a create-only `feedback` collection (read, update and delete refused) |
| `firestore.indexes.json` | Canonical composite indexes for both named databases |
| `scripts/deploy-firestore.sh` | Deploys rules, indexes, and TTL policies for one environment |

## Configuration reference

### What lives where

| Value | Location | How it gets to production |
|-------|----------|---------------------------|
| `BLUESKY_OAUTH_CLIENT_PRIVATE_KEY` | Google Cloud Secret Manager | Set ONCE via CLI. Bound to functions via `{ secrets: [...] }` in code |
| `OAUTH_STATE_ENCRYPTION_KEY` | Google Cloud Secret Manager | 64-character hexadecimal AES-256 key. Bound to OAuth functions in code |
| `OAUTH_SESSION_ENCRYPTION_KEY` / `OAUTH_SESSION_ENCRYPTION_KEY_STAGE` | Google Cloud Secret Manager | 64-character hexadecimal AES-256 key that encrypts stored OAuth grants in Firestore `oauth_grants/{did}`. Created once per environment by `api/scripts/gcp_setup.sh`; NEVER rotated (rotation makes every stored grant unrevokable). Bound to `oauthCallback` / `oauthCallbackStage` and `oauthRevoke` / `oauthRevokeStage` in code |
| `BLUESKY_OAUTH_PUBLIC_JWKS` | GitHub Variable | CI writes to `functions/.env` before deploy. Deployed with functions |
| `APP_ORIGIN` | GitHub Variable | CI writes to `functions/.env` before deploy |
| `BLUESKY_OAUTH_CLIENT_KID` | GitHub Variable | CI writes to `functions/.env` before deploy |
| `FIREBASE_SERVICE_ACCOUNT` | GitHub Secret | Used by the `firebase` CLI in CI to authenticate deploys |
| `VITE_FIREBASE_API_KEY` | `.env.local` (local) / build-time | Baked into the JS bundle at build time |
| `VITE_FIREBASE_AUTH_DOMAIN` | `.env.local` (local) / build-time | Baked into the JS bundle at build time |
| `VITE_FIREBASE_PROJECT_ID` | `.env.local` (local) / build-time | Baked into the JS bundle at build time |
| `VITE_FIREBASE_APP_ID` | `.env.local` (local) / build-time | Baked into the JS bundle at build time |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `.env.local` (local) / build-time | Baked into the JS bundle at build time |
| Firestore database name | `dist/config.json` | Swapped by CI before deploy (`greenearth-stage` / `greenearth-prod`) |
| Frontend release SHA | `dist/config.json` | Written from the exact GitHub commit being deployed |
| PostHog project token, host, and survey/question IDs | Production GitHub Variables | Written to production `dist/config.json`; product analytics and survey submissions share one client, while stage remains in no-network test mode |

### Why the private key goes to Secret Manager

Firebase Functions v2 requires secrets declared in code (`{ secrets: ["NAME"] }`) to live in Google Cloud Secret Manager. This is a security requirement — the runtime injects the value only into functions that explicitly declare it. Regular `.env` variables cannot satisfy this:

```typescript
// auth-bluesky.ts — the { secrets: [...] } option binds the secret
export const authBluesky = onRequest(
  { secrets: ["BLUESKY_OAUTH_CLIENT_PRIVATE_KEY", "OAUTH_STATE_ENCRYPTION_KEY"] },
  async (req, res) => { /* ... */ }
);
```

The OAuth callback additionally binds the grant encryption key, per environment:

```typescript
// oauth-callback.ts
export const oauthCallback = onRequest(
  { secrets: ["BLUESKY_OAUTH_CLIENT_PRIVATE_KEY", "OAUTH_STATE_ENCRYPTION_KEY", "OAUTH_SESSION_ENCRYPTION_KEY"] },
  oauthCallbackHandler,
);
export const oauthCallbackStage = onRequest(
  { secrets: ["BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE", "OAUTH_STATE_ENCRYPTION_KEY", "OAUTH_SESSION_ENCRYPTION_KEY_STAGE"] },
  oauthCallbackHandler,
);
```

The callback stores the refresh token and DPoP key AES-GCM-encrypted in Firestore `oauth_grants/{did}`
(`greenearth-prod` when the prod key is bound, otherwise `greenearth-stage`; `GE_FIRESTORE_DATABASE`
overrides for emulators) so the grant can be revoked later. If the key is missing or the grant cannot be
stored, login fails closed. A provider that omits the refresh token leaves no new
long-lived grant to store. Verify connected apps in Bluesky for those logins.

`oauthRevoke` / `oauthRevokeStage` revoke a stored grant at the user's authorization server and replace
`oauth_grants/{did}` with a token-free tombstone `{did, status: "revoked", revoked_at}`. They are private:
not in any Hosting rewrite, and their service-level invoker binding names only the api's runtime service
account, which calls them with a Google ID token whose audience is the function URL (`GE_OAUTH_REVOKE_URL`
in the api). Project-level roles that grant `run.routes.invoke` still apply (see below).

```typescript
// oauth-revoke.ts
export const oauthRevoke = onRequest(
  { secrets: ["BLUESKY_OAUTH_CLIENT_PRIVATE_KEY", "OAUTH_SESSION_ENCRYPTION_KEY"],
    invoker: ["api-runner-prod@greenearth-471522.iam.gserviceaccount.com"] },
  oauthRevokeHandler,
);
export const oauthRevokeStage = onRequest(
  { secrets: ["BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE", "OAUTH_SESSION_ENCRYPTION_KEY_STAGE"],
    invoker: ["api-runner-stage@greenearth-471522.iam.gserviceaccount.com"] },
  oauthRevokeHandler,
);
```

`POST {"did": "<did>"}` returns `200 {"outcome": "revoked" | "already_revoked" | "no_session" | "failed"}`,
`400` for a malformed DID and `405` for other methods. `failed` can leave unresolved grants and is safe
to retry. Firebase deploy sets the function's Cloud Run service-level `roles/run.invoker` binding to the
listed service account only; unauthenticated callers get 403 from Google's front end. Project-level roles
that grant `run.routes.invoke` (`roles/owner`, `roles/editor`, `roles/run.admin`, project-level
`roles/run.invoker`) still apply, so principals holding those can also invoke it.

Everything else (`APP_ORIGIN`, `BLUESKY_OAUTH_CLIENT_KID`, `BLUESKY_OAUTH_PUBLIC_JWKS`) is non-sensitive and flows through GitHub Variables → `functions/.env` → deployed.

## One-time setup

Run these ONCE before the CI pipeline runs for the first time.

### 1. Generate OAuth key pair

```sh
node scripts/generate-oauth-keys.cjs
```

Creates:
- `functions/keys/private-key.json` — ES256 private key JWK (for dev/testing only)
- `functions/keys/public-jwks.json` — Public JWKS (for dev/testing only)

Both files are gitignored. For production, a different key pair is stored in Secret Manager.

### 2. Store the private key in Secret Manager

```sh
firebase functions:secrets:set BLUESKY_OAUTH_CLIENT_PRIVATE_KEY
# Paste the contents of functions/keys/private-key.json when prompted
```

Store a separate encryption key for OAuth state:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
firebase functions:secrets:set OAUTH_STATE_ENCRYPTION_KEY
# Paste the generated 64-character hexadecimal value when prompted
```

If both secrets already exist and the deployed public JWKS matches the configured private key, do not regenerate them for a routine deployment. Treat changing the private key and public JWKS as one coordinated rotation.

The OAuth grant encryption keys (`OAUTH_SESSION_ENCRYPTION_KEY` for prod,
`OAUTH_SESSION_ENCRYPTION_KEY_STAGE` for stage) are created by the api repo's `scripts/gcp_setup.sh`,
which generates each value once and never overwrites it. Run it for the target environment before the
first deploy of functions that bind these secrets. Do not create them with
`firebase functions:secrets:set`, and never rotate them: rotation makes every stored grant undecryptable.
Check they exist with:

```sh
firebase functions:secrets:get OAUTH_SESSION_ENCRYPTION_KEY
firebase functions:secrets:get OAUTH_SESSION_ENCRYPTION_KEY_STAGE
```

### 3. Add GitHub Secrets and Variables

All values go at **repo scope** (Settings → Secrets and variables → Actions). No environment-scoped variables needed — stage and prod share the same Firebase project, Cloud Functions, and OAuth metadata.

**Secrets** (encrypted, masked in logs):

| Name | Value |
|------|-------|
| `FIREBASE_SERVICE_ACCOUNT` | Full service account JSON. Get from Firebase Console → Project settings → Service accounts → Generate new private key. This key works for the entire `greenearth-471522` project — one key covers both stage and prod deploys. |

**Variables** (not encrypted, visible in the UI):

| Name | Value |
|------|-------|
| `APP_ORIGIN` | `https://greenearth-471522.web.app` (your Firebase Hosting URL, no trailing slash) |
| `BLUESKY_OAUTH_CLIENT_KID` | `key-1` |
| `BLUESKY_OAUTH_PUBLIC_JWKS` | Contents of `functions/keys/public-jwks.json` (the JSON object including the `{"keys":[...]}` wrapper) |
| `VITE_USE_MOCK_SERVICES` | `false` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `greenearth-471522.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `greenearth-471522` |
| `POSTHOG_PROJECT_KEY` | Public project token for the same PostHog project used by the production API |
| `POSTHOG_HOST` | `https://us.i.posthog.com` |
| `POSTHOG_FEEDBACK_SURVEY_ID` | PostHog API survey UUID for the Feedback page |
| `POSTHOG_FEEDBACK_QUESTION_ID` | Open-text question UUID for the Feedback page survey |
| `POSTHOG_CONTROLS_SURVEY_ID` | PostHog API survey UUID for Feed Controls |
| `POSTHOG_CONTROLS_QUESTION_ID` | Open-text question UUID for the Feed Controls survey |
| `POSTHOG_HOW_IT_WORKS_SURVEY_ID` | PostHog API survey UUID for How It Works |
| `POSTHOG_HOW_IT_WORKS_QUESTION_ID` | Open-text question UUID for the How It Works survey |

The workflow explicitly sets `VITE_USE_FIREBASE_EMULATORS=false` for production builds.

#### Deployment service-account IAM

The service account identified by the `client_email` field in
`FIREBASE_SERVICE_ACCOUNT` needs deployment permissions in addition to its
Firebase Admin SDK runtime roles. Ask a project IAM administrator to grant:

- Project-level `roles/serviceusage.serviceUsageViewer` so the Firebase CLI can
  verify required APIs.
- Project-level `roles/serviceusage.apiKeysViewer` for Firebase Hosting CLI
  deployment.
- Project-level `roles/firebasehosting.admin` for live and preview Hosting
  releases.
- Project-level `roles/cloudfunctions.admin` for Cloud Functions v2 deployment.
- Project-level `roles/firebaserules.admin` for Firestore Rules deployment.
- Project-level `roles/datastore.indexAdmin` for Firestore composite-index and
  TTL-policy deployment.
- `roles/iam.serviceAccountUser` on the Functions runtime service account
  `21637448064-compute@developer.gserviceaccount.com`.
- `roles/iam.serviceAccountUser` on the Cloud Build service account
  `21637448064@cloudbuild.gserviceaccount.com`.

Do not grant project Owner or Editor solely to make CI deployment work. The
workflow prints the authenticated deployment identity and verifies required API
visibility before invoking Firebase, so a missing IAM grant fails early.

For the existing Green Earth project, run `./scripts/gcp_setup.sh` once from the
API repository after this deployment change is checked out and before triggering
the frontend deployment. The setup remains the owner of service-account/IAM
provisioning and grants `roles/datastore.indexAdmin` project-wide.

### 4. Protect production deploys with an environment

GitHub repo → **Settings → Environments** → **New environment**

- Name: `production`
- Enable **Required reviewers** (up to 6 people must approve before prod deploy)
- Optionally set **Wait timer** to delay deploys
- **No environment-scoped variables or secrets needed** — this environment exists only as an approval gate. All config is repo-scoped.

### 5. Push to main

```sh
git add . && git commit -m "CI/CD setup" && git push
```

The `ci` job runs first. Pull requests can deploy the stage preview after approval of the `stage` environment. On push to `main`, the separate Deploy workflow starts after CI succeeds and waits for approval of the `production` environment.

## Pipeline stages

### CI (every push, every PR)

```yaml
ci:
  runs-on: ubuntu-latest
  steps:
    - checkout
    - npm ci
    - npm run lint
    - npm run typecheck
    - npm run test:unit
    - npm run build          # Vite → dist/
    - cd functions
      npm ci
      npm run build          # tsc → lib/
    - upload dist/ + functions/ artifacts
```

### Deploy stage (pull requests only)

```yaml
deploy-stage:
  needs: ci
  runs-on: ubuntu-latest
  steps:
    - download artifacts from ci
    - write dist/config.json → greenearth-stage
    - deploy Firestore rules, indexes, and TTL policies to greenearth-stage
    - deploy Hosting → preview channel "stage"
    - deploy stage OAuth Functions
```

Preview channels get a unique URL like `https://greenearth-471522--stage-abc123.web.app`. Good for pre-prod testing.

### Deploy prod (push to main, manual approval)

```yaml
deploy-prod:
  needs: deploy-stage
  runs-on: ubuntu-latest
  environment: production         # ← triggers approval workflow
  steps:
    - checkout the exact successful CI commit
    - download artifacts from ci
    - write dist/config.json → greenearth-prod
    - write functions/.env → APP_ORIGIN, KID, JWKS from GitHub Variables
    - validate production configuration
    - deploy Firestore rules, indexes, and TTL policies to greenearth-prod
    - deploy functions
    - deploy the Firebase Hosting live channel
```

The same rules and indexes are configured independently for both named databases.
Stage deployments target only `greenearth-stage`; production deployments target
only `greenearth-prod`. The shared deployment helper also idempotently enables
`expires_at` TTL on `feed_cache`, `seen_posts`, `discarded_posts`, `feed_debug`,
`feed_snapshots`, `followed_users_cache`, and `user_history_cache`. Firebase
checks function source and configuration hashes and skips unchanged functions
rather than creating unnecessary revisions.

This repository is the sole source of truth for Firebase rules, indexes, TTL
policies, emulators, Functions, and Hosting. API deployments do not mutate this
configuration.

When an API revision depends on a new index exemption or TTL policy, deploy the
Firestore configuration for the target environment first and wait for
`deploy-firestore.sh` to complete successfully before deploying the API. This
ordering applies to the user-history cache: API cache writes require the
`user_history_cache.*` exemption described below. Deploying the API first does
not break feed generation because cache writes fail open, but it prevents the
cache from populating and sends every request back through the uncached
Elasticsearch path.

### Single-field index exemptions

`firestore.indexes.json` also carries `fieldOverrides`. Firestore indexes every
field by default and rejects any write whose index entry exceeds 7.5 KiB, so a
field holding a large blob has to be exempted before it can be written at all.
The current exemptions are:

- `popularity_cache.payload` — the API's shared pool of popularity candidates,
  stored as one compressed blob of a few hundred KB (api#330).
- `followed_users_cache.follows` and `followed_users_cache.pending_adds` —
  potentially large arrays maintained by the followed-users cache.
- `user_history_cache.*` — all fields in each user-history cache document,
  including the array of base64-encoded post embeddings.

These cache collections are read by document ID and do not need field indexes.

The emulator does not enforce index-entry limits, so a missing exemption fails
only in a deployed environment: deploy the exemption before the API release
that starts writing the affected collection or field.

## Rotating the OAuth key pair

If the private key is compromised or needs rotation:

```sh
# 1. Generate a new pair
node scripts/generate-oauth-keys.cjs

# 2. Update the secret in Secret Manager
firebase functions:secrets:set BLUESKY_OAUTH_CLIENT_PRIVATE_KEY
# Paste the NEW private key

# 3. Update GitHub Variables
#    Settings → Secrets and variables → Actions → Variables
#    BLUESKY_OAUTH_PUBLIC_JWKS → paste new public-jwks.json

# 4. Re-deploy functions to pick up the new key
#    (push to main or run firebase deploy --only functions)
```

BlueSky will see the new public key at `/.well-known/jwks.json`. The old key pair should be removed from GitHub and any local `.env` files.

## Manual deploy (without CI)

If CI is unavailable or you need an emergency deploy from your machine:

```sh
# Build
npm run build
cd functions && npm run build && cd ..

# Example: prepare a stage Hosting build
printf '{"firestoreDatabase":"greenearth-stage"}\n' > dist/config.json

# Set function vars (needed only if not already set)
export APP_ORIGIN=https://greenearth-471522.web.app
export BLUESKY_OAUTH_CLIENT_KID=key-1
# BLUESKY_OAUTH_CLIENT_PRIVATE_KEY must exist in Secret Manager (already set)
# OAUTH_SESSION_ENCRYPTION_KEY[_STAGE] must exist in Secret Manager (api scripts/gcp_setup.sh)
# If BLUESKY_OAUTH_PUBLIC_JWKS was set via firebase functions:secrets:set, it's persisted

# Deploy stage Firestore configuration and a Hosting preview separately
./scripts/deploy-firestore.sh stage
firebase hosting:channel:deploy stage

# Production uses ./scripts/deploy-firestore.sh prod and the live Hosting channel. Do
# not run those commands without an explicit production approval.
```

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| CI deploy fails with auth error | `FIREBASE_SERVICE_ACCOUNT` secret missing or expired | Regenerate service account key in Firebase Console, update GitHub Secret |
| Functions return "APP_ORIGIN not configured" | GitHub Variable `APP_ORIGIN` missing | Add the variable in repo Settings |
| Functions return "JWKS not configured" | `BLUESKY_OAUTH_PUBLIC_JWKS` variable missing or malformed | Check that the full `{"keys":[...]}` JSON is set |
| OAuth fails: "client_id could not be fetched" | `APP_ORIGIN` doesn't match deployed URL | Verify the variable matches `https://<project>.web.app` |
| OAuth fails: "Invalid client assertion" | Private key out of sync | Re-run `firebase functions:secrets:set BLUESKY_OAUTH_CLIENT_PRIVATE_KEY` |
| Login fails with `callback_failed`; function logs "OAuth grant persistence failed" | `OAUTH_SESSION_ENCRYPTION_KEY[_STAGE]` not bound, or Firestore write failed | Run the api `scripts/gcp_setup.sh` for the environment and redeploy; check the function's Firestore access |
| Functions deploy fails on `OAUTH_SESSION_ENCRYPTION_KEY[_STAGE]` | Secret missing or the functions runtime service account cannot access it | Run the api `scripts/gcp_setup.sh`; grant `roles/secretmanager.secretAccessor` on the secret to the functions runtime service account |
| Stage deploys but prod doesn't | `production` environment not approved | Go to Actions → pending deploy → Review deployments → Approve |
| Deploy cannot download `dist` or `functions-build` | The approval-gated deployment outlived artifact retention | Artifacts are retained for 7 days; rerun the full CI workflow to recreate artifacts for an already-expired run |

### OAuth cleanup and deletion checks

Deploy the stage or production callback, private revoke function and corresponding
`oauthRetryStage` or `oauthRetry` together. Deploy Firestore rules first. Both
the callback and retry worker need the same environment’s persistent session
key, issuer client key and database. Keep previous keys available on rollback.
The scheduled function claims up to 12 superseded grants every five minutes,
four at a time. Never delete `oauth_pending` using a TTL. Inspect repeated
“Persistent OAuth cleanup failure” errors. Configure log alerts for that message,
“OAuth cleanup pending for over one hour” and missed scheduled invocations.

Use an isolated emulator with both `OAUTH_TEST_EMULATOR` and
`FIRESTORE_EMULATOR_HOST` pointing at its loopback host and port. Run
`npm run test:unit` for the concurrency test and Firestore rules. Use a
disposable stage identity to verify actual provider disconnect, client
assertion, nonce retry, new login continuity, service account permissions
and the API's token audience. Check that unauthenticated invocation fails.

The API deletion marker in `account_deletions` is server-only. Signed-in
web clients check a rules-only path before identifying, capturing or submitting
surveys. Verify the currently deployed frontend has those checks. Older
open tabs may still send directly to PostHog. Drain prior clients or enforce
an ingestion filter and verify before processing live requests.
