# AGENTS.md: `frontend`

The MySky web app (Lit, MobX, Vite). It shows a user the feed the `api` repo served them, with each
post's scores and sources, and lets them tune it on the Settings page with a live preview.

**Data flow:** `src/main.ts` loads `/config.json`, builds mock or real services, puts them in a
`RootStore` and then loads `<app-shell>`, which does the routing. Pages and components get the stores from
`getRootStore()`. Stores reach the api (`/api/*`), Firebase Auth and Firestore only through the
interfaces in `src/services`.

**Sign-in** is Bluesky OAuth, done by the Cloud Functions in `functions/src/auth/`. They mint a Firebase
token and redirect to `#/auth/finish`. The [README](README.md#oauth-flow) has the steps.

This repo also owns all Firebase configuration: rules, indexes, TTL policies, emulators, Functions, Hosting.

## Where things live

- `src/components/app-shell.ts`: hash routes, navigation, tab selection, end of sign-in. Route helpers are in `src/utils/app-route.ts`.
- `src/pages/`: feed, settings and feedback pages. `settings-page.ts` holds the state; its templates are
  functions in `settings-page-*.ts`. See [FEED_CONTROLS.md](Documentation/FEED_CONTROLS.md#settings-page-files).
- `src/stores/`: `feed-store` (served feeds), `preferences-store` (saved controls, prompt, presets),
  `settings-preview-store` (previews), and small ones for auth, account, UI and feedback.
- `src/models/`, `src/utils/`: pure functions and types. Large components keep their CSS in `*.styles.ts`.
- `src/test/`: Vitest. `e2e/`: Playwright, with mock services.

## Commands

```sh
npm run dev                   # port 3000, mock services
npm run lint && npm run typecheck && npm run test:unit && npm run build
npm run test:e2e              # PLAYWRIGHT_PORT picks another port
npm run test:rules            # firestore.rules; needs the Firestore emulator
npx vitest run src/test/feed-store.test.ts
cd functions && npm run build
```

`devctl test frontend`, from the `internal-tools` repo, runs the unit tests in the shared dev environment.
[LOCAL_DEV_ENVIRONMENT.md](Documentation/LOCAL_DEV_ENVIRONMENT.md) covers the full local stack. To run
against the emulators, a local api and real Bluesky sign-in without it, set up the env files in
[LOCAL_OAUTH_TEST.md](Documentation/LOCAL_OAUTH_TEST.md), then
`VITE_USE_MOCK_SERVICES=false VITE_USE_FIREBASE_EMULATORS=true npm run dev`.

**Never edit `.env` files or Firebase secrets, or run a deploy, without explicit permission.**

## Conventions

- Stores never import Firebase or call HTTP. Add a method to a service interface, its real implementation and its mock.
- Tailwind classes do nothing inside components, because of the shadow DOM. Write CSS in `static styles`,
  with the `--bluesky-*` variables from `src/styles/index.css`.
- Give each `<img>` in a component `width` and `height` attributes, so alt text doesn't flash before the CSS applies.
- An event handler that returns nothing needs braces: `@click=${() => { this.#open(); }}`. Lint rejects the short form.
- Don't run `npm run format` on files you aren't rewriting: many aren't formatted with prettier, and CI doesn't check.
- Keep `useDefineForClassFields: false` in `tsconfig.json`: the Lit decorators and MobX need it.

## Couplings that break things

**With the api**
- Preferences are per feed and sparse. Deploy and roll back changes to that contract together with the api. Never
  use one feed's values for another ([FEED_CONTROLS.md](Documentation/FEED_CONTROLS.md)).
- A save without a preset clears the stored one, so pass `savePatch` the preset when the values still make one up.
- `MAX_PROMPT_CHARS` in `settings-page-config.ts` must match the api's limit.
- Deploy a new index exemption or TTL policy here before the api that needs it ([CI_CD.md](Documentation/CI_CD.md)).

**With `firestore.rules`**
- The rules list every field of a feedback note, the presets, feeds and value ranges, and the length limit
  (`FEEDBACK_MAX_LENGTH`). A new one of these needs a rules change, or feedback notes are refused.
- User documents are keyed by the DID without `did:plc:`. Other DIDs, such as `did:web:`, are kept whole.

**In tests**
- Page tests replace the stores with `vi.mock("../main")`. Vitest applies it to one file only, so every test
  file needs its own. `settings-page-test-state.ts` holds the mock stores of the settings page tests. It must not import
  the page: the tests would hang.
- Tests read `SomeComponent.styles.cssText`, so `styles` must stay one `css` result, not an array.

**Elsewhere**
- `settings-page-responsive.styles.ts` must come last in `settings-page.styles.ts`: it overrides the others.
- Each function has a prod and a `Stage` export. Add both, and list them in `firebase.json`, `firebase.stage.json`
  and the deploy commands in both workflows.
- The dev environment in `internal-tools` builds its emulator config from `firebase.json`, so check it after changing that file.
