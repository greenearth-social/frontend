import { makeAutoObservable, runInAction } from "mobx";
import type { RootStore } from "./root-store";
import type {
  FeedPreferences,
  FeedPreset,
  FeedPresetsByFeed,
  LlmPrompt,
  Preferences,
  PresetKey,
  SavedFeedPreferences,
  SourceWeights,
} from "../services/types";
import { ALGORITHM_IDS, feedAnalyticsProperties, type AlgorithmId } from "../constants/algorithms";
import type { FeedControlEventProperties, FeedControlName } from "../services/analytics/types";
import { FRESHNESS_PRESETS } from "../constants/preferences";
import { FeedApiError } from "../services/types";
import { describeLlmPromptError, type LlmPromptFailure } from "../utils/llm-prompt-error";

export type SourceWeightChangeOrigin =
  | "following"
  | "network_likes"
  | "authors_topics"
  | "popular"
  | "llm"
  | "source_mix_master"
  | "reset_defaults"
  | "undo"
  | "redo"
  | "preset"
  | "preset_link";

export const DEFAULT_SOURCE_WEIGHTS: SourceWeights = {
  following: 0.3,
  networkLikes: 0.2,
  authorsTopics: 0.25,
  popular: 0.25,
  llm: 0,
};

export const DEFAULT_PREFERENCES: Preferences = {
  sourceWeights: DEFAULT_SOURCE_WEIGHTS,
  freshness: 5,
  politics: 0.5,
  purpose: 0.5,
  authorPenalty: 0.7,
  topicPenalty: 0.7,
};

// The prompt source only exists on Your Feed.
export const LLM_PROMPT_FEED: AlgorithmId = "your-feed";

const CONTROL_PROPERTIES: Record<FeedControlName, keyof Preferences> = {
  source_weights: "sourceWeights",
  freshness: "freshness",
  politics: "politics",
  purpose: "purpose",
  author_penalty: "authorPenalty",
  topic_penalty: "topicPenalty",
};

export const PROPERTY_CONTROLS: Partial<Record<keyof Preferences, FeedControlName>> = {
  sourceWeights: "source_weights",
  freshness: "freshness",
  politics: "politics",
  purpose: "purpose",
  authorPenalty: "author_penalty",
  topicPenalty: "topic_penalty",
};

const RESETTABLE_CONTROLS_BY_FEED: Record<AlgorithmId, FeedControlName[]> = {
  "your-feed": ["source_weights", "freshness", "purpose"],
  "best-of-friends": ["freshness", "purpose"],
  random: ["freshness"],
};

function clonePreferences(values: Preferences): Preferences {
  return {
    ...values,
    sourceWeights: { ...values.sourceWeights },
  };
}

function defaultValuesByFeed(): Record<AlgorithmId, Preferences> {
  return Object.fromEntries(
    ALGORITHM_IDS.map((feedName) => [feedName, clonePreferences(DEFAULT_PREFERENCES)]),
  ) as Record<AlgorithmId, Preferences>;
}

function emptyControlsByFeed(): Record<AlgorithmId, FeedControlName[]> {
  return {
    "your-feed": [],
    "best-of-friends": [],
    random: [],
  };
}

function emptyPresetsByFeed(): Record<AlgorithmId, PresetKey | null> {
  return {
    "your-feed": null,
    "best-of-friends": null,
    random: null,
  };
}

// The preset the reset reports: Your Feed's defaults are the Balanced preset.
export function resetPresetFor(feedName: AlgorithmId): PresetKey | null {
  return feedName === LLM_PROMPT_FEED ? "balanced" : null;
}

type PresetPickOrigin = "preset" | "preset_link";

function isPresetPickOrigin(
  origin: SourceWeightChangeOrigin | undefined,
): origin is PresetPickOrigin {
  return origin === "preset" || origin === "preset_link";
}

// The api's saved values carry the reported preset next to the controls; the
// controls go into the values, the preset into its own map.
function splitSaved(saved: SavedFeedPreferences): {
  controls: FeedPreferences;
  preset: PresetKey | null;
} {
  const { preset, ...controls } = saved;
  return { controls, preset: preset ?? null };
}

function emptyPendingSavesByFeed(): Record<AlgorithmId, Set<Promise<boolean>>> {
  return {
    "your-feed": new Set(),
    "best-of-friends": new Set(),
    random: new Set(),
  };
}

function emptySaveQueuesByFeed(): Record<AlgorithmId, Promise<void>> {
  return {
    "your-feed": Promise.resolve(),
    "best-of-friends": Promise.resolve(),
    random: Promise.resolve(),
  };
}

function sourceWeightsEqual(a: SourceWeights, b: SourceWeights): boolean {
  return (
    a.following === b.following &&
    a.networkLikes === b.networkLikes &&
    a.authorsTopics === b.authorsTopics &&
    a.popular === b.popular &&
    a.llm === b.llm
  );
}

function controlChanged(
  control: FeedControlName,
  previous: Preferences,
  next: Preferences,
): boolean {
  if (control === "source_weights") {
    return !sourceWeightsEqual(previous.sourceWeights, next.sourceWeights);
  }
  return previous[CONTROL_PROPERTIES[control]] !== next[CONTROL_PROPERTIES[control]];
}

// The preset before and after a save, for the control events it sends.
export interface PresetChange {
  previous: PresetKey | null;
  next: PresetKey | null;
}

function numericEventProperties(
  control: Exclude<FeedControlName, "source_weights">,
  previousValues: Preferences,
  newValues: Preferences,
  origin?: SourceWeightChangeOrigin,
): FeedControlEventProperties {
  const property = CONTROL_PROPERTIES[control] as
    "freshness" | "politics" | "purpose" | "authorPenalty" | "topicPenalty";
  const previousValue = previousValues[property];
  const newValue = newValues[property];
  const base: FeedControlEventProperties = {
    control_name: control,
    // Only preset, link and reset saves tag numeric controls with an origin.
    ...(origin ? { change_origin: origin } : {}),
    previous_value: previousValue,
    new_value: newValue,
  };

  if (control === "freshness") {
    return {
      ...base,
      previous_label: FRESHNESS_PRESETS[previousValue]?.label ?? `Preset ${String(previousValue)}`,
      new_label: FRESHNESS_PRESETS[newValue]?.label ?? `Preset ${String(newValue)}`,
      previous_hours: FRESHNESS_PRESETS[previousValue]?.hours ?? 0,
      new_hours: FRESHNESS_PRESETS[newValue]?.hours ?? 0,
    };
  }
  if (control === "purpose") {
    return {
      ...base,
      previous_label: `E:${(1 - previousValue).toFixed(2)} C:${previousValue.toFixed(2)}`,
      new_label: `E:${(1 - newValue).toFixed(2)} C:${newValue.toFixed(2)}`,
      previous_engaging_weight: 1 - previousValue,
      new_engaging_weight: 1 - newValue,
      previous_constructive_weight: previousValue,
      new_constructive_weight: newValue,
    };
  }
  return {
    ...base,
    previous_label: previousValue.toFixed(2),
    new_label: newValue.toFixed(2),
  };
}

function controlEventProperties(
  control: FeedControlName,
  previousValues: Preferences,
  newValues: Preferences,
  origin: SourceWeightChangeOrigin | undefined,
  presets: PresetChange,
): FeedControlEventProperties {
  const presetProperties = { previous_preset: presets.previous, preset: presets.next };
  if (control !== "source_weights") {
    return {
      ...numericEventProperties(control, previousValues, newValues, origin),
      ...presetProperties,
    };
  }
  return {
    ...presetProperties,
    control_name: control,
    ...(origin ? { change_origin: origin } : {}),
    previous_following_weight: previousValues.sourceWeights.following,
    new_following_weight: newValues.sourceWeights.following,
    previous_network_likes_weight: previousValues.sourceWeights.networkLikes,
    new_network_likes_weight: newValues.sourceWeights.networkLikes,
    previous_authors_topics_weight: previousValues.sourceWeights.authorsTopics,
    new_authors_topics_weight: newValues.sourceWeights.authorsTopics,
    previous_popular_weight: previousValues.sourceWeights.popular,
    new_popular_weight: newValues.sourceWeights.popular,
    previous_llm_weight: previousValues.sourceWeights.llm,
    new_llm_weight: newValues.sourceWeights.llm,
  };
}

export class PreferencesStore {
  root: RootStore;
  valuesByFeed = defaultValuesByFeed();
  controlsByFeed = emptyControlsByFeed();
  // Preset definitions from the api. Empty until loaded, or if the request
  // fails; the tiles hide then.
  presetsByFeed: FeedPresetsByFeed = {};
  presetsLoaded = false;
  // The preset each feed reports (null: none). Optimistic while a save runs.
  presetByFeed = emptyPresetsByFeed();
  isLoading = false;
  hasLoaded = false;
  // Whether the api lets this account use the prompt source (llm-cg flag).
  llmCgEnabled = false;
  llmPrompt: LlmPrompt | null = null;
  // Kept here, not on the settings page, so they survive the page being
  // closed or the feed being switched while a fit runs.
  isFittingLlmPrompt = false;
  isRemovingLlmPrompt = false;
  isRefreshingLlmPrompt = false;
  llmPromptFailure: LlmPromptFailure | null = null;
  // The visible Settings page must invalidate history/locks after a removal or conflict.
  llmPromptResetFresh = false;
  // A prompt was fitted and the settings page has not reacted to it yet.
  llmPromptFresh = false;
  private saveSequence = 0;
  private saveVersions: Record<string, number> = {};
  private loadPromise: Promise<void> | null = null;
  private accountGeneration = 0;
  private llmStatusRequest = 0;
  private accountId: string | null = null;
  private pendingSavePromisesByFeed = emptyPendingSavesByFeed();
  private saveQueueByFeed = emptySaveQueuesByFeed();
  // What the api last confirmed per feed. A failed save rolls back to it.
  private confirmedByFeed = defaultValuesByFeed();
  private confirmedPresetByFeed = emptyPresetsByFeed();
  // Saves in flight, per `feed:control` and `feed:preset`.
  private savesInFlight = new Map<string, number>();
  // Keys where a snapshot sync confirmed something the screen doesn't show.
  private confirmedOffScreen = new Set<string>();

  constructor(root: RootStore) {
    this.root = root;
    makeAutoObservable<
      PreferencesStore,
      | "pendingSavePromisesByFeed"
      | "saveQueueByFeed"
      | "confirmedByFeed"
      | "confirmedPresetByFeed"
      | "savesInFlight"
      | "confirmedOffScreen"
    >(this, {
      root: false,
      pendingSavePromisesByFeed: false,
      saveQueueByFeed: false,
      confirmedByFeed: false,
      confirmedPresetByFeed: false,
      savesInFlight: false,
      confirmedOffScreen: false,
    });
  }

  activateAccount(accountId: string): void {
    if (this.accountId !== accountId) {
      this.reset();
      this.accountId = accountId;
    }
    void this.load();
  }

  // The llm source weight may only rise above 0 once a prompt is fitted and
  // stored; the server is the source of truth for that.
  get llmPromptFitted(): boolean {
    return this.llmPrompt !== null;
  }

  // Gives null when the account changed while the fit was running, so one
  // account's prompt never lands in another's settings.
  async fitLlmPrompt(prompt: string): Promise<LlmPrompt | null> {
    if (this.isFittingLlmPrompt || this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt)
      return null;
    const generation = this.accountGeneration;
    this.isFittingLlmPrompt = true;
    this.llmPromptFailure = null;
    try {
      const fitted = await this.root.services.feedApiService.fitLlmPrompt(prompt);
      if (generation !== this.accountGeneration) return null;
      // A prompt status still on its way is older than this fit.
      runInAction(() => {
        this.llmStatusRequest++;
        this.llmPrompt = fitted;
        this.llmPromptFresh = true;
      });
      this.root.services.analyticsService.capture("promptFitted", {
        ...feedAnalyticsProperties(LLM_PROMPT_FEED),
      });
      return fitted;
    } catch (error) {
      if (generation !== this.accountGeneration) return null;
      const failure = describeLlmPromptError(error);
      if (
        failure.category === "prompt_changed" &&
        !(await this.refreshLlmPromptState(generation))
      ) {
        failure.message =
          "Your prompt changed in another session. Reload Settings before trying again.";
      }
      if (generation !== this.accountGeneration) return null;
      runInAction(() => {
        this.llmPromptFailure = failure;
      });
      console.error("Prompt generation failed", {
        category: failure.category,
        errorType: error instanceof Error ? error.name : typeof error,
        status: error instanceof FeedApiError ? error.status : undefined,
        requestId: error instanceof FeedApiError ? error.requestId : undefined,
      });
      throw error;
    } finally {
      if (generation === this.accountGeneration) {
        runInAction(() => {
          this.isFittingLlmPrompt = false;
        });
      }
    }
  }

  dismissLlmPromptFailure(): void {
    this.llmPromptFailure = null;
  }

  async removeLlmPrompt(promptKey: string): Promise<boolean> {
    if (this.isFittingLlmPrompt || this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt)
      return false;
    const generation = this.accountGeneration;
    this.isRemovingLlmPrompt = true;
    this.llmPromptFailure = null;
    this.llmStatusRequest++;
    try {
      if (!(await this.waitForPendingSaves(LLM_PROMPT_FEED)))
        throw new Error("Pending settings save failed");
      await this.saveQueueByFeed[LLM_PROMPT_FEED];
      if (generation !== this.accountGeneration) return false;
      const saved = await this.root.services.feedApiService.removeLlmPrompt(promptKey);
      if (generation !== this.accountGeneration) return false;
      runInAction(() => {
        const current = this.valuesFor(LLM_PROMPT_FEED);
        const { controls, preset } = splitSaved(saved);
        this.valuesByFeed[LLM_PROMPT_FEED] = {
          ...current,
          ...controls,
          sourceWeights: { ...(controls.sourceWeights ?? current.sourceWeights) },
        };
        this.applyReportedPreset(LLM_PROMPT_FEED, preset);
        this.confirmSaved(LLM_PROMPT_FEED, saved);
        this.llmStatusRequest++;
        this.llmPrompt = null;
        this.llmPromptFresh = false;
        this.llmPromptResetFresh = true;
      });
      return true;
    } catch (error) {
      if (generation !== this.accountGeneration) return false;
      const failure = describeLlmPromptError(error);
      if (
        failure.category === "prompt_changed" &&
        !(await this.refreshLlmPromptState(generation))
      ) {
        failure.message =
          "Your prompt changed in another session. Reload Settings before trying again.";
      }
      if (generation !== this.accountGeneration) return false;
      runInAction(() => {
        this.llmPromptFailure =
          failure.category === "prompt_changed"
            ? failure
            : {
                category: "system",
                message: "We couldn’t remove your prompt. Please try again.",
              };
      });
      console.error("Prompt removal failed", {
        category: failure.category,
        errorType: error instanceof Error ? error.name : typeof error,
        status: error instanceof FeedApiError ? error.status : undefined,
        requestId: error instanceof FeedApiError ? error.requestId : undefined,
      });
      return false;
    } finally {
      if (generation === this.accountGeneration) {
        runInAction(() => {
          this.isRemovingLlmPrompt = false;
        });
      }
    }
  }

  markLlmPromptResetApplied(): void {
    this.llmPromptResetFresh = false;
  }

  private async refreshLlmPromptState(generation: number): Promise<boolean> {
    const request = ++this.llmStatusRequest;
    this.isRefreshingLlmPrompt = true;
    try {
      await this.waitForPendingSaves(LLM_PROMPT_FEED);
      if (generation !== this.accountGeneration) return false;
      const [status, preferences] = await Promise.all([
        this.root.services.feedApiService.getLlmPrompt(),
        this.root.services.feedApiService.getPreferences(),
      ]);
      if (generation !== this.accountGeneration || request !== this.llmStatusRequest) return false;
      runInAction(() => {
        this.llmCgEnabled = status.enabled;
        this.llmPrompt = status.enabled ? status.prompt : null;
        this.llmPromptFresh = false;
        this.llmPromptResetFresh = true;
        const current = this.valuesFor(LLM_PROMPT_FEED);
        const { controls, preset } = splitSaved(preferences[LLM_PROMPT_FEED] ?? {});
        this.valuesByFeed[LLM_PROMPT_FEED] = {
          ...current,
          ...controls,
          sourceWeights: { ...(controls.sourceWeights ?? current.sourceWeights) },
        };
        this.applyReportedPreset(LLM_PROMPT_FEED, preset);
        this.confirmSaved(LLM_PROMPT_FEED, preferences[LLM_PROMPT_FEED] ?? {});
      });
      return true;
    } catch {
      return false;
    } finally {
      if (generation === this.accountGeneration) {
        runInAction(() => {
          this.isRefreshingLlmPrompt = false;
        });
      }
    }
  }

  markLlmPromptApplied(): void {
    this.llmPromptFresh = false;
  }

  async load(): Promise<void> {
    if (this.hasLoaded) return;
    if (this.loadPromise) return this.loadPromise;
    const generation = this.accountGeneration;
    this.isLoading = true;
    const promise = (async () => {
      let loadedSuccessfully = false;
      // Settings do not wait for the prompt status or the preset definitions;
      // the Prompt card and the tiles show up when they arrive.
      void this.loadLlmStatus(generation);
      void this.loadPresets(generation);
      try {
        const loadedValues = await this.root.services.feedApiService.getPreferences();
        if (generation === this.accountGeneration) {
          for (const feedName of ALGORITHM_IDS) {
            const { controls: feedValues, preset } = splitSaved(loadedValues[feedName] ?? {});
            this.presetByFeed[feedName] = preset;
            this.valuesByFeed[feedName] = {
              ...clonePreferences(DEFAULT_PREFERENCES),
              ...feedValues,
              sourceWeights: {
                ...DEFAULT_SOURCE_WEIGHTS,
                ...(feedValues.sourceWeights ?? {}),
              },
            };
            this.controlsByFeed[feedName] = Object.keys(feedValues)
              .map((property) => PROPERTY_CONTROLS[property as keyof Preferences])
              .filter((control): control is FeedControlName => control !== undefined);
            this.confirmSaved(feedName, { ...this.valuesByFeed[feedName], preset });
          }
          loadedSuccessfully = true;
        }
      } catch (error) {
        console.error("Failed to load preferences:", error);
      } finally {
        if (generation === this.accountGeneration) {
          this.isLoading = false;
          // A failed request must remain retryable the next time Settings is
          // opened instead of permanently treating fallback defaults as saved.
          this.hasLoaded = loadedSuccessfully;
          this.loadPromise = null;
        }
      }
    })();
    this.loadPromise = promise;
    return promise;
  }

  private async loadLlmStatus(generation: number): Promise<void> {
    const request = ++this.llmStatusRequest;
    const llmStatus = await this.root.services.feedApiService
      .getLlmPrompt()
      .catch((error: unknown) => {
        // The prompt feature must never take the settings page down with it.
        console.warn("Prompt status unavailable; hiding the prompt source", error);
        return { enabled: false } as const;
      });
    if (generation !== this.accountGeneration || request !== this.llmStatusRequest) return;
    this.llmCgEnabled = llmStatus.enabled;
    this.llmPrompt = llmStatus.enabled ? llmStatus.prompt : null;
  }

  private async loadPresets(generation: number): Promise<void> {
    try {
      const presets = await this.root.services.feedApiService.getPresets();
      if (generation !== this.accountGeneration) return;
      runInAction(() => {
        this.presetsByFeed = presets;
        this.presetsLoaded = true;
      });
    } catch (error) {
      // Presets are a shortcut; Tune works without them.
      console.warn("Preset definitions unavailable; hiding the preset tiles", error);
    }
  }

  presetsFor(feedName: AlgorithmId): FeedPreset[] {
    return this.presetsByFeed[feedName] ?? [];
  }

  presetFor(feedName: AlgorithmId): PresetKey | null {
    return this.presetByFeed[feedName];
  }

  presetDefinition(feedName: AlgorithmId, key: PresetKey): FeedPreset | undefined {
    return this.presetsFor(feedName).find((preset) => preset.key === key);
  }

  // A preset reported outside a save (prompt removal, reload) replaces any
  // pending optimistic one: those saves were awaited before the request.
  private applyReportedPreset(feedName: AlgorithmId, preset: PresetKey | null): void {
    this.saveVersions[`${feedName}:preset`] = ++this.saveSequence;
    this.presetByFeed[feedName] = preset;
  }

  reset(): void {
    this.accountGeneration++;
    this.saveSequence++;
    this.saveVersions = {};
    this.accountId = null;
    this.valuesByFeed = defaultValuesByFeed();
    this.controlsByFeed = emptyControlsByFeed();
    this.presetsByFeed = {};
    this.presetsLoaded = false;
    this.presetByFeed = emptyPresetsByFeed();
    this.isLoading = false;
    this.hasLoaded = false;
    this.llmCgEnabled = false;
    this.llmPrompt = null;
    this.isFittingLlmPrompt = false;
    this.isRemovingLlmPrompt = false;
    this.isRefreshingLlmPrompt = false;
    this.llmPromptResetFresh = false;
    this.llmPromptFailure = null;
    this.llmPromptFresh = false;
    this.loadPromise = null;
    this.pendingSavePromisesByFeed = emptyPendingSavesByFeed();
    this.saveQueueByFeed = emptySaveQueuesByFeed();
    this.confirmedByFeed = defaultValuesByFeed();
    this.confirmedPresetByFeed = emptyPresetsByFeed();
    // A new map: a late save of the old account only counts down the old one.
    this.savesInFlight = new Map();
    this.confirmedOffScreen = new Set();
  }

  async save(
    feedName: AlgorithmId,
    control: FeedControlName,
    value: number | boolean | SourceWeights,
    origin?: SourceWeightChangeOrigin,
  ): Promise<void> {
    if (feedName === LLM_PROMPT_FEED && (this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt))
      return;
    const property = CONTROL_PROPERTIES[control];
    const previousValues = clonePreferences(this.valuesFor(feedName));
    const normalizedValue =
      control === "source_weights" ? { ...(value as SourceWeights) } : (value as number | boolean);
    const optimisticValues = {
      ...previousValues,
      [property]: normalizedValue,
    };
    const key = `${feedName}:${control}`;
    const version = ++this.saveSequence;
    this.saveVersions[key] = version;
    const generation = this.accountGeneration;
    const finishSave = this.startSave(feedName, [control]);
    this.valuesByFeed[feedName] = optimisticValues;
    // A single control is always a manual change: it clears the preset.
    const presets = this.beginPresetChange(feedName, null, version);

    try {
      const patch = { [property]: normalizedValue } as FeedPreferences;
      const savedValues = await this.enqueuePreferencePatch(feedName, patch, null);
      if (generation === this.accountGeneration) {
        presets.next = this.finishPresetChange(feedName, version, savedValues.preset ?? null);
      }
      if (generation === this.accountGeneration && version === this.saveVersions[key]) {
        const savedValue = savedValues[property] ?? normalizedValue;
        const currentValues = this.valuesFor(feedName);
        const finalValues = {
          ...currentValues,
          [property]:
            control === "source_weights" ? { ...(savedValue as SourceWeights) } : savedValue,
        };
        this.valuesByFeed[feedName] = finalValues;
        if (controlChanged(control, previousValues, finalValues)) {
          this.root.services.analyticsService.capture("feedControlChanged", {
            ...controlEventProperties(control, previousValues, finalValues, origin, presets),
            ...feedAnalyticsProperties(feedName),
          });
        }
      }
    } catch (error) {
      if (generation === this.accountGeneration) {
        this.rollBackPresetChange(feedName, version);
      }
      if (generation === this.accountGeneration && version === this.saveVersions[key]) {
        const currentValues = clonePreferences(this.valuesFor(feedName));
        const confirmedValue = this.confirmedByFeed[feedName][property];
        this.valuesByFeed[feedName] = {
          ...currentValues,
          [property]:
            control === "source_weights" ? { ...(confirmedValue as SourceWeights) } : confirmedValue,
        };
        this.root.services.analyticsService.capture("feedControlChangeFailed", {
          ...controlEventProperties(control, previousValues, optimisticValues, origin, presets),
          ...feedAnalyticsProperties(feedName),
          error_category: "preferences_request_failed",
        });
      }
      console.error("Failed to save preferences:", error);
    } finally {
      finishSave();
    }
  }

  // Marks `next` as the feed's preset until the save answers. The version
  // keeps an older save's answer from overwriting a newer pick.
  private beginPresetChange(
    feedName: AlgorithmId,
    next: PresetKey | null,
    version: number,
  ): PresetChange {
    const previous = this.presetFor(feedName);
    this.saveVersions[`${feedName}:preset`] = version;
    this.presetByFeed[feedName] = next;
    return { previous, next };
  }

  // The api reports the preset only while the saved values match it, so its
  // answer wins over the optimistic key. Gives the preset now selected.
  private finishPresetChange(
    feedName: AlgorithmId,
    version: number,
    reported: PresetKey | null,
  ): PresetKey | null {
    if (this.saveVersions[`${feedName}:preset`] === version) {
      this.presetByFeed[feedName] = reported;
    }
    return this.presetFor(feedName);
  }

  private rollBackPresetChange(feedName: AlgorithmId, version: number): void {
    if (this.saveVersions[`${feedName}:preset`] === version) {
      this.presetByFeed[feedName] = this.confirmedPresetByFeed[feedName];
    }
  }

  // Call before the optimistic write. With no other save of a control (or of
  // the feed, for the preset) in flight, the shown value is the confirmed one.
  // Gives the function that ends the save.
  private startSave(feedName: AlgorithmId, controls: FeedControlName[]): () => void {
    const inFlight = this.savesInFlight;
    const isIdle = (key: string): boolean => !inFlight.get(key) && !this.confirmedOffScreen.has(key);
    const shown = clonePreferences(this.valuesFor(feedName));
    for (const control of controls) {
      if (!isIdle(`${feedName}:${control}`)) continue;
      const property = CONTROL_PROPERTIES[control];
      Object.assign(this.confirmedByFeed[feedName], { [property]: shown[property] });
    }
    if (isIdle(`${feedName}:preset`)) {
      this.confirmedPresetByFeed[feedName] = this.presetFor(feedName);
    }
    const keys = [...controls, "preset"].map((name) => `${feedName}:${name}`);
    for (const key of keys) inFlight.set(key, (inFlight.get(key) ?? 0) + 1);
    return () => {
      for (const key of keys) inFlight.set(key, (inFlight.get(key) ?? 0) - 1);
    };
  }

  // Records an api answer: every control it holds, else the sent value.
  private confirmSaved(
    feedName: AlgorithmId,
    saved: SavedFeedPreferences,
    sent: FeedPreferences = {},
  ): void {
    const confirmed = this.confirmedByFeed[feedName];
    for (const property of Object.values(CONTROL_PROPERTIES)) {
      const value = saved[property] ?? sent[property];
      if (value === undefined) continue;
      Object.assign(confirmed, {
        [property]: typeof value === "object" ? { ...value } : value,
      });
      this.confirmedOffScreen.delete(`${feedName}:${PROPERTY_CONTROLS[property] ?? ""}`);
    }
    this.confirmedPresetByFeed[feedName] = saved.preset ?? null;
    this.confirmedOffScreen.delete(`${feedName}:preset`);
  }

  // A snapshot sync leaves the screen alone, so the next save must not take
  // the shown value over what the sync just confirmed.
  private markConfirmedOffScreen(feedName: AlgorithmId): void {
    // Every control: the answer holds more than the sync sent.
    for (const control of Object.keys(CONTROL_PROPERTIES) as FeedControlName[]) {
      if (controlChanged(control, this.confirmedByFeed[feedName], this.valuesFor(feedName))) {
        this.confirmedOffScreen.add(`${feedName}:${control}`);
      }
    }
    if (this.confirmedPresetByFeed[feedName] !== this.presetFor(feedName)) {
      this.confirmedOffScreen.add(`${feedName}:preset`);
    }
  }

  /**
   * Saves controls with the preset they make up: a key for a tile, a link,
   * a reset or an undo back to a preset; null (the default) for a manual
   * change. The api clears the stored preset on any save without one.
   */
  savePatch(
    feedName: AlgorithmId,
    patch: FeedPreferences,
    origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>> = {},
    preset: PresetKey | null = null,
  ): Promise<boolean> {
    if (feedName === LLM_PROMPT_FEED && (this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt))
      return Promise.resolve(false);
    const operation = this.performSavePatch(feedName, patch, origins, preset);
    return this.trackPendingSave(feedName, operation);
  }

  syncSnapshot(feedName: AlgorithmId, patch: FeedPreferences): Promise<boolean> {
    if (feedName === LLM_PROMPT_FEED && (this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt))
      return Promise.resolve(false);
    const generation = this.accountGeneration;
    const snapshot = {
      ...patch,
      ...(patch.sourceWeights ? { sourceWeights: { ...patch.sourceWeights } } : {}),
    };
    // Re-sending the values must not clear the preset they still make up.
    const preset = this.presetFor(feedName);
    const controls = (Object.keys(snapshot) as Array<keyof Preferences>)
      .map((property) => PROPERTY_CONTROLS[property])
      .filter((control): control is FeedControlName => control !== undefined);
    const finishSave = this.startSave(feedName, controls);
    const operation = (async (): Promise<boolean> => {
      try {
        await this.enqueuePreferencePatch(feedName, snapshot, preset);
        if (generation !== this.accountGeneration) return false;
        this.markConfirmedOffScreen(feedName);
        return true;
      } catch (error) {
        console.error("Failed to synchronize preference snapshot:", error);
        return false;
      } finally {
        finishSave();
      }
    })();
    return this.trackPendingSave(feedName, operation);
  }

  async waitForPendingSaves(feedName: AlgorithmId): Promise<boolean> {
    let succeeded = true;
    const pending = this.pendingSavePromisesByFeed[feedName];
    while (pending.size > 0) {
      const results = await Promise.all([...pending]);
      succeeded = succeeded && results.every(Boolean);
    }
    return succeeded;
  }

  private async performSavePatch(
    feedName: AlgorithmId,
    patch: FeedPreferences,
    origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>>,
    preset: PresetKey | null,
  ): Promise<boolean> {
    const previousValues = clonePreferences(this.valuesFor(feedName));
    const optimisticValues = clonePreferences(previousValues);
    const patchControls = (Object.keys(patch) as Array<keyof Preferences>)
      .map((property) => PROPERTY_CONTROLS[property])
      .filter((control): control is FeedControlName => control !== undefined);
    // The api answers a body with only a preset with 422, so a patch without
    // controls never goes out.
    if (patchControls.length === 0) return true;
    const changedControls = patchControls.filter((control) =>
        controlChanged(control, previousValues, {
          ...optimisticValues,
          ...patch,
          sourceWeights: patch.sourceWeights
            ? { ...patch.sourceWeights }
            : optimisticValues.sourceWeights,
        }),
      );
    // A tile tap or a preset link also sends presetPicked, once the save ends.
    // Re-tapping the selected tile sends nothing.
    const pickOrigin = Object.values(origins).find(isPresetPickOrigin);
    const previousPreset = this.presetFor(feedName);
    const capturePick = (succeeded: boolean): void => {
      if (!pickOrigin || !preset) return;
      if (pickOrigin === "preset" && previousPreset === preset) return;
      const properties = {
        preset,
        previous_preset: previousPreset,
        change_origin: pickOrigin,
        already_matching: changedControls.length === 0,
        ...feedAnalyticsProperties(feedName),
      };
      if (succeeded) {
        this.root.services.analyticsService.capture("presetPicked", properties);
      } else {
        this.root.services.analyticsService.capture("presetPickFailed", {
          ...properties,
          error_category: "preferences_request_failed",
        });
      }
    };

    // Values already in place still go out when the preset differs (a tap on
    // the tile the values already match): the full patch, never the key alone.
    if (changedControls.length === 0 && preset === previousPreset) {
      capturePick(true);
      return true;
    }

    for (const control of changedControls) {
      const property = CONTROL_PROPERTIES[control];
      const value = patch[property];
      if (value === undefined) continue;
      Object.assign(optimisticValues, {
        [property]: control === "source_weights" ? { ...(value as SourceWeights) } : value,
      });
    }

    const version = ++this.saveSequence;
    const generation = this.accountGeneration;
    for (const control of changedControls) {
      this.saveVersions[`${feedName}:${control}`] = version;
    }
    const finishSave = this.startSave(feedName, patchControls);
    this.valuesByFeed[feedName] = optimisticValues;
    const presets = this.beginPresetChange(feedName, preset, version);

    try {
      const saved = await this.enqueuePreferencePatch(feedName, patch, preset);
      if (generation !== this.accountGeneration) return false;
      presets.next = this.finishPresetChange(feedName, version, saved.preset ?? null);
      const finalValues = clonePreferences(this.valuesFor(feedName));
      for (const control of changedControls) {
        if (this.saveVersions[`${feedName}:${control}`] !== version) continue;
        const property = CONTROL_PROPERTIES[control];
        const value = saved[property] ?? optimisticValues[property];
        Object.assign(finalValues, {
          [property]: control === "source_weights" ? { ...(value as SourceWeights) } : value,
        });
      }
      this.valuesByFeed[feedName] = finalValues;
      for (const control of changedControls) {
        if (this.saveVersions[`${feedName}:${control}`] !== version) continue;
        if (!controlChanged(control, previousValues, finalValues)) continue;
        this.root.services.analyticsService.capture("feedControlChanged", {
          ...controlEventProperties(
            control,
            previousValues,
            finalValues,
            origins[control],
            presets,
          ),
          ...feedAnalyticsProperties(feedName),
        });
      }
      capturePick(true);
      return true;
    } catch (error) {
      if (generation === this.accountGeneration) {
        capturePick(false);
        this.rollBackPresetChange(feedName, version);
        const currentValues = clonePreferences(this.valuesFor(feedName));
        for (const control of changedControls) {
          if (this.saveVersions[`${feedName}:${control}`] !== version) continue;
          const property = CONTROL_PROPERTIES[control];
          const confirmedValue = this.confirmedByFeed[feedName][property];
          Object.assign(currentValues, {
            [property]:
              control === "source_weights"
                ? { ...(confirmedValue as SourceWeights) }
                : confirmedValue,
          });
          this.root.services.analyticsService.capture("feedControlChangeFailed", {
            ...controlEventProperties(
              control,
              previousValues,
              optimisticValues,
              origins[control],
              presets,
            ),
            ...feedAnalyticsProperties(feedName),
            error_category: "preferences_request_failed",
          });
        }
        this.valuesByFeed[feedName] = currentValues;
      }
      console.error("Failed to save preferences:", error);
      return false;
    } finally {
      finishSave();
    }
  }

  applyAcceptedPatch(
    feedName: AlgorithmId,
    patch: FeedPreferences,
    saved: FeedPreferences,
    origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>> = {},
  ): void {
    const previousValues = clonePreferences(this.valuesFor(feedName));
    const finalValues = clonePreferences(previousValues);
    const changedControls = (Object.keys(patch) as Array<keyof Preferences>)
      .map((property) => PROPERTY_CONTROLS[property])
      .filter((control): control is FeedControlName => control !== undefined)
      .filter((control) => {
        const property = CONTROL_PROPERTIES[control];
        const value = patch[property];
        if (value === undefined) return false;
        const candidate = clonePreferences(previousValues);
        Object.assign(candidate, {
          [property]: control === "source_weights" ? { ...(value as SourceWeights) } : value,
        });
        return controlChanged(control, previousValues, candidate);
      });

    for (const control of changedControls) {
      const property = CONTROL_PROPERTIES[control];
      const value = saved[property] ?? patch[property];
      if (value === undefined) continue;
      Object.assign(finalValues, {
        [property]: control === "source_weights" ? { ...(value as SourceWeights) } : value,
      });
    }
    this.valuesByFeed[feedName] = finalValues;

    // Accepting a preview writes no preferences, so the preset stays as is.
    const preset = this.presetFor(feedName);
    for (const control of changedControls) {
      if (!controlChanged(control, previousValues, finalValues)) continue;
      this.root.services.analyticsService.capture("feedControlChanged", {
        ...controlEventProperties(control, previousValues, finalValues, origins[control], {
          previous: preset,
          next: preset,
        }),
        ...feedAnalyticsProperties(feedName),
      });
    }
  }

  async restoreDefaults(feedName: AlgorithmId): Promise<boolean> {
    if (feedName === LLM_PROMPT_FEED && (this.isRemovingLlmPrompt || this.isRefreshingLlmPrompt))
      return false;
    // Reset what the Settings page exposes, even if an older or partial load
    // did not populate the control metadata. This keeps Sources in
    // the same atomic reset as freshness and ranking.
    const controls = [...RESETTABLE_CONTROLS_BY_FEED[feedName]];
    // Older API versions reject politics until they explicitly expose it.
    if (this.supportsControl(feedName, "politics")) controls.push("politics");
    if (this.supportsControl(feedName, "author_penalty")) controls.push("author_penalty");
    if (this.supportsControl(feedName, "topic_penalty")) controls.push("topic_penalty");
    const previousValues = clonePreferences(this.valuesFor(feedName));
    const changedControls = controls.filter((control) =>
      controlChanged(control, previousValues, DEFAULT_PREFERENCES),
    );
    // Your Feed's defaults are the Balanced preset; other feeds have none.
    const preset = resetPresetFor(feedName);
    if (changedControls.length === 0 && preset === this.presetFor(feedName)) return true;
    // Defaults reached by hand still save to record the preset, with every
    // control (the api rejects a body with only the preset).
    const patchControls = changedControls.length > 0 ? changedControls : controls;

    const optimisticValues = clonePreferences(previousValues);
    const patch: FeedPreferences = {};
    const version = ++this.saveSequence;
    const generation = this.accountGeneration;
    const finishSave = this.startSave(feedName, patchControls);

    for (const control of patchControls) {
      const property = CONTROL_PROPERTIES[control];
      const defaultValue = DEFAULT_PREFERENCES[property];
      const normalizedDefault =
        control === "source_weights"
          ? { ...(defaultValue as SourceWeights) }
          : (defaultValue as number | boolean);
      Object.assign(optimisticValues, { [property]: normalizedDefault });
      Object.assign(patch, { [property]: normalizedDefault });
      this.saveVersions[`${feedName}:${control}`] = version;
    }
    this.valuesByFeed[feedName] = optimisticValues;
    const presets = this.beginPresetChange(feedName, preset, version);

    try {
      const saved = await this.enqueuePreferencePatch(feedName, patch, preset);
      if (generation !== this.accountGeneration) return false;
      presets.next = this.finishPresetChange(feedName, version, saved.preset ?? null);

      const finalValues = clonePreferences(this.valuesFor(feedName));
      for (const control of changedControls) {
        const key = `${feedName}:${control}`;
        if (this.saveVersions[key] !== version) continue;
        const property = CONTROL_PROPERTIES[control];
        const defaultValue = DEFAULT_PREFERENCES[property];
        Object.assign(finalValues, {
          [property]:
            control === "source_weights" ? { ...(defaultValue as SourceWeights) } : defaultValue,
        });
        this.root.services.analyticsService.capture("feedControlChanged", {
          ...controlEventProperties(
            control,
            previousValues,
            finalValues,
            "reset_defaults",
            presets,
          ),
          ...feedAnalyticsProperties(feedName),
        });
      }
      this.valuesByFeed[feedName] = finalValues;
      return true;
    } catch (error) {
      if (generation === this.accountGeneration) {
        this.rollBackPresetChange(feedName, version);
        const rolledBackValues = clonePreferences(this.valuesFor(feedName));
        for (const control of changedControls) {
          const key = `${feedName}:${control}`;
          if (this.saveVersions[key] !== version) continue;
          const property = CONTROL_PROPERTIES[control];
          const confirmedValue = this.confirmedByFeed[feedName][property];
          Object.assign(rolledBackValues, {
            [property]:
              control === "source_weights"
                ? { ...(confirmedValue as SourceWeights) }
                : confirmedValue,
          });
          this.root.services.analyticsService.capture("feedControlChangeFailed", {
            ...controlEventProperties(
              control,
              previousValues,
              optimisticValues,
              "reset_defaults",
              presets,
            ),
            ...feedAnalyticsProperties(feedName),
            error_category: "preferences_request_failed",
          });
        }
        this.valuesByFeed[feedName] = rolledBackValues;
      }
      console.error("Failed to restore default preferences:", error);
      return false;
    } finally {
      finishSave();
    }
  }

  private enqueuePreferencePatch(
    feedName: AlgorithmId,
    patch: FeedPreferences,
    preset: PresetKey | null,
  ): Promise<SavedFeedPreferences> {
    const generation = this.accountGeneration;
    const request = this.saveQueueByFeed[feedName].then((): Promise<SavedFeedPreferences> | SavedFeedPreferences => {
      // A request can remain queued after sign-out while an earlier save is in
      // flight. Do not let that stale callback use the next account's token.
      if (generation !== this.accountGeneration) return patch;
      return this.root.services.feedApiService
        .patchPreferences(feedName, patch, preset)
        .then((saved) => {
          if (generation === this.accountGeneration) this.confirmSaved(feedName, saved, patch);
          return saved;
        });
    });
    this.saveQueueByFeed[feedName] = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  private trackPendingSave(feedName: AlgorithmId, operation: Promise<boolean>): Promise<boolean> {
    const pending = this.pendingSavePromisesByFeed[feedName];
    pending.add(operation);
    void operation.finally(() => {
      pending.delete(operation);
    });
    return operation;
  }

  valuesFor(feedName: AlgorithmId): Preferences {
    return this.valuesByFeed[feedName];
  }

  supportsControl(feedName: AlgorithmId, control: FeedControlName): boolean {
    return this.controlsByFeed[feedName].includes(control);
  }

  get values(): Preferences {
    return this.valuesFor("your-feed");
  }

  freshnessLabelFor(feedName: AlgorithmId) {
    return FRESHNESS_PRESETS[this.valuesFor(feedName).freshness]?.label ?? "7d";
  }

  get freshnessLabel() {
    return this.freshnessLabelFor("your-feed");
  }

  engagingWeightFor(feedName: AlgorithmId) {
    return 1 - this.valuesFor(feedName).purpose;
  }

  get engagingWeight() {
    return this.engagingWeightFor("your-feed");
  }

  constructiveWeightFor(feedName: AlgorithmId) {
    return this.valuesFor(feedName).purpose;
  }

  get constructiveWeight() {
    return this.constructiveWeightFor("your-feed");
  }
}
