# CI/CD Documentation

## Architecture

One SPA bundle, two environments. Pull requests can deploy the bundle to a stage preview channel. A successful CI run on `main` starts the approval-gated production deployment. What differs between them (Firestore database, Bluesky feed links, analytics, release SHA) is in a static `config.json` served alongside the bundle.

```
Pull request to main                       Push to main
    │                                          │
    ▼                                          ▼
┌──────────────────────────────────────────────────────────────┐
│ CI workflow (ci.yml), job "ci"                               │
│  lint → typecheck → unit tests → rules tests                 │
│  → E2E → build frontend → build Cloud Functions              │
│  → upload artifacts                                          │
└───┬──────────────────────────────────────────┬───────────────┘
    │ approval: "stage" environment            │ CI succeeded; approval: "production" environment
    ▼                                          ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│ ci.yml, job "deploy-stage"   │  │ Deploy workflow (deploy.yml) │
│  dist/config.json (stage)    │  │  dist/config.json (prod)     │
│  Firestore: greenearth-stage │  │  Firestore: greenearth-prod  │
│  Hosting: preview channel    │  │  Hosting: live channel       │
│  Functions: *Stage           │  │  Functions, link redirects   │
└──────────────────────────────┘  └──────────────────────────────┘
```

## Files

| File | Purpose |
|------|---------|
| `.github/workflows/ci.yml` | Checks and builds every pull request and push to `main`. Deploys stage from pull requests |
| `.github/workflows/deploy.yml` | Deploys production after CI succeeds on `main` |
| `public/config.json` | Local runtime config. The deploys replace it, starting from `public/config.stage.json` or `public/config.prod.json` |
| `functions/.env` | Function env vars. Generated during deploy from GitHub Variables |
| `firebase.redirects.json` | Hosting for the branded links, deployed with production |
| `firebase.json` / `firebase.stage.json` | Hosting rewrites, named Firestore databases, emulator ports, function source directory |
| `firestore.rules` | Security rules: path-based `users` reads and a create-only `feedback` collection (read, update and delete refused) |
| `firestore.indexes.json` | Canonical composite indexes for both named databases |
| `scripts/deploy-firestore.sh` | Deploys rules, indexes, and TTL policies for one environment |

## Configuration reference

### What lives where

| Value | Location | How it gets to production |
|-------|----------|---------------------------|
| `BLUESKY_OAUTH_CLIENT_PRIVATE_KEY` | Google Cloud Secret Manager | Set ONCE via CLI. Bound to functions via `{ secrets: [...] }` in code |
| `BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE` | Google Cloud Secret Manager | The same for the stage functions |
| `OAUTH_STATE_ENCRYPTION_KEY` | Google Cloud Secret Manager | 64-character hexadecimal AES-256 key. Bound to OAuth functions in code |
| `BLUESKY_OAUTH_PUBLIC_JWKS` | GitHub Variable | CI writes to `functions/.env` before deploy. Deployed with functions |
| `APP_ORIGIN` | GitHub Variable | CI writes to `functions/.env` before deploy |
| `BLUESKY_OAUTH_CLIENT_KID` | GitHub Variable | CI writes to `functions/.env` before deploy |
| `BLUESKY_OAUTH_PUBLIC_JWKS_STAGE`, `BLUESKY_OAUTH_CLIENT_KID_STAGE` | GitHub Variables | The same for stage. Stage's `APP_ORIGIN` is the preview channel's URL |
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
  authBlueskyHandler
);
```

The stage exports, such as `authBlueskyStage`, bind `BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE` instead.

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

Store stage's private key the same way, as `BLUESKY_OAUTH_CLIENT_PRIVATE_KEY_STAGE`.

Store a separate encryption key for OAuth state:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
firebase functions:secrets:set OAUTH_STATE_ENCRYPTION_KEY
# Paste the generated 64-character hexadecimal value when prompted
```

If both secrets already exist and the deployed public JWKS matches the configured private key, do not regenerate them for a routine deployment. Treat changing the private key and public JWKS as one coordinated rotation.

### 3. Add GitHub Secrets and Variables

All values go at **repo scope** (Settings → Secrets and variables → Actions). No environment-scoped variables needed: stage and prod share the same Firebase project, and stage has its own variables ending in `_STAGE`.

**Secrets** (encrypted, masked in logs):

| Name | Value |
|------|-------|
| `FIREBASE_SERVICE_ACCOUNT` | Full service account JSON. Get from Firebase Console → Project settings → Service accounts → Generate new private key. This key works for the entire `greenearth-471522` project — one key covers both stage and prod deploys. |
| `VITE_FIREBASE_API_KEY` | From Firebase Console → Project settings → Your apps → Web app |
| `VITE_FIREBASE_APP_ID` | From the same place |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | From the same place |

**Variables** (not encrypted, visible in the UI):

| Name | Value |
|------|-------|
| `APP_ORIGIN` | `https://app.greenearth.social`. The production deploy fails if it is anything else |
| `BLUESKY_OAUTH_CLIENT_KID` | `key-1` |
| `BLUESKY_OAUTH_PUBLIC_JWKS` | Contents of `functions/keys/public-jwks.json` (the JSON object including the `{"keys":[...]}` wrapper) |
| `BLUESKY_OAUTH_CLIENT_KID_STAGE` | Key ID of the stage key |
| `BLUESKY_OAUTH_PUBLIC_JWKS_STAGE` | Public JWKS of the stage key |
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

CI builds with `VITE_USE_FIREBASE_EMULATORS=false`, and fails if one of the `VITE_*` values is missing.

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

### 4. Protect deploys with environments

GitHub repo → **Settings → Environments** → **New environment**

- Name: `production`
- Enable **Required reviewers** (up to 6 people must approve before prod deploy)
- Optionally set **Wait timer** to delay deploys
- **No environment-scoped variables or secrets needed** — this environment exists only as an approval gate. All config is repo-scoped.

Create a second environment named `stage` the same way. It gates the stage deploy of each pull request.

### 5. Push to main

```sh
git add . && git commit -m "CI/CD setup" && git push
```

The `ci` job runs first. Pull requests can deploy the stage preview after approval of the `stage` environment. On push to `main`, the separate Deploy workflow starts after CI succeeds and waits for approval of the `production` environment.

## Pipeline stages

### CI (`ci.yml`: pull requests, pushes to main)

```yaml
ci:
  runs-on: ubuntu-latest
  steps:
    - checkout
    - npm ci
    - npm run lint
    - npm run typecheck
    - npm run test:unit      # without the Firestore rules tests
    - npm run test:rules     # in a Firestore emulator, on a demo project
    - npm run test:e2e
    - npm run build          # Vite → dist/
    - cd functions
      npm ci
      npm run build          # tsc → lib/
    - upload dist/ + functions/ artifacts
```

### Deploy stage (`ci.yml`, pull requests only, manual approval)

```yaml
deploy-stage:
  needs: ci
  runs-on: ubuntu-latest
  environment: stage              # ← triggers approval workflow
  steps:
    - download artifacts from ci
    - write dist/config.json → greenearth-stage
    - deploy Firestore rules, indexes, and TTL policies to greenearth-stage
    - deploy Hosting → preview channel "stage"
    - write functions/.env → APP_ORIGIN (the channel's URL), KID, JWKS
    - deploy stage OAuth Functions
```

Preview channels get a unique URL like `https://greenearth-471522--stage-abc123.web.app`. Good for pre-prod testing.

### Deploy prod (`deploy.yml`, after CI succeeds on main, manual approval)

```yaml
# on: workflow_run of CI, completed on main
deploy-prod:
  runs-on: ubuntu-latest
  environment: production         # ← triggers approval workflow
  steps:
    - checkout the exact successful CI commit
    - download artifacts from ci
    - write dist/config.json → greenearth-prod
    - write functions/.env → APP_ORIGIN, KID, JWKS from GitHub Variables
    - validate production configuration
    - deploy Firestore rules, indexes, and TTL policies to greenearth-prod
    - deploy the Firebase Hosting live channel and the functions
    - deploy the branded link redirects
```

The same rules and indexes are configured independently for both named databases.
Stage deployments target only `greenearth-stage`; production deployments target
only `greenearth-prod`. The shared deployment helper also idempotently enables
`expires_at` TTL on `feed_cache`, `feed_cache_meta`, `seen_posts`, `discarded_posts`, `feed_debug`,
`feed_snapshots`, `followed_users_cache`, `user_history_cache`, `preview_piles`,
and `preview_block_statuses`. Firebase checks function source and configuration
hashes and skips unchanged functions rather than creating unnecessary revisions.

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
Elasticsearch path. The ordering also applies to `preview_piles` and
`preview_block_statuses`. API writes to them fail softly: if they are rejected,
settings previews still work, but every ranking-only change runs the full
pipeline.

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
- `preview_piles.*` — the scored candidates, with embeddings, of a settings
  preview's last full run, kept for re-ranking (#143).
- `preview_block_statuses.*` — the block status of each author in that pile,
  keyed by DID (#143).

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
cp public/config.stage.json dist/config.json

# Deploy stage Firestore configuration and a Hosting preview separately.
# firebase.stage.json sends /api and sign-in to the stage services.
./scripts/deploy-firestore.sh stage
firebase --config firebase.stage.json hosting:channel:deploy stage --project greenearth-471522

# A functions deploy also needs functions/.env, with the values that ci.yml (stage)
# or deploy.yml (production) writes there.

# Production uses ./scripts/deploy-firestore.sh prod and the live Hosting channel. Do
# not run those commands without an explicit production approval.
```

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| CI deploy fails with auth error | `FIREBASE_SERVICE_ACCOUNT` secret missing or expired | Regenerate service account key in Firebase Console, update GitHub Secret |
| Functions return "APP_ORIGIN not configured" | GitHub Variable `APP_ORIGIN` missing | Add the variable in repo Settings |
| Functions return "Failed to load JWKS" | `BLUESKY_OAUTH_PUBLIC_JWKS` variable missing or malformed | Check that the full `{"keys":[...]}` JSON is set |
| OAuth fails: "client_id could not be fetched" | `APP_ORIGIN` doesn't match deployed URL | Production must use `https://app.greenearth.social`. Stage uses the preview channel URL that its deploy printed |
| OAuth fails: "Invalid client assertion" | Private key out of sync | Re-run `firebase functions:secrets:set BLUESKY_OAUTH_CLIENT_PRIVATE_KEY` |
| Stage deploys but prod doesn't | `production` environment not approved | Go to Actions → pending deploy → Review deployments → Approve |
| Deploy cannot download `dist` or `functions-build` | The approval-gated deployment outlived artifact retention | Artifacts are retained for 7 days; rerun the full CI workflow to recreate artifacts for an already-expired run |
