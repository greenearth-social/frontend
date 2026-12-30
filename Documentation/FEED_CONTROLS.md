# Feed controls and the Settings page

How saved controls reach the app, what each one means, and how a change becomes a preview.

## Controls

The api decides which controls a feed has: a control exists for a feed if the api's preferences response
includes it. Check it with `preferencesStore.supportsControl(feedName, control)`, and read values with
`valuesFor(feedName)`. Values are kept per feed. Never use one feed's value for another, also not in
explanations, analytics or feedback.

| Control (api name) | Property | Range | Default | Meaning |
| --- | --- | --- | --- | --- |
| `source_weights` | `sourceWeights` | 0–1 each, together 1 | 0.3, 0.2, 0.25, 0.25, 0 | Share of each source: `following`, `network_likes`, `authors_topics`, `popular`, `llm` (the Prompt source) |
| `freshness` | `freshness` | 0–5 | 5 | Time window: an index into `FRESHNESS_PRESETS`, from 6 hours to 7 days |
| `purpose` | `purpose` | 0–1 | 0.5 | Tone: 0 is engaging, 1 is constructive |
| `politics` | `politics` | 0–2, steps of 0.5 | 0.5 | Multiplies the ranking score of political posts. 1 is neutral. At 0, political posts can still appear |
| `author_penalty` | `authorPenalty` | 0–1 | 0.7 | Spreads out posts by the same author |
| `topic_penalty` | `topicPenalty` | 0–1 | 0.7 | Spreads out posts on the same topic |

- Your Feed has all of them. In the mock services, Best of Friends has all but the sources, and Random only the time window.
- The left panel lists only Your Feed (`PANEL_FEED_IDS`), and routes to the other feeds open it instead.
- The two penalty sliders run the other way from the saved value: right means "more often" (`flipPenalty`).
- The api multiplies a penalty by 0.5 to get its diversification coefficient. The app only ever sees the 0–1 value.
- The Prompt source stays at 0 until the account has a fitted prompt. Accounts without the api's
  `llm-cg` flag don't see it.

To give a feed an existing control, change the api's feed configuration, then check that `settings-page.ts` shows it
for that feed: the sources, Tone and Politics, and the variety sliders also depend on the feed's name there (Random shows only the time window). A new control also needs types
in `src/services/types.ts`, entries in `src/models/feed-preferences.ts`, mapping in `feed-api-service.ts`, analytics
properties in `src/stores/preference-events.ts`, a template, and a change to `firestore.rules`, which checks
the settings saved with a feedback note.

## The contract with the api

`GET /api/feeds/preferences` returns the saved controls of each feed. It is sparse: a missing control means the feed
doesn't have it.

```json
{
  "feeds": {
    "your-feed": {
      "source_weights": {
        "following": 0.3, "network_likes": 0.2, "authors_topics": 0.25, "popular": 0.25, "llm": 0
      },
      "freshness": 5,
      "purpose": 0.5,
      "politics": 0.5,
      "author_penalty": 0.7,
      "topic_penalty": 0.7,
      "preset": "balanced"
    }
  }
}
```

`PATCH /api/feeds/preferences/<feed>` saves some controls of one feed. Deploy and roll back changes to this contract
together with the api, and keep the mock service and test fixtures on the same shape. Don't bring back the old flat
response or the global `PUT`.

## Saving

`preferencesStore.savePatch(feedName, patch, origins, preset)` shows the new values at once and sends the saves of a feed
one after another. If a save fails, its controls go back to the last value the api confirmed. Each control of each feed has
its own version number, so an old answer can't overwrite a newer edit.

**Presets** are named sets of values. Their values come from `GET /api/feeds/presets`; the tile text and icons
are in `src/pages/settings-page-presets.ts`. The api drops the stored preset on every save that doesn't name one, so
pass it when the values still make one up. Reset on Your Feed reports the `balanced` preset, so
`DEFAULT_PREFERENCES` must equal the api's definition of it.

## From a change to a preview

1. The page saves the change and starts a pause: 250 ms for a ranking change, 600 ms for one that changes which posts are
   picked (sources, time window, prompt, preset, reset). Another change restarts the pause.
2. Then a run starts. It waits for the saves to finish, asks the api for a preview, and asks it to accept that
   preview, so MySky serves the same posts. If the api answers 409, the page sends the settings again and retries once.
3. The posts move to their new places, and `settings-preview-store` takes the new list.

- A change made during a run makes that run stale: its result is dropped and another run follows.
- Runs go out one at a time per store, not per page (`preview-run-queue.ts`), so a new visit to Settings
  waits for a run that an earlier visit left behind.
- If the api couldn't check who has blocked whom, the preview is shown but not accepted.
- The feed to compare with is the newest one the user was served, or a new preview if that is over 10 minutes old.

## Settings page files

All in `src/pages/`:

| File | What it holds |
| --- | --- |
| `settings-page.ts` | The `<settings-page>` element: state, saving, undo, preview runs, the prompt editor |
| `settings-page-sources.ts` | Source dial and the "Where posts come from" view |
| `settings-page-ranking.ts` | Tone and Politics |
| `settings-page-variety.ts` | The variety and time window view |
| `settings-page-presets.ts` | Preset tiles |
| `settings-page-movement-line.ts` | The line under the preview header, and the progress text |
| `settings-page-labels.ts` | Label rows and help buttons above the sliders |
| `settings-detail-dialog.ts` | The help sheet |
| `settings-page-config.ts` | Help text, the words shown for each value, the prompt's length limit |
| `settings-patch.ts` | Helpers for undo entries and saves |
| `preview-run-queue.ts` | Sends preview runs one at a time |
| `settings-page.styles.ts` | Joins the `settings-page-*.styles.ts` files. The responsive one must come last |

The templates are functions that take values and callbacks. State stays on the element.

The tests are split the same way: `src/test/settings-page-*.test.ts`, with shared mock stores in
`settings-page-test-state.ts` and DOM helpers in `settings-page-test-helpers.ts`. `settings-page-prompt-fit.test.ts` uses the real
stores. The mock stores are not fully reset between tests
([#200](https://github.com/greenearth-social/frontend/issues/200)).
