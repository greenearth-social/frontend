# GreenEarth Feed Debug — Frontend

The MySky web app. It shows a user the Bluesky feed MySky served them, explains why each post is there, and lets them tune the feed with a live preview.

## Tech Stack

| Layer                | Technology                                                              |
| -------------------- | ----------------------------------------------------------------------- |
| **UI Framework**     | [Lit](https://lit.dev/) (Web Components + Shadow DOM)                   |
| **State Management** | [MobX](https://mobx.js.org/)                                            |
| **Build Tool**       | [Vite](https://vitejs.dev/) (port 3000)                                 |
| **Language**         | TypeScript (strict mode)                                                |
| **Auth**             | Firebase Auth (custom tokens via Bluesky OAuth)                         |
| **Database**         | Cloud Firestore (path-based reads, create-only feedback collection)     |
| **Styling**          | CSS custom properties (`--bluesky-*` theme) + Tailwind (light DOM only) |
| **Testing**          | Vitest (happy-dom) + Playwright (Chromium)                              |
| **UI Library**       | WebAwesome (buttons, spinners, avatars, icons)                          |

## Quick Start

### Standalone mock frontend

```sh
npm install
npm run dev        # starts Vite dev server on port 3000 (mock services by default)
```

Mock services are enabled when `VITE_USE_MOCK_SERVICES=true` (the default). This gives you a fully functional UI with hardcoded feed data — no Firebase or backend required.

### Full local stack

```sh
cd ../internal-tools/devenv
./devctl bootstrap
```

The shared development environment runs the frontend against the local API,
Firebase Auth and Firestore emulators, seeded Bluesky data, and the real
inference service without requiring credentials. It disables frontend mock
services, supplies the emulator configuration, and keeps Vite hot reload
enabled.

After bootstrap, run `./devctl login`, open the printed local sign-in URL, run
`./devctl feed`, and reload the frontend to see a feed snapshot. The UI's
handle-based sign-in is also backed by the credential-free local auth shim.

Run `./devctl pull` from `internal-tools/devenv` to safely fetch and
fast-forward sibling repositories at the start of a task. To test the local
feeds through a real Bluesky account, configure the ngrok token, development
account handle, and Bluesky app password described in the local environment
guide, then use `./devctl bsky up`, `./devctl bsky status`, and
`./devctl bsky down`.

See the [local development environment guide](Documentation/LOCAL_DEV_ENVIRONMENT.md)
for setup, frontend test commands, and troubleshooting. Developers working
specifically on the real Bluesky OAuth flow should use the
[local OAuth testing guide](Documentation/LOCAL_OAUTH_TEST.md).

### Firebase emulators

This repository is the canonical owner of all Firebase configuration. Start all
configured emulators here with `npm run emulators`, or start only Firestore for
API development with `npm run emulators:firestore`. Both frontend and API local
clients use the `greenearth-471522` emulator project namespace; an emulator host
setting keeps this traffic local rather than sending it to production.

## Architecture

```
src/
  services/         → Service interfaces: auth, feed api, analytics, feedback
  │                    + real implementations (api/, firebase/, analytics/, feedback/) and mock/
  │                    + ServiceProvider DI bag
  stores/           → MobX stores: Auth, Account, Feed, Preferences, SettingsPreview, Feedback, UI
  │                    Never import Firebase or HTTP directly
  │                    RootStore owns everything + ServiceProvider
  models/           → Domain types (feed snapshots, Bluesky accounts, scores)
  components/       → Lit web components (app-shell, feed cards, charts, sliders)
  pages/            → Page-level Lit components (feed, settings, feedback)
  config/           → Parsing of the runtime config, /config.json
  constants/        → Feeds, time windows, feedback limits
  styles/           → Global CSS custom properties (Bluesky theme)
  main.ts           → Entry point; getRootStore() is the DI accessor
  utils/            → Pure helpers (routes, source weight math, relative time)
functions/          → Cloud Functions for Bluesky sign-in
```

[Feed controls and the Settings page](Documentation/FEED_CONTROLS.md) explains the controls, the
preferences contract with the api, and how a change becomes a preview.

### Dependency Injection

`main.ts` is the composition root. It reads `VITE_USE_MOCK_SERVICES` at startup and wires up either mock or real service implementations into a `ServiceProvider`, which is passed to `RootStore`. All stores and components access services exclusively through the store hierarchy — they never import Firebase, atproto, or HTTP modules directly.

```ts
// Any component can access the full store tree:
import { getRootStore } from "../main";
const rootStore = getRootStore();
```

### Routing

Hash-based SPA routing handled entirely in `app-shell.ts`:

| Hash             | Page          | Description                                                   |
| ---------------- | ------------- | ------------------------------------------------------------- |
| `#/feed`         | Feed Page     | Default. The served feed with tabs + pagination               |
| `#/feedback`     | Feedback      | Feedback form: note saved to Firestore, event sent to PostHog |
| `#/settings`     | Settings      | Feed-specific controls with a live preview                    |
| `#/controls`     | Redirect      | Legacy route; history-replaced with `#/settings`              |
| `#/how-it-works` | Redirect      | Legacy route; history-replaced with `#/settings`              |
| `#/auth/finish?token=...` | (inline) | Completes a successful OAuth callback                   |
| `#/auth/finish?error=...` | (inline) | Returns OAuth failures to the signed-out form           |

A feed name can follow the page, as in `#/settings/your-feed`. `src/utils/app-route.ts` has the query
parameters: `?why=` opens a post's explanation, `?tune=` a control, and `?preset=` applies a preset.
Route changes scroll the center column to the top.

## Product analytics

The frontend uses a shared PostHog client for product events. Feedback notes are
saved in two places: a create-only Firestore `feedback` document with the
sender's current settings, then a survey event sent directly to PostHog's capture
API without those settings. The form shows success only when both succeed. A
failed or timed-out send keeps the text, and a retry sends only the missing part.
PostHog's acknowledgement confirms it accepted the request; ingestion and Discord
delivery happen later.
Network capture is enabled only by the production runtime
configuration; stage, local development, mocks, and tests use no-op analytics.
Autocapture, generic pageviews, exception capture, heatmaps, and session replay
are disabled.

Custom product events are `signInCompleted`, `signInFailed`,
`settingsViewed`, `feedControlChanged`, `feedControlChangeFailed`,
`presetPicked`, `presetPickFailed`, `promptFitted`,
`howItWorksComponentClicked`, and `postOpenedInBluesky`.
`src/services/analytics/types.ts` also declares `controlHelpOpened` and
`howItWorksViewed`, but nothing sends them
([#198](https://github.com/greenearth-social/frontend/issues/198)). Every event includes the frontend surface, environment,
release SHA, sanitized app route, and schema version. Users are identified by
their Bluesky DID and reset on logout. Event payloads must never include OAuth
tokens, entered handles, raw errors, post content, or author details.

Feed-specific events use the API feed rkey in `feed_name` (`your-feed`,
`best-of-friends`, or `random`) plus a human-readable `feed_label`. Each
feedback surface has its own PostHog survey. The app shows a form only for the
`general` surface, on the Feedback page; `controls` and `howItWorks` are still
configured but unused.
Survey responses are segmented with `feedback_context_key` (`<surface>:<feed>`)
and a unique `feedback_submission_id`. They include the selected feed's
`api_release_sha` (not the frontend build SHA); detailed snapshot metadata is
included only when the loaded snapshot belongs to the selected feed.

### Responsive Layout

Responsive layout managed by `app-shell`:

| Breakpoint        | Behavior                                                             |
| ----------------- | -------------------------------------------------------------------- |
| **< 1024px**      | Left sidebar hidden; hamburger drawer menu; center column full width |
| **≥ 1024px**      | Left sidebar visible (275px, or 72px when collapsed); center column max 900px; on Settings it fills the rest of the 1275px layout |

### OAuth Flow

```
User enters a handle and clicks "Continue with Bluesky"
  → GET /auth/bluesky?return_url=/feed&handle=...  (Cloud Function: authBluesky)
  → Looks up the account's authorization server and starts a session there
  → Redirect to that server's authorization page
  → User consents
  → The server redirects to /oauth/callback        (Cloud Function: oauthCallback)
  → Exchanges code, mints Firebase custom token
  → Redirects to /#/auth/finish?token=...          (app-shell handles this)
  → signInWithCustomToken(token)                   (FirebaseAuthService)
  → Redirect to #/feed
```

If authorization is canceled or the callback fails, `oauthCallback` instead
redirects with one of the bounded `access_denied`, `provider_error`, or
`callback_failed` categories. The app replaces the callback URL with `#/feed`
and displays a retryable message on the signed-out form.

Cloud Functions live in `functions/src/auth/` and serve:

- `oauthClientMetadata` → `/.well-known/oauth-client-metadata`
- `oauthJwks` → `/.well-known/jwks.json`
- `authBluesky` → `GET /auth/bluesky`
- `oauthCallback` → `GET /oauth/callback`

The OAuth session travels encrypted in the `state` parameter; nothing is stored in Firestore. Each
function has a second export for stage, such as `authBlueskyStage`.

The Vite dev server proxies these paths to the Firebase Functions emulator on port 5001.

## Shadow DOM and Styling

Lit components use Shadow DOM. **Tailwind class names do not penetrate shadow roots.** All component styling must use explicit CSS in `static styles`; large components keep it in a `*.styles.ts` file next to them. CSS custom properties (`var(--bluesky-*)`) pass through Shadow DOM boundaries and are the primary mechanism for theme consistency.

The Bluesky dark theme variables are defined in `src/styles/index.css` and include `--bluesky-bg`, `--bluesky-surface`, `--bluesky-text`, `--bluesky-accent`, etc.

## Key Components

| Component            | Tag                    | Role                                                                       |
| -------------------- | ---------------------- | -------------------------------------------------------------------------- |
| `app-shell`          | `<app-shell>`          | Main layout, routing, sidebar nav, user menu, OAuth finish handler         |
| `feed-view`          | `<feed-view>`          | Renders list of `<feed-item-card>` components                              |
| `feed-item-card`     | `<feed-item-card>`     | Single post: author, content, Source/Tone/Politics boxes, Full explanation |
| `why-this-post`      | `<why-this-post>`      | Full explanation of one post, on the feed page and in the settings preview |
| `settings-feed-preview` | `<settings-feed-preview>` | Preview on the Settings page; animates posts to their new places |
| `source-mix-card`    | `<source-mix-card>`    | Where these posts came from: found/shown sentence, source bar and legend   |
| `feed-tabs`          | `<feed-tabs>`          | Horizontal scrollable tab bar with gradient fade edges                     |
| `icon-range-slider`  | `<icon-range-slider>`  | Accessible horizontal/vertical slider with tick marks                      |
| `generator-badge`    | `<generator-badge>`    | Colored pill badge for feed generator names + scores                       |
| `pagination-control` | `<pagination-control>` | Page buttons, ellipsis, per-page selector                                  |

`src/components/icon-library.ts` is not an element. It registers the app's icons with WebAwesome.

## Firestore Security Rules

Rules, composite indexes, TTL policies, emulator settings, Functions, and
Hosting configuration are all deployed from this repository. API deployments
do not modify Firebase state.

Each user can read only their own documents, and a signed-in user can create feedback notes:

```
/users/{docId}                      → allow read if uid matches
/users/{docId}/feed_debug/{reqId}   → allow read if uid matches
/feedback/{submissionId}            → allow create if uid matches and the fields check out; no read, update or delete
everything else                     → deny
```

The `docId` is the user's DID with the `did:plc:` prefix stripped.

### Rules tests

`src/test/firestore-rules.test.ts` runs against the Firestore emulator. With the
shared environment up, run it from `internal-tools/devenv`:

```sh
./devctl exec frontend env FIRESTORE_EMULATOR_HOST=firebase:18080 npm run test:rules
```

`npm run test:rules` fails if any of the tests fails or is skipped.
`npm run test:unit` skips them when `FIRESTORE_EMULATOR_HOST` is unset. CI starts
its own Firestore emulator and runs `test:rules`, so a rule that breaks a test
fails the `ci` check.

## Environment Variables

| Variable                      | Default             | Description                                       |
| ----------------------------- | ------------------- | ------------------------------------------------- |
| `VITE_USE_MOCK_SERVICES`      | `true`              | Use mock auth + feed data (no Firebase)           |
| `VITE_USE_FIREBASE_EMULATORS` | `false`             | Connect Firebase SDK to local emulators           |
| `VITE_FIREBASE_PROJECT_ID`    | `greenearth-471522` | Firebase project                                  |
| `VITE_FIREBASE_API_KEY`       | —                   | Web app API key                                   |
| `VITE_FIREBASE_AUTH_DOMAIN`   | —                   | Auth domain                                       |
| `VITE_FIREBASE_APP_ID`        | —                   | Web app ID                                        |
| `VITE_ALLOWED_HOSTS`          | `localhost`         | Vite dev server allowed hosts (for ngrok tunnels) |
| `VITE_API_BASE_URL`           | `""`                | Backend API base URL                              |

The Cloud Functions read theirs from `functions/.env`; see `functions/.env.example`.

The Firestore database name is loaded at runtime from `/config.json` (`public/config.json` locally), allowing the same SPA bundle to target different databases per environment (e.g., `greenearth-stage` vs `greenearth-prod`).

## Commands

```sh
npm run dev          # Vite dev server (port 3000)
npm run build        # tsc --noEmit && vite build
npm run typecheck    # tsc --noEmit
npm run lint         # eslint . --ext .ts
npm run format       # prettier --write "src/**/*.ts"
npm run test:unit    # vitest run (happy-dom)
npm run test:rules   # Firestore rules tests; needs the emulator
npm run test:e2e     # playwright test (Chromium)
npm run emulators    # Auth + Firestore + Functions emulators
npm run emulators:firestore # Firestore only, including for API development
```

CI pipeline runs: `lint` → `typecheck` → `test:unit` → `test:rules` → `test:e2e` → `build`

## TypeScript Configuration

- `experimentalDecorators: true` — Lit decorators (`@customElement`, `@property`)
- `useDefineForClassFields: false` — required by MobX `makeAutoObservable`
- `verbatimModuleSyntax: true` — must use `import type` for type-only imports
- `noUncheckedIndexedAccess: true` — array index access may be `undefined`
- `strict: true` is fully enabled

## Further Reading

- [AGENTS.md](AGENTS.md) — Short guide for coding agents: layout, conventions, and couplings that break things
- [Feed controls and the Settings page](Documentation/FEED_CONTROLS.md) — Controls, the preferences contract, previews
- [Local development environment](Documentation/LOCAL_DEV_ENVIRONMENT.md) — Credential-free full-stack frontend development with `devctl`
- [Local OAuth testing](Documentation/LOCAL_OAUTH_TEST.md) — Real Bluesky OAuth testing with a public callback origin and client keys
- [CI/CD](Documentation/CI_CD.md) — Pipeline, environment strategy, and deployment
