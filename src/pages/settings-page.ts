import { html, type TemplateResult } from "lit";
import { MobxLitElement } from "@adobe/lit-mobx";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { getRootStore } from "../main";
import type { AlgorithmId } from "../constants/algorithms";
import type { IconRangeSlider } from "../components/icon-range-slider";
import { parseRouteQuery, presetKeyFromQuery, type TuneControl } from "../utils/app-route";
import { ALGORITHMS, feedAnalyticsProperties } from "../constants/algorithms";
import type { FeedPreferences, Preferences, PresetKey, SourceWeights } from "../services/types";
import type { FeedControlName } from "../services/analytics/types";
import {
  DEFAULT_PREFERENCES,
  LLM_PROMPT_FEED,
  PROPERTY_CONTROLS,
  resetPresetFor,
} from "../stores/preferences-store";
import type { SourceWeightChangeOrigin } from "../stores/preferences-store";
import type {
  BaselineRefreshOutcome,
  GeneratedSettingsPreview,
  SettingsPreviewStore,
} from "../stores/settings-preview-store";
import type { RootStore } from "../stores/root-store";
import {
  redistributeSourceWeights,
  sourceDialPosition,
  sourceWeightRange,
  sourceWeightsForDial,
  type SourceWeightKey,
} from "../utils/source-weight-math";
import "../components/icon-range-slider";
import "../components/settings-feed-preview";
import "../components/why-this-post";
import "../components/sheet-handle";
import type { SheetHeight } from "../components/sheet-handle";
import type { SettingsFeedPreview } from "../components/settings-feed-preview";
import { renderSettingsDetailDialog } from "./settings-detail-dialog";
import { BLOCK_CHECK_WARNING } from "../models/feed-empty-state";
import { previewMovement } from "../models/preview-movement";
import { topRecordedRankScore } from "../models/feed-debug-snapshot";
import { settingsPageStyles } from "./settings-page.styles";
import {
  MAX_PROMPT_CHARS,
  SETTINGS_NODES,
  flipPenalty,
  formatFreshness,
  formatPenalty,
  formatPolitics,
  formatSourceDial,
  formatSourceShare,
  formatTone,
} from "./settings-page-config";

function getSettingsPreviewStore(): SettingsPreviewStore | undefined {
  const root = getRootStore() as
    | (Omit<RootStore, "settingsPreviewStore"> & {
        settingsPreviewStore?: SettingsPreviewStore;
      })
    | null;
  return root?.settingsPreviewStore;
}

interface SettingsHistoryEntry {
  id: number;
  before: FeedPreferences;
  after: FeedPreferences;
  presetBefore: PresetKey | null;
  presetAfter: PresetKey | null;
  mode: "undo" | "redo";
}

// Tile copy and icons live here; the values come from the api.
const PRESET_TILES: Record<PresetKey, { name: string; line: string; icon: string }> = {
  calmer: { name: "Calmer", line: "Less heat, fewer repeats", icon: "preset-calmer" },
  people: { name: "My people", line: "Mostly who you follow", icon: "preset-people" },
  ideas: { name: "New ideas", line: "Fresh voices, thoughtful", icon: "preset-ideas" },
  balanced: { name: "Balanced", line: "MySky's default", icon: "preset-balanced" },
};

const REORDER_FAILED = "Preview could not be reordered. Please try again.";

// Preview requests go out one run at a time. Kept per store, not per page, so
// a run waits for one that an earlier visit to Settings left behind.
const runQueues = new WeakMap<SettingsPreviewStore, Promise<unknown>>();

function inTurn<T>(store: SettingsPreviewStore, task: () => Promise<T>): Promise<T> {
  const turn = (runQueues.get(store) ?? Promise.resolve()).then(task);
  runQueues.set(
    store,
    turn.catch(() => undefined),
  );
  return turn;
}

// False for a preview whose block check was unavailable: it is shown, but
// MySky was never asked to accept it.
function isOnMySky(preview: GeneratedSettingsPreview): boolean {
  const { filteringCounts } = preview as Partial<GeneratedSettingsPreview>;
  return !filteringCounts?.blockCheckUnavailableCount;
}

const PROMPT_DROPPED_STATUS = "Your prompt's share is now 0%. Undo brings it back.";

// The same origin on every control a save carries.
function originsFor(
  patch: FeedPreferences,
  origin: SourceWeightChangeOrigin,
): Partial<Record<FeedControlName, SourceWeightChangeOrigin>> {
  return Object.fromEntries(
    Object.keys(patch).flatMap((property) => {
      const control = PROPERTY_CONTROLS[property as keyof Preferences];
      return control ? [[control, origin]] : [];
    }),
  );
}

function clonePatch(patch: FeedPreferences): FeedPreferences {
  return {
    ...patch,
    ...(patch.sourceWeights ? { sourceWeights: { ...patch.sourceWeights } } : {}),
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

// A preview run starts by itself this long after the last
// change. The longer pause is for changes that move which posts are picked.
export const RANKING_PAUSE_MS = 250;
export const SOURCING_PAUSE_MS = 600;
// A ranking-only change shows loading only if the posts haven't moved by then.
export const RANKING_LOADING_DELAY_MS = 1000;

// Whether two patches differ in the sources or the time window.
function changesSourcing(before: FeedPreferences, after: FeedPreferences): boolean {
  return (
    before.freshness !== after.freshness ||
    JSON.stringify(before.sourceWeights) !== JSON.stringify(after.sourceWeights)
  );
}

/** How long "Your feed as you last saw it in Bluesky…" stays after the feed is shown. */
export const ARRIVAL_HINT_MS = 1100;
const ARRIVAL_HINT = "Your feed as you last saw it in Bluesky…";
const CHANGE_HINT = "Change a setting and watch it move.";
const BUILDING_MESSAGE = "Building your new feed…";
type PreviewPhase = "idle" | "generating" | "reordering" | "complete";

function renderPreviewProgress(label: string): TemplateResult {
  return html`
    <span class="preview-progress">
      <img
        class="preview-butterfly"
        src="/assets/slider/butterfly-slider.png"
        alt=""
        width="16"
        height="16"
        aria-hidden="true"
      />
      <span>${label}</span>
    </span>
  `;
}

// The four sources on the "Where posts come from" screen, in feed order. The
// colours are the same data tokens the source badges use.
const SOURCE_ROWS: readonly {
  key: SourceWeightKey;
  origin: "following" | "network_likes" | "authors_topics" | "popular";
  name: string;
  description: string;
  color: string;
}[] = [
  {
    key: "following",
    origin: "following",
    name: "People you follow",
    description: "Posts from accounts you follow",
    color: "var(--bluesky-brand)",
  },
  {
    key: "networkLikes",
    origin: "network_likes",
    name: "Liked by them",
    description: "Posts the people you follow liked",
    color: "var(--color-data-liked)",
  },
  {
    key: "authorsTopics",
    origin: "authors_topics",
    name: "Your interests",
    description: "Authors and topics you've liked before",
    color: "var(--color-data-interests)",
  },
  {
    key: "popular",
    origin: "popular",
    name: "Popular",
    description: "Trending across all of Bluesky",
    color: "var(--color-data-popular)",
  },
];
const PROMPT_SOURCE_COLOR = "var(--color-data-prompt)";

@customElement("settings-page")
export class SettingsPage extends MobxLitElement {
  @property({ type: Object }) onOpenMenu: (() => void) | undefined;
  @property({ type: String }) selectedAlgorithm: AlgorithmId = "your-feed";
  /** From `?tune=`: the control to scroll to and focus once on arrival. */
  @property({ attribute: false }) tuneControl: TuneControl | null = null;
  private handledTuneControl: TuneControl | null = null;
  /** From `?preset=`: applied and saved once on arrival, then dropped from the hash. */
  @property({ attribute: false }) presetLink: PresetKey | null = null;
  private handledPresetLink: PresetKey | null = null;
  // A link with the same key changes no property, only the address.
  private readonly handleHashChange = (): void => {
    this.requestUpdate();
  };
  @state() private presetStatus = "";
  @state() private isLoading = false;
  @state() private selectedNode: string | null = null;
  private nodeTrigger: HTMLElement | null = null;
  @state() private varietyViewOpen = false;
  @state() private sourcesViewOpen = false;
  @state() private previewDialPosition: number | null = null;
  @state() private previewSourceWeights: SourceWeights | null = null;
  @state() private previewPurpose: number | null = null;
  @state() private previewPolitics: number | null = null;
  @state() private previewFreshness: number | null = null;
  @state() private previewAuthorPenalty: number | null = null;
  @state() private previewTopicPenalty: number | null = null;
  /** Below the desktop breakpoint, how far the settings sheet is up. */
  @property({ reflect: true }) sheet: SheetHeight = "open";
  /** The post whose "Why? ›" screen is open in the preview, if any. */
  @state() private whyUri: string | null = null;
  /** Set when the open post went away while focus was inside its Why screen. */
  private whyLostFocus = false;
  /** Whether focus is inside the Why screen (from its focusin and focusout). */
  private whyHasFocus = false;
  @state() private previewPhase: PreviewPhase = "idle";
  @state() private isResetting = false;
  @state() private isApplyingHistory = false;
  @state() private previewNeeded = false;
  @state() private arrivalActive = false;
  @state() private historyEntry: SettingsHistoryEntry | null = null;
  @state() private settingsError = "";
  /** A preview run that failed outside the store; the store keeps the rest. */
  @state() private previewRunError = "";
  /** The loading state: the dimmed feed and the spinner. */
  @state() private updateLoading = false;
  /** The header says a feed is being built: from loading until the posts land. */
  @state() private buildingShown = false;
  /** An update has landed since the last change: its result is announced. */
  @state() private announceResult = false;
  private loadingTimer: ReturnType<typeof setTimeout> | null = null;
  /** The run under way was asked for by Retry, so a replacement follows. */
  private forcedRun = false;
  @state() private promptDraft = "";
  @state() private activePromptExpanded = false;
  @state() private activePromptOverflows = false;
  private activePromptKey: string | null = null;
  private observedPromptText: HTMLElement | null = null;
  private promptResizeObserver: ResizeObserver | null = null;
  private observedPromptInput: HTMLTextAreaElement | null = null;
  private promptInputResizeObserver: ResizeObserver | null = null;
  private promptInputWidth = 0;
  private sourceStartWeights: SourceWeights | null = null;
  private baselineSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private baselineSyncPromise: Promise<void> | null = null;
  private baselineSyncPending = false;
  private desktopLayoutQuery: MediaQueryList | null = null;
  private changeSequence = 0;
  /** The last change made before the feed was switched. */
  private switchSequence = 0;
  /** The changes no accepted preview covers yet. A failed save drops its own. */
  private readonly unshownChanges = new Set<number>();
  /** The unshown changes to sources, time window, prompt, preset or reset. */
  private readonly unshownSourcing = new Set<number>();
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  /** A change that takes the longer pause is waiting for a run. */
  private sourcingChangeWaiting = false;
  /** A forced run was made stale, so its replacement runs with no change too. */
  private runOwed = false;
  /** A run fell due while the settings were busy. */
  private runDue = false;
  private settingsRevision = 0;
  private previewAnimationOperation = 0;
  private runSequence = 0;
  /** The run that is fetching or waiting its turn on this page. */
  private activeRun: number | null = null;
  /** The accepted list the posts are moving to, until the store takes it. */
  private movement: GeneratedSettingsPreview | null = null;
  /** The phase to go back to when nothing is running or moving. */
  private settledPhase: "idle" | "complete" = "idle";
  private arrivalStarted = false;
  private arrivalTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly handleFrontendLeft = (): void => {
    this.#cancelScheduledBaselineSync();
  };
  private readonly requestLifecycleBaselineSync = (): void => {
    if (document.visibilityState === "hidden") return;
    this.#scheduleBaselineSync();
  };
  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      this.handleFrontendLeft();
      return;
    }
    this.requestLifecycleBaselineSync();
  };
  private readonly handleDesktopLayoutChange = (): void => {
    // The Why screen covers the whole page on a phone and only the posts on
    // desktop, so it closes when the layout changes.
    this.whyUri = null;
    const restorePlace = this.#notePlace();
    this.requestUpdate();
    void this.updateComplete.then(restorePlace);
  };

  // Crossing the desktop breakpoint moves a column in the page, which drops the
  // preview's scroll position and the focus. Note both, to put them back.
  #notePlace(): () => void {
    const scrollTop = this.renderRoot.querySelector(".feed-scroll")?.scrollTop ?? 0;
    let focused = this.shadowRoot?.activeElement ?? null;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    return () => {
      const scroller = this.renderRoot.querySelector(".feed-scroll");
      if (scroller) scroller.scrollTop = scrollTop;
      if (focused instanceof HTMLElement && focused.isConnected) {
        focused.focus({ preventScroll: true });
      }
    };
  }

  static styles = settingsPageStyles;

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("hashchange", this.handleHashChange);
    window.addEventListener("focus", this.requestLifecycleBaselineSync);
    window.addEventListener("pagehide", this.handleFrontendLeft);
    window.addEventListener("pageshow", this.requestLifecycleBaselineSync);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.desktopLayoutQuery = window.matchMedia("(min-width: 1024px)");
    this.desktopLayoutQuery.addEventListener("change", this.handleDesktopLayoutChange);
    const root = getRootStore();
    this.isLoading = Boolean(root && !root.preferencesStore.hasLoaded);
  }

  disconnectedCallback(): void {
    this.#stopPreviewRun();
    this.promptResizeObserver?.disconnect();
    this.promptResizeObserver = null;
    this.observedPromptText = null;
    this.promptInputResizeObserver?.disconnect();
    this.promptInputResizeObserver = null;
    this.observedPromptInput = null;
    this.promptInputWidth = 0;
    window.removeEventListener("hashchange", this.handleHashChange);
    window.removeEventListener("focus", this.requestLifecycleBaselineSync);
    window.removeEventListener("pagehide", this.handleFrontendLeft);
    window.removeEventListener("pageshow", this.requestLifecycleBaselineSync);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.desktopLayoutQuery?.removeEventListener("change", this.handleDesktopLayoutChange);
    this.desktopLayoutQuery = null;
    this.#cancelScheduledBaselineSync();
    if (this.arrivalTimer) clearTimeout(this.arrivalTimer);
    this.arrivalTimer = null;
    super.disconnectedCallback();
  }

  willUpdate(changed: Map<string, unknown>): void {
    super.willUpdate(changed);
    // The post is no longer in the displayed feed: close its Why screen. Note
    // whether focus was inside it, so `updated` can move focus to a safe place.
    if (this.whyUri !== null) {
      const displayed = getSettingsPreviewStore()?.displayedItems ?? [];
      if (!displayed.some((item) => item.atUri === this.whyUri)) {
        this.whyLostFocus = this.whyHasFocus;
        this.whyHasFocus = false;
        this.whyUri = null;
      }
    }
    // The first change ends the arrival text.
    if (changed.has("previewNeeded") && this.previewNeeded) this.#endArrival();
    // A save error is in the sheet: a tucked sheet opens so it is seen.
    if (changed.has("settingsError") && this.settingsError && this.sheet === "tucked") {
      this.sheet = "open";
    }
  }

  #endArrival(): void {
    if (this.arrivalTimer) clearTimeout(this.arrivalTimer);
    this.arrivalTimer = null;
    this.arrivalActive = false;
  }

  // Shows the arrival text for a moment once the feed to compare with is on
  // screen, unless a setting has already been changed.
  #startArrival(): void {
    const store = getSettingsPreviewStore();
    if (this.arrivalStarted || !store || store.isLoadingBaseline || store.baselineItems.length === 0)
      return;
    this.arrivalStarted = true;
    if (this.previewNeeded) return;
    this.arrivalActive = true;
    this.arrivalTimer = setTimeout(() => {
      this.arrivalTimer = null;
      this.arrivalActive = false;
    }, ARRIVAL_HINT_MS);
  }

  // The one message under the preview title, and what a screen reader is told.
  // The message is not a live region: the hidden announcer is. A change empties
  // it and the posts landing fill it, so the same result is announced again.
  // The opening hints never go in it. The counts come from the feed shown now
  // compared with the opening feed.
  #renderPreviewMessage(store: SettingsPreviewStore | undefined): TemplateResult {
    const loaded = Boolean(store) && !store?.isLoadingBaseline;
    // With nothing to compare with, the hint stays and nothing is announced.
    const showCounts =
      store !== undefined &&
      loaded &&
      store.lastPreviewRequestId !== null &&
      store.baselineItems.length > 0;
    let summary: TemplateResult | string = "";
    if (store && showCounts) {
      const { left, up, down, same } = previewMovement(
        store.baselineItems,
        store.displayedItems,
      ).top;
      if (same) {
        summary = "Your top 10 posts are the same as before.";
      } else {
        const parts = [
          { count: left, glyph: "✕", tone: "down", text: "left" },
          { count: up, glyph: "↑", tone: "up", text: "moved up" },
          { count: down, glyph: "↓", tone: "down", text: "moved down" },
        ].filter((part) => part.count > 0);
        summary = html`Your top 10 posts:
        ${parts.map(
          (part, index) =>
            html`<span class="move-part"
                ><span class="glyph ${part.tone}" aria-hidden="true">${part.glyph}</span>
                ${String(part.count)} ${part.text}${index < parts.length - 1 ? "," : "."}</span
              >${index < parts.length - 1 ? " " : ""}`,
        )}`;
      }
    }
    const hint = this.arrivalActive && !this.previewNeeded ? ARRIVAL_HINT : CHANGE_HINT;
    const announced = this.buildingShown ? BUILDING_MESSAGE : this.announceResult ? summary : "";
    // While the announcer holds the message, the visible copy is not read too.
    return html`<div class="preview-message" aria-hidden=${announced === "" ? "false" : "true"}>
        ${
          this.buildingShown
            ? renderPreviewProgress(BUILDING_MESSAGE)
            : loaded && !showCounts
              ? html`<p class="preview-moves-hint">${hint}</p>`
              : ""
        }
        <p class="preview-moves">${this.buildingShown ? "" : summary}</p>
      </div>
      <div class="preview-announcer" role="status">${announced}</div>`;
  }

  firstUpdated(): void {
    const root = getRootStore();
    if (!root) {
      this.isLoading = false;
      return;
    }
    if (root.preferencesStore.hasLoaded) {
      this.isLoading = false;
      void this.#activateSelectedFeed(this.selectedAlgorithm);
      return;
    }
    this.isLoading = true;
    void root.preferencesStore.load().finally(() => {
      this.isLoading = false;
      void this.#activateSelectedFeed(this.selectedAlgorithm);
    });
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has("selectedAlgorithm")) {
      this.arrivalStarted = false;
      this.#endArrival();
      this.#cancelScheduledBaselineSync();
      this.baselineSyncPending = false;
      this.previewSourceWeights = null;
      this.previewPurpose = null;
      this.previewPolitics = null;
      this.previewFreshness = null;
      this.previewAuthorPenalty = null;
      this.previewTopicPenalty = null;
      this.sourceStartWeights = null;
      this.previewDialPosition = null;
      this.selectedNode = null;
      this.nodeTrigger = null;
      this.varietyViewOpen = false;
      this.sourcesViewOpen = false;
      this.whyUri = null;
      this.sheet = "open";
      this.#dropPreviewRun();
      this.#forgetPendingRun();
      this.#endUpdate();
      this.announceResult = false;
      this.switchSequence = this.changeSequence;
      this.unshownChanges.clear();
      this.unshownSourcing.clear();
      this.movement = null;
      this.previewAnimationOperation++;
      this.settledPhase = "idle";
      this.previewPhase = "idle";
      this.previewNeeded = false;
      this.historyEntry = null;
      this.settingsError = "";
      this.previewRunError = "";
      this.presetStatus = "";
      this.isApplyingHistory = false;
      this.settingsRevision++;
      void this.#activateSelectedFeed(this.selectedAlgorithm);
    }
    if (this.whyLostFocus) {
      this.whyLostFocus = false;
      void this.#focusWhyButton(null);
    }
    this.#applyTuneControl();
    this.#applyPromptReset();
    this.#applyFreshPrompt();
    this.#applyPresetLink();
    this.#startDuePreview();
    const key = getRootStore()?.preferencesStore.llmPrompt?.promptKey ?? null;
    if (key !== this.activePromptKey) {
      this.activePromptKey = key;
      this.activePromptExpanded = false;
    }
    this.#observePromptText();
    this.#observePromptInput();
    this.#startArrival();
  }

  render() {
    const root = getRootStore();
    const preferences = root?.preferencesStore.valuesFor(this.selectedAlgorithm) ?? {
      sourceWeights: {
        following: 0.3,
        networkLikes: 0.2,
        authorsTopics: 0.25,
        popular: 0.25,
        llm: 0,
      },
      freshness: 5,
      purpose: 0.5,
      politics: 0.5,
      authorPenalty: 0.7,
      topicPenalty: 0.7,
    };
    const weights = this.previewSourceWeights ?? preferences.sourceWeights;
    const purpose = this.previewPurpose ?? preferences.purpose;
    const politics = this.previewPolitics ?? preferences.politics;
    const freshness = this.previewFreshness ?? preferences.freshness;
    const authorPenalty = this.previewAuthorPenalty ?? preferences.authorPenalty;
    const topicPenalty = this.previewTopicPenalty ?? preferences.topicPenalty;
    const isAtDefaults = this.#isAtDefaults(preferences);
    const previewStore = getSettingsPreviewStore();
    const whyItem =
      this.whyUri === null
        ? null
        : (previewStore?.displayedItems.find((item) => item.atUri === this.whyUri) ?? null);
    // Below the desktop breakpoint the Why screen is full screen; on desktop it
    // covers only the post list.
    const whyCoversAll = whyItem !== null && !this.desktopLayoutQuery?.matches;
    const previewGenerating =
      this.previewPhase === "generating" || Boolean(previewStore?.isGenerating);
    const previewReordering = this.previewPhase === "reordering";
    const previewBusy =
      previewGenerating || previewReordering || Boolean(previewStore?.isRetryingBlockCheck);
    const isDesktop = Boolean(this.desktopLayoutQuery?.matches);
    const previewFilteringCounts = previewStore?.displayedFilteringCounts ?? null;
    const incompleteBlockCheck = Boolean(previewFilteringCounts?.blockCheckUnavailableCount);
    const runError = this.previewRunError || (previewStore?.error ?? "");
    // Reading the same list again can't help an expired one, or one that was
    // read but never reached MySky: those need a new run.
    const blockRetryNeedsRun = Boolean(previewStore?.blockCheckExpired) || !incompleteBlockCheck;
    const historyBlocked = this.#settingsBusy() || this.isApplyingHistory;
    const canUndo = !historyBlocked && this.historyEntry?.mode === "undo";
    const canRedo = !historyBlocked && this.historyEntry?.mode === "redo";
    const tuneTitle =
      this.selectedAlgorithm === "your-feed"
        ? "Tune your feed"
        : `Tune ${ALGORITHMS[this.selectedAlgorithm].label}`;

    const menuButton = html`
      <button
        class="hamburger-btn"
        type="button"
        aria-label="Open navigation"
        @click=${() => {
          this.onOpenMenu?.();
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="3" y1="6" x2="21" y2="6"></line>
          <line x1="3" y1="12" x2="21" y2="12"></line>
          <line x1="3" y1="18" x2="21" y2="18"></line>
        </svg>
      </button>
    `;
    // Below the desktop breakpoint this column is the sheet over the preview.
    const controls = html`
        <div class="controls-column" ?inert=${whyCoversAll}>
          <div class="sticky-header">
            ${
              isDesktop
                ? ""
                : html`<sheet-handle
                    .height=${this.sheet}
                    @sheet-height=${(e: CustomEvent<{ height: SheetHeight }>) => {
                      this.sheet = e.detail.height;
                    }}
                  ></sheet-handle>`
            }
            <div class="header-row">
              ${isDesktop ? html`${menuButton}<h1>${tuneTitle}</h1>` : html`<h2>${tuneTitle}</h2>`}
              <div class="history-actions">
                <button
                  class="history-btn"
                  type="button"
                  aria-label="Undo last settings change"
                  title="Undo last settings change"
                  ?disabled=${!canUndo}
                  @click=${() => {
                    void this.#toggleHistory();
                  }}
                >
                  <wa-icon library="app" name="undo" aria-hidden="true"></wa-icon>
                </button>
                <button
                  class="history-btn"
                  type="button"
                  aria-label="Redo last settings change"
                  title="Redo last settings change"
                  ?disabled=${!canRedo}
                  @click=${() => {
                    void this.#toggleHistory();
                  }}
                >
                  <wa-icon library="app" name="redo" aria-hidden="true"></wa-icon>
                </button>
              </div>
            </div>
          </div>

          <div class="page-content">
            ${
              this.settingsError
                ? html`<p class="settings-error" role="alert">${this.settingsError}</p>`
                : ""
            }
            ${
              this.isLoading
                ? html`<div class="saved-settings-loading" role="status" aria-live="polite">
                    Loading your saved settings…
                  </div>`
                : html`
                    <div class="diagram-wrapper">
                      ${
                        this.varietyViewOpen
                          ? this.#renderVarietyView(
                              freshness,
                              authorPenalty,
                              topicPenalty,
                              isAtDefaults,
                            )
                          : this.sourcesViewOpen
                            ? this.#renderSourcesView(weights)
                            : html`
                                ${this.#renderPresetTiles()}
                                ${this.#renderCandidateSection(weights)}
                                ${
                                  this.selectedAlgorithm === "random"
                                    ? ""
                                    : this.#renderRankingRows(purpose, politics)
                                }
                                ${this.#renderVarietyRow()}
                                ${
                                  this.#showFeaturesInProgress()
                                    ? this.#renderFeaturesInProgressSection(weights)
                                    : ""
                                }
                              `
                      }
                    </div>
                  `
            }
          </div>
          ${
            isDesktop
              ? ""
              : html`<div class="sheet-footer">
                  <a
                    class="back-to-bluesky"
                    href=${ALGORITHMS[this.selectedAlgorithm].blueskyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Back to Bluesky (opens in a new tab)"
                    >Back to Bluesky</a
                  >
                </div>`
          }
        </div>
    `;

    const feed = html`
        <aside
          class="feed-column"
          aria-label="Feed preview"
          @focusin=${(e: FocusEvent) => {
            // Focus moving under a tall sheet brings it down. The header stays clear.
            if (this.sheet === "tall" && !(e.target as Element).closest(".preview-header")) {
              this.sheet = "open";
            }
          }}
        >
          <div class="preview-header" ?inert=${whyCoversAll}>
            ${isDesktop ? "" : menuButton}
            ${
              isDesktop
                ? html`<h2 class="preview-title">Feed Preview</h2>`
                : html`<h1 class="preview-title">Feed Preview</h1>`
            }
            ${this.#renderPreviewMessage(previewStore)}
            ${
              isDesktop
                ? ""
                : html`<button
                      class="settings-toggle"
                      type="button"
                      aria-label=${this.sheet === "tucked" ? "Show settings" : "Hide settings"}
                      title=${this.sheet === "tucked" ? "Show settings" : "Hide settings"}
                      aria-expanded=${this.sheet === "tucked" ? "false" : "true"}
                      @click=${() => {
                        this.sheet = this.sheet === "tucked" ? "open" : "tucked";
                      }}
                    >
                      <wa-icon library="app" name="controls"></wa-icon>
                    </button>`
            }
          </div>
          <div
            class="preview-viewport ${this.updateLoading ? "is-generating" : ""}"
            aria-busy=${previewBusy ? "true" : "false"}
          >
            <div class="feed-scroll" ?inert=${whyItem !== null}>
              <div class="preview-surface">
                <settings-feed-preview
                  .items=${previewStore?.displayedItems ?? []}
                  .baselineItems=${previewStore?.baselineItems ?? []}
                  .loading=${
                    (previewStore?.isLoadingBaseline ?? false) ||
                    (previewStore?.isGenerating ?? false) ||
                    previewGenerating
                  }
                  .error=${runError}
                  .filteringCounts=${previewFilteringCounts}
                  @open-why=${(e: CustomEvent<{ uri: string }>) => {
                    void this.#openWhy(e.detail.uri);
                  }}
                ></settings-feed-preview>
              </div>
            </div>
            ${
              whyItem && previewStore && root
                ? html`<div
                    class="why-layer"
                    @focusin=${() => {
                      this.whyHasFocus = true;
                    }}
                    @focusout=${() => {
                      this.whyHasFocus = false;
                    }}
                  >
                    <why-this-post
                      .item=${whyItem}
                      .topRankScore=${topRecordedRankScore(previewStore.displayedItems)}
                      .generatorDiagnostics=${previewStore.displayedGeneratorDiagnostics}
                      .algorithmId=${this.selectedAlgorithm}
                      .preferences=${preferences}
                      .supportsPolitics=${root.preferencesStore.supportsControl(
                        this.selectedAlgorithm,
                        "politics",
                      )}
                      @back=${() => {
                        void this.#closeWhy();
                      }}
                      @open-setting=${(e: CustomEvent<{ control: TuneControl }>) => {
                        void this.#showTuneControl(e.detail.control);
                      }}
                    ></why-this-post>
                  </div>`
                : ""
            }
            ${
              this.updateLoading
                ? html`<div class="preview-generation-overlay" aria-hidden="true">
                    <wa-spinner></wa-spinner>
                  </div>`
                : ""
            }
          </div>
          ${
            previewStore &&
            (incompleteBlockCheck || previewStore.blockRetryError) &&
            // A newer failed run has its own Retry, which does the same.
            !(runError && blockRetryNeedsRun)
              ? html`
                  <div class="preview-error" role="status" ?inert=${whyCoversAll}>
                    <span>${previewStore.blockRetryError ?? BLOCK_CHECK_WARNING}</span>
                    <button
                      type="button"
                      ?disabled=${
                        this.#settingsBusy() || previewBusy || previewStore.isRefreshingBaseline
                      }
                      @click=${() => {
                        void (blockRetryNeedsRun
                          ? this.#previewChanges(true)
                          : this.#retryBlockCheck());
                      }}
                    >
                      Retry
                    </button>
                  </div>
                `
              : ""
          }
          ${
            runError
              ? html` <div class="preview-error" role="alert" ?inert=${whyCoversAll}>
                  <span>${runError}</span>
                  <button
                    type="button"
                    ?disabled=${this.#settingsBusy() || previewBusy}
                    @click=${() => {
                      void this.#retryPreview();
                    }}
                  >
                    Retry
                  </button>
                </div>`
              : ""
          }
        </aside>
    `;

    // The order in the page is the order of focus and of a screen reader: the
    // preview then its sheet on phones, the settings then the preview on
    // desktop. `repeat` moves the columns when the width changes.
    const columns = isDesktop ? ["controls", "feed"] : ["feed", "controls"];
    return html`
      <div class="settings-layout">
        ${repeat(
          columns,
          (column) => column,
          (column) => (column === "controls" ? controls : feed),
        )}
      </div>

      ${this.#renderPromptToast()}
      ${
        this.isLoading
          ? ""
          : renderSettingsDetailDialog({
              nodeId: this.selectedNode,
              weights,
              purpose,
              politics,
              freshness,
              selectedAlgorithm: this.selectedAlgorithm,
              onClose: () => {
                void this.#closeNode();
              },
            })
      }
    `;
  }

  // Your Feed only, and only once the definitions have arrived.
  #renderPresetTiles(): TemplateResult | string {
    if (this.selectedAlgorithm !== LLM_PROMPT_FEED) return "";
    const store = getRootStore()?.preferencesStore;
    const presets = store?.presetsFor(this.selectedAlgorithm) ?? [];
    if (!store || presets.length === 0) return "";
    const selected = store.presetFor(this.selectedAlgorithm);
    return html`
      <div class="preset-section">
        <h2 class="preset-heading" id="preset-heading">What do you want more of?</h2>
        <div class="preset-grid" role="group" aria-labelledby="preset-heading">
          ${presets.map(({ key }) => {
            const tile = PRESET_TILES[key];
            return html`
              <button
                class="preset-tile"
                type="button"
                data-preset=${key}
                aria-pressed=${selected === key ? "true" : "false"}
                ?disabled=${this.#settingsBusy()}
                @click=${() => {
                  void this.#applyPreset(key, "preset");
                }}
              >
                <wa-icon library="app" name=${tile.icon} aria-hidden="true"></wa-icon>
                <span>${tile.name}</span>
                <span class="preset-tile-line">${tile.line}</span>
              </button>
            `;
          })}
        </div>
        <p class="preset-status" role="status">${this.presetStatus}</p>
      </div>
    `;
  }

  // Sends the api's definition unchanged, so a Prompt share goes to 0.
  async #applyPreset(key: PresetKey, origin: "preset" | "preset_link"): Promise<void> {
    const root = getRootStore();
    if (!root || this.#settingsBusy()) return;
    const store = root.preferencesStore;
    const feedName = this.selectedAlgorithm;
    const definition = store.presetDefinition(feedName, key);
    if (!definition) return;
    const current = store.valuesFor(feedName);
    const after = clonePatch(definition.preferences);
    const before = clonePatch(
      Object.fromEntries(
        Object.keys(after).map((property) => [property, current[property as keyof Preferences]]),
      ),
    );
    const origins = originsFor(after, origin);
    const promptDropped = current.sourceWeights.llm > 0 && after.sourceWeights?.llm === 0;
    this.#clearSliderPreviews();

    if (store.presetFor(feedName) === key && JSON.stringify(before) === JSON.stringify(after)) {
      // Nothing to change or undo. A link arrival still goes to the store,
      // which counts the pick without sending a request.
      if (origin === "preset_link") await store.savePatch(feedName, after, origins, key);
      return;
    }

    const change = this.#applyImmediateChange(before, after, origins, key);
    const revision = this.settingsRevision;
    // The selected tile shows the pick; the line only warns of a dropped prompt.
    if ((await change) && revision === this.settingsRevision && promptDropped) {
      this.presetStatus = PROMPT_DROPPED_STATUS;
    }
  }

  #applyPresetLink(): void {
    const key = this.presetLink;
    const query = parseRouteQuery(window.location.hash);
    const hashKey = presetKeyFromQuery(query);
    // An unknown key is dropped; a known one is left for `presetLink`.
    if (query.has("preset") && hashKey === null) this.#clearRouteParam("preset");
    if (key === null) {
      this.handledPresetLink = null;
      return;
    }
    if (this.handledPresetLink === key) {
      // The same link again: not applied, and not left for a reload to apply.
      if (hashKey === key) this.#clearRouteParam("preset");
      return;
    }
    if (this.selectedAlgorithm !== LLM_PROMPT_FEED) {
      this.handledPresetLink = key;
      this.#clearRouteParam("preset");
      return;
    }
    // Waits for the saved settings, so Undo goes back to the person's own.
    const store = getRootStore()?.preferencesStore;
    if (this.isLoading || this.#settingsBusy() || !store?.hasLoaded || !store.presetsLoaded) return;
    this.handledPresetLink = key;
    this.#clearRouteParam("preset");
    if (this.sheet === "tucked") this.sheet = "open";
    void this.#applyPreset(key, "preset_link");
    this.renderRoot.querySelector(".preset-section")?.scrollIntoView({ block: "nearest" });
  }

  #clearSliderPreviews(): void {
    this.previewSourceWeights = null;
    this.previewPurpose = null;
    this.previewPolitics = null;
    this.previewFreshness = null;
    this.previewAuthorPenalty = null;
    this.previewTopicPenalty = null;
    this.sourceStartWeights = null;
    this.previewDialPosition = null;
  }

  #renderCandidateSection(weights: SourceWeights): TemplateResult {
    if (this.selectedAlgorithm === "your-feed") return this.#renderSourceDial(weights);
    return html`
      <div class="control-card source-card fixed-source">
        ${this.#titleButton(
          this.selectedAlgorithm === "random" ? "random" : "following",
          this.selectedAlgorithm === "random" ? "Random" : "Following",
        )}
      </div>
    `;
  }

  #renderSourceDial(weights: SourceWeights): TemplateResult {
    const position = this.previewDialPosition ?? sourceDialPosition(weights);
    const label = formatSourceDial(position);
    return html`
      <div class="tune-row source-dial-card">
        <div class="control-label-row">
          ${this.#titleButton("source", "Source")}
          <span class="control-value">
            <button
              class="source-value-link"
              type="button"
              aria-label=${`Where posts come from, currently ${label}`}
              @click=${() => {
                void this.#openSourcesView();
              }}
            >
              <span class="source-value-text">${label}</span>
              <span class="source-value-chevron" aria-hidden="true">›</span>
            </button>
          </span>
        </div>
        <icon-range-slider
          min="0"
          max="4"
          step="1"
          .value=${position}
          .valueText=${label}
          ariaLabel="Source"
          ?disabled=${this.#settingsBusy()}
          @slider-preview=${(event: CustomEvent<{ value: number }>) => {
            this.#previewSourceDial(weights, event.detail.value);
          }}
          @slider-change=${(event: CustomEvent<{ value: number }>) => {
            this.#commitSourceDial(weights, event.detail.value);
          }}
        ></icon-range-slider>
      </div>
    `;
  }

  // `weights` follows the preview while a slider is being dragged, so the bar
  // and the words move with the thumb.
  #renderSourcesView(weights: SourceWeights): TemplateResult {
    const segments = [
      ...SOURCE_ROWS.map((row) => ({ name: row.name, key: row.key, color: row.color })),
      ...(weights.llm > 0
        ? [{ name: "Prompt", key: "llm" as const, color: PROMPT_SOURCE_COLOR }]
        : []),
    ];
    const barLabel = `In your feed now: ${segments
      .map((segment) => `${segment.name} ${String(Math.round(weights[segment.key] * 100))}%`)
      .join(", ")}`;
    return html`
      <section
        class="sources-view"
        aria-label="Where posts come from"
        aria-describedby="sources-subtitle"
      >
        <button
          class="variety-back-btn"
          type="button"
          aria-label="Back to settings from Where posts come from"
          @click=${() => {
            void this.#closeSourcesView();
          }}
        >
          <wa-icon library="app" name="chevron-left" aria-hidden="true"></wa-icon>
          <span>Where posts come from</span>
        </button>
        <p class="variety-subtitle" id="sources-subtitle">
          Move one and the others make room. The bar shows what your feed holds now.
        </p>
        <div class="mix-panel">
          <h2 class="mix-panel-title">In your feed now</h2>
          <div class="mix-bar" role="img" aria-label=${barLabel}>
            ${segments.map(
              (segment) =>
                html`<span
                  class="mix-segment"
                  style=${`flex-grow: ${String(Number((weights[segment.key] * 100).toFixed(4)))}; background: ${segment.color};`}
                ></span>`,
            )}
          </div>
        </div>
        <div class="source-rows">
          ${SOURCE_ROWS.map((row) => this.#renderSourceRow(row, weights))}
        </div>
      </section>
    `;
  }

  #renderSourceRow(row: (typeof SOURCE_ROWS)[number], weights: SourceWeights): TemplateResult {
    const share = weights[row.key];
    const words = formatSourceShare(share);
    const bounds = sourceWeightRange(weights, row.key, this.#frozenSources());
    return html`
      <div class="source-row" style=${`--source-color: ${row.color};`}>
        <div class="control-label-row">
          <span class="source-row-name">
            <span class="source-dot" aria-hidden="true"></span>
            <span>${row.name}</span>
          </span>
          <span class="control-value" aria-hidden="true">${words}</span>
        </div>
        <p class="source-row-description">${row.description}</p>
        <icon-range-slider
          min="0"
          .max=${bounds.max}
          .scaleMin=${0}
          .scaleMax=${1}
          step="0.01"
          .value=${share}
          .valueText=${`${words}, ${String(Math.round(share * 100))}%`}
          .ariaLabel=${`${row.name} amount`}
          ?disabled=${this.#settingsBusy()}
          @slider-preview=${(event: CustomEvent<{ value: number }>) => {
            this.#previewSourceWeight(weights, row.key, event.detail.value);
          }}
          @slider-change=${(event: CustomEvent<{ value: number }>) => {
            this.#commitSourceWeight(weights, row.key, row.origin, event.detail.value);
          }}
        ></icon-range-slider>
      </div>
    `;
  }

  // The llm-cg cohort flag gates the whole box, so the people who have the
  // Prompt source today are the people who see the experiments.
  #showFeaturesInProgress(): boolean {
    return (
      this.selectedAlgorithm === LLM_PROMPT_FEED &&
      (getRootStore()?.preferencesStore.llmCgEnabled ?? false)
    );
  }

  #renderFeaturesInProgressSection(weights: SourceWeights): TemplateResult {
    return html`
      <section class="section section-features">
        <div class="section-heading">
          <h2 class="section-title">Features in progress (visible to team only)</h2>
          <button
            class="section-info-btn"
            type="button"
            aria-label="Learn more about features in progress"
            @click=${(event: Event) => {
              this.#openNode("features_in_progress", event.currentTarget as HTMLElement);
            }}
          >
            <span class="info-icon" aria-hidden="true">i</span>
          </button>
        </div>
        <div class="source-list">${this.#renderSourceControl("llm", "llm", "Prompt", weights)}</div>
      </section>
    `;
  }

  #renderPromptEditor(): TemplateResult {
    const store = getRootStore()?.preferencesStore;
    const fitted = store?.llmPrompt;
    const draft = this.promptDraft;
    const isFitting = store?.isFittingLlmPrompt ?? false;
    const isRemoving = store?.isRemovingLlmPrompt ?? false;
    const canSend = !this.#settingsBusy() && !isFitting && draft.trim().length > 0;
    return html`
      <div class="prompt-editor">
        ${
          fitted
            ? html`
                <div class="active-prompt">
                  <div class="active-prompt-content ${this.activePromptExpanded ? "expanded" : ""}">
                    <button
                      class="prompt-remove-btn"
                      type="button"
                      aria-label="Remove active prompt"
                      ?disabled=${isRemoving || isFitting || this.isLoading}
                      @click=${() => {
                        void store.removeLlmPrompt(fitted.promptKey);
                      }}
                    >
                      <span class="prompt-remove-label"
                        >${isRemoving ? "Removing…" : "Remove"}</span
                      >
                    </button>
                    <span class="active-prompt-label">Active prompt</span>
                    <p
                      id="active-prompt-text"
                      class="active-prompt-text"
                      .textContent=${fitted.prompt}
                    ></p>
                  </div>
                  ${
                    this.activePromptOverflows
                      ? html`
                          <button
                            class="prompt-expand-btn"
                            type="button"
                            aria-controls="active-prompt-text"
                            aria-expanded=${this.activePromptExpanded ? "true" : "false"}
                            @click=${() => {
                              this.activePromptExpanded = !this.activePromptExpanded;
                            }}
                          >
                            ${this.activePromptExpanded ? "Show less" : "Show more"}
                          </button>
                        `
                      : ""
                  }
                </div>
              `
            : ""
        }
        <div class="prompt-composer">
          <textarea
            class="prompt-input"
            rows="1"
            placeholder="What would you like to see?"
            aria-label="Prompt"
            maxlength=${MAX_PROMPT_CHARS}
            .value=${draft}
            ?disabled=${isFitting}
            @input=${(event: Event) => {
              this.promptDraft = (event.target as HTMLTextAreaElement).value;
            }}
          ></textarea>
          <div class="prompt-footer">
            <span class="prompt-count">${draft.length} / ${MAX_PROMPT_CHARS}</span>
            <button
              class="prompt-send-btn"
              type="button"
              ?disabled=${!canSend}
              @click=${() => {
                void this.#sendPrompt(draft);
              }}
            >
              <span class="prompt-send-label">${isFitting ? "Thinking…" : "Send"}</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  #observePromptText(): void {
    const text = this.renderRoot.querySelector<HTMLElement>(".active-prompt-text");
    if (text !== this.observedPromptText) {
      this.promptResizeObserver?.disconnect();
      this.observedPromptText = text;
      if (text && typeof ResizeObserver !== "undefined") {
        this.promptResizeObserver = new ResizeObserver(() => {
          this.#measurePromptOverflow();
        });
        this.promptResizeObserver.observe(text);
      }
    }
    this.#measurePromptOverflow();
  }

  #measurePromptOverflow(): void {
    const text = this.observedPromptText;
    const lineHeight = text ? parseFloat(getComputedStyle(text).lineHeight) : 0;
    this.activePromptOverflows = Boolean(
      text && lineHeight > 0 && text.scrollHeight > lineHeight * 3 + 1,
    );
  }

  #observePromptInput(): void {
    const input = this.renderRoot.querySelector<HTMLTextAreaElement>(".prompt-input");
    if (input !== this.observedPromptInput) {
      this.promptInputResizeObserver?.disconnect();
      this.observedPromptInput = input;
      this.promptInputWidth = 0;
      if (input && typeof ResizeObserver !== "undefined") {
        this.promptInputResizeObserver = new ResizeObserver(([entry]) => {
          if (entry && entry.contentRect.width !== this.promptInputWidth) {
            this.promptInputWidth = entry.contentRect.width;
            this.#resizePromptInput();
          }
        });
        this.promptInputResizeObserver.observe(input);
      }
    }
    this.#resizePromptInput();
  }

  #resizePromptInput(): void {
    const input = this.observedPromptInput;
    if (!input) return;
    input.style.height = "auto";
    if (input.value) input.style.height = `${String(input.scrollHeight)}px`;
  }

  #settingsBusy(): boolean {
    return (
      this.isLoading ||
      Boolean(
        this.selectedAlgorithm === LLM_PROMPT_FEED &&
        (getRootStore()?.preferencesStore.isRemovingLlmPrompt ||
          getRootStore()?.preferencesStore.isRefreshingLlmPrompt),
      )
    );
  }

  #applyPromptReset(): void {
    const store = getRootStore()?.preferencesStore;
    if (
      !store?.llmPromptResetFresh ||
      !this.isConnected ||
      this.selectedAlgorithm !== LLM_PROMPT_FEED
    )
      return;
    store.markLlmPromptResetApplied();
    this.previewDialPosition = null;
    this.historyEntry = null;
    this.presetStatus = "";
    this.previewSourceWeights = null;
    this.previewPurpose = null;
    this.previewPolitics = null;
    this.previewFreshness = null;
    this.previewAuthorPenalty = null;
    this.previewTopicPenalty = null;
    this.sourceStartWeights = null;
    this.#markSettingsChanged(true);
  }

  // The posts on screen no longer match the settings, and a run under way is
  // stale. The next run starts by itself after a pause, longer for a
  // `sourcing` change. Gives the change's number.
  #markSettingsChanged(sourcing: boolean): number {
    const change = ++this.changeSequence;
    this.unshownChanges.add(change);
    this.previewNeeded = true;
    this.settingsRevision++;
    if (this.activeRun !== null) getSettingsPreviewStore()?.abandonRun();
    this.sourcingChangeWaiting ||= sourcing;
    this.#schedulePreview();
    if (sourcing) this.unshownSourcing.add(change);
    // An earlier sourcing change still unshown keeps loading at once.
    this.#awaitUpdate(this.unshownSourcing.size > 0);
    return change;
  }

  // Loading counts from the latest change: at once for a sourcing one, else
  // only if the posts haven't started moving in time. Once shown it stays.
  #awaitUpdate(atOnce: boolean): void {
    this.announceResult = false;
    this.#clearLoadingTimer();
    if (atOnce || this.updateLoading) {
      this.#showLoading();
      return;
    }
    this.loadingTimer = setTimeout(() => {
      this.loadingTimer = null;
      this.#showLoading();
    }, RANKING_LOADING_DELAY_MS);
  }

  #showLoading(): void {
    this.updateLoading = true;
    this.buildingShown = true;
  }

  // For a run that starts for changes whose loading already ended.
  #awaitUpdateIfIdle(): void {
    if (!this.updateLoading && this.loadingTimer === null) {
      this.#awaitUpdate(this.unshownSourcing.size > 0);
    }
  }

  #clearLoadingTimer(): void {
    if (this.loadingTimer) clearTimeout(this.loadingTimer);
    this.loadingTimer = null;
  }

  // The dim and the spinner only: the message holds while posts move.
  #endLoading(): void {
    this.#clearLoadingTimer();
    this.updateLoading = false;
  }

  // Nothing is left to land.
  #endUpdate(): void {
    this.#endLoading();
    this.buildingShown = false;
  }

  // Nothing is left to run. Posts still moving keep the message until they land.
  #endLoadingUnlessMoving(): void {
    if (this.movement) this.#endLoading();
    else this.#endUpdate();
  }

  // A run is fetching or one is still to come.
  #isUpdateWaiting(): boolean {
    return this.activeRun !== null || this.#isPreviewDue();
  }

  // The pause counts from the latest call.
  #schedulePreview(): void {
    this.#clearPauseTimer();
    this.pauseTimer = setTimeout(
      () => {
        this.pauseTimer = null;
        void this.#previewChanges();
      },
      this.sourcingChangeWaiting ? SOURCING_PAUSE_MS : RANKING_PAUSE_MS,
    );
  }

  #clearPauseTimer(): void {
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    this.pauseTimer = null;
  }

  #forgetPendingRun(): void {
    this.#clearPauseTimer();
    this.sourcingChangeWaiting = false;
    this.runOwed = false;
    this.runDue = false;
  }

  #isPreviewDue(): boolean {
    return this.unshownChanges.size > 0 || this.runOwed;
  }

  // A run that fell due while a prompt was being removed or refreshed. If that
  // change to the prompt scheduled a run of its own, that one covers it.
  #startDuePreview(): void {
    if (!this.runDue || this.pauseTimer !== null || this.#settingsBusy()) return;
    this.runDue = false;
    void this.#previewChanges();
  }

  // False once the feed is switched or the page is left.
  #isOnScreen(change: number): boolean {
    return this.isConnected && change > this.switchSequence;
  }

  // The rejected settings are rolled back and no longer wait for a preview. One
  // run starts, once saves finish, if one is still needed.
  #dropFailedChange(change: number): void {
    this.unshownChanges.delete(change);
    this.unshownSourcing.delete(change);
    this.previewNeeded = this.unshownChanges.size > 0;
    // A rejected change no longer counts towards loading.
    const replacing = this.runOwed || (this.activeRun !== null && this.forcedRun);
    if (this.unshownChanges.size === 0 && !replacing) this.#endLoadingUnlessMoving();
    if (this.unshownChanges.size > 0) this.#awaitUpdateIfIdle();
    // The values went back, so a run under way no longer matches them.
    this.settingsRevision++;
    if (this.activeRun !== null) getSettingsPreviewStore()?.abandonRun();
    this.#clearPauseTimer();
    this.sourcingChangeWaiting = false;
    void this.#previewChanges();
  }

  // Forgets the run under way: what it has sent still finishes, unused.
  #dropPreviewRun(): void {
    if (this.activeRun === null) return;
    this.activeRun = null;
    getSettingsPreviewStore()?.abandonRun();
  }

  // Leaving Settings. MySky has already accepted a list that is still moving,
  // so the store takes it now.
  #stopPreviewRun(): void {
    const store = getSettingsPreviewStore();
    this.#dropPreviewRun();
    this.#forgetPendingRun();
    this.#endUpdate();
    if (store && this.movement && isOnMySky(this.movement)) store.acceptPreview(this.movement);
    this.movement = null;
    this.previewAnimationOperation++;
    this.previewPhase = this.settledPhase;
  }

  // Fit the prompt on the server. What the page does with a fitted prompt is
  // in #applyFreshPrompt, because the fit can outlive this page.
  async #sendPrompt(draft: string): Promise<void> {
    const root = getRootStore();
    const prompt = draft.trim();
    if (
      !root ||
      !prompt ||
      root.preferencesStore.isFittingLlmPrompt ||
      root.preferencesStore.isRemovingLlmPrompt ||
      root.preferencesStore.isRefreshingLlmPrompt
    )
      return;
    try {
      await root.preferencesStore.fitLlmPrompt(prompt);
      if (this.promptDraft === draft) this.promptDraft = "";
    } catch {
      // The account-scoped store owns the failure, including after navigation.
    }
  }

  #renderPromptToast(): TemplateResult {
    const store = getRootStore()?.preferencesStore;
    const failure = store?.llmPromptFailure;
    return html`
      <div class="prompt-status" role="status" aria-live="polite">
        ${store?.isRemovingLlmPrompt ? "Removing your prompt…" : store?.isFittingLlmPrompt ? "Thinking about your prompt…" : ""}
      </div>
      ${
        failure && this.selectedAlgorithm === LLM_PROMPT_FEED
          ? html`
              <div class="prompt-toast" role="alert" aria-atomic="true">
                <p>${failure.message}</p>
                <button
                  type="button"
                  aria-label="Dismiss prompt error"
                  @click=${() => {
                    store.dismissLlmPromptFailure();
                  }}
                >
                  ×
                </button>
              </div>
            `
          : ""
      }
    `;
  }

  // A newly fitted prompt makes the shown preview stale and gets a starting
  // share of the feed if it has none. This runs once Your Feed is on screen,
  // so a fit that finished while the user was elsewhere is still picked up.
  #applyFreshPrompt(): void {
    const store = getRootStore()?.preferencesStore;
    if (
      !store?.llmPromptFresh ||
      !store.hasLoaded ||
      !this.isConnected ||
      this.selectedAlgorithm !== LLM_PROMPT_FEED
    ) {
      return;
    }
    store.markLlmPromptApplied();
    this.#markSettingsChanged(true);
    const weights = store.valuesFor(this.selectedAlgorithm).sourceWeights;
    if (weights.llm === 0) {
      this.#commitSourceWeights(
        redistributeSourceWeights(weights, "llm", 0.2, this.#frozenSources()),
        "llm",
      );
    }
  }

  #promptFitted(): boolean {
    return getRootStore()?.preferencesStore.llmPromptFitted ?? false;
  }

  // The sources the sum-to-1 math must leave alone: Prompt stays at 0 until a
  // prompt is fitted, so its weight can never rise on its own.
  #frozenSources(): SourceWeightKey[] {
    return this.#promptFitted() ? [] : ["llm"];
  }

  #renderSourceControl(
    key: SourceWeightKey,
    nodeId: "llm" | "following" | "network_likes" | "authors_topics" | "popular",
    label: string,
    weights: SourceWeights,
  ): TemplateResult {
    const bounds = sourceWeightRange(weights, key, this.#frozenSources());
    // The prompt source stays off until a prompt is fitted.
    const inactive = key === "llm" && !this.#promptFitted();
    const adjustmentDisabled = this.#settingsBusy() || inactive;
    const sliderMax = bounds.max;
    const thinking = key === "llm" && getRootStore()?.preferencesStore.isFittingLlmPrompt;
    return html`
      <div
        class="control-card source-card source-slider-card ${key === "llm" ? "prompt-card" : ""} ${inactive ? "inactive" : ""} ${thinking ? "thinking" : ""}"
        aria-busy=${thinking ? "true" : "false"}
      >
        ${this.#labelRow(nodeId, label, `${String(Math.round(weights[key] * 100))}%`)}
        ${key === "llm" ? this.#renderPromptEditor() : ""}
        <div class="source-slider-main">
          <icon-range-slider
            min="0"
            .max=${sliderMax}
            .scaleMin=${0}
            .scaleMax=${1}
            step="0.01"
            .value=${weights[key]}
            .valueText=${`${String(Math.round(weights[key] * 100))}%`}
            .ariaLabel=${`${label} amount`}
            ?disabled=${adjustmentDisabled}
            @slider-preview=${(event: CustomEvent<{ value: number }>) => {
              if (adjustmentDisabled) return;
              this.#previewSourceWeight(weights, key, event.detail.value);
            }}
            @slider-change=${(event: CustomEvent<{ value: number }>) => {
              if (adjustmentDisabled) return;
              this.#commitSourceWeight(weights, key, nodeId, event.detail.value);
            }}
          ></icon-range-slider>
        </div>
      </div>
    `;
  }

  // Tone and Politics sit in the flat list as two plain rows, no box or heading.
  #renderRankingRows(purpose: number, politics: number): TemplateResult {
    return html`
      <div class="tune-row tone-card">
        ${this.#labelRow("tone", "Tone", formatTone(purpose))}
        <icon-range-slider
          min="0"
          max="1"
          step="0.01"
          .value=${purpose}
          .valueText=${formatTone(purpose)}
          ariaLabel="Tone"
          ?disabled=${this.#settingsBusy()}
          @slider-preview=${(event: CustomEvent<{ value: number }>) => {
            this.previewPurpose = event.detail.value;
          }}
          @slider-change=${(event: CustomEvent<{ value: number }>) => {
            this.#commitPurpose(event.detail.value);
          }}
        ></icon-range-slider>
      </div>
      ${this.#supportsPolitics() ? this.#renderPolitics(politics) : ""}
    `;
  }

  #renderVarietyRow(): TemplateResult {
    return html`
      <div class="tune-row variety-row">
        <span class="variety-row-label">Variety &amp; time window</span>
        <button
          class="variety-edit-btn"
          type="button"
          aria-label="Edit Variety & time window"
          @click=${() => {
            void this.#openVarietyView();
          }}
        >
          <span>Edit</span>
          <wa-icon library="app" name="chevron-right" aria-hidden="true"></wa-icon>
        </button>
      </div>
    `;
  }

  #renderVarietyView(
    freshness: number,
    authorPenalty: number,
    topicPenalty: number,
    isAtDefaults: boolean,
  ): TemplateResult {
    const isRandom = this.selectedAlgorithm === "random";
    return html`
      <section
        class="variety-view"
        aria-label="Variety & time window"
        aria-describedby="variety-subtitle"
      >
        <button
          class="variety-back-btn"
          type="button"
          aria-label="Back to settings from Variety & time window"
          @click=${() => {
            void this.#closeVarietyView();
          }}
        >
          <wa-icon library="app" name="chevron-left" aria-hidden="true"></wa-icon>
          <span>Variety &amp; time window</span>
        </button>
        <p class="variety-subtitle" id="variety-subtitle">
          ${
            isRandom
              ? "For Random, only the time window applies."
              : "How far back to look, and how much variety."
          }
        </p>
        ${this.#renderTimeWindowSection(freshness)}
        ${isRandom ? "" : this.#renderVarietySection(authorPenalty, topicPenalty)}
        <button
          class="reset-link"
          type="button"
          ?disabled=${this.#settingsBusy() || this.isResetting || isAtDefaults}
          @click=${() => {
            void this.#restoreDefaults();
          }}
        >
          Reset everything to defaults
        </button>
      </section>
    `;
  }

  #renderTimeWindowSection(freshness: number): TemplateResult {
    const valueText = formatFreshness(freshness);
    return html`
      <section class="section section-time-window">
        <h2 class="section-title">Time window</h2>
        <div class="control-card">
          ${this.#labelRow("time_window", "Show posts from", valueText)}
          <icon-range-slider
            min="0"
            max="5"
            step="1"
            .value=${freshness}
            .valueText=${valueText}
            ariaLabel="Show posts from"
            ?disabled=${this.#settingsBusy()}
            @slider-preview=${(event: CustomEvent<{ value: number }>) => {
              this.previewFreshness = event.detail.value;
            }}
            @slider-change=${(event: CustomEvent<{ value: number }>) => {
              this.#commitFreshness(event.detail.value);
            }}
          ></icon-range-slider>
        </div>
      </section>
    `;
  }

  #renderVarietySection(authorPenalty: number, topicPenalty: number): TemplateResult {
    return html`
      <section class="section section-variety">
        <h2 class="section-title">Variety</h2>
        <div class="penalties">
          ${
            this.#supportsControl("author_penalty")
              ? html`<div class="control-card penalty-card">
                  ${this.#labelRow(
                    "repeated_author",
                    "Same person again",
                    formatPenalty(authorPenalty),
                  )}
                  <icon-range-slider
                    min="0"
                    max="1"
                    step="0.1"
                    .value=${flipPenalty(authorPenalty)}
                    .valueText=${formatPenalty(authorPenalty)}
                    ariaLabel="Same person again"
                    ?disabled=${this.#settingsBusy()}
                    @slider-preview=${(event: CustomEvent<{ value: number }>) => {
                      this.previewAuthorPenalty = flipPenalty(event.detail.value);
                    }}
                    @slider-change=${(event: CustomEvent<{ value: number }>) => {
                      this.#commitAuthorPenalty(flipPenalty(event.detail.value));
                    }}
                  ></icon-range-slider>
                </div>`
              : this.#renderStaticPenalty("repeated_author", "Same person again")
          }
          ${
            this.#supportsControl("topic_penalty")
              ? html`<div class="control-card penalty-card">
                  ${this.#labelRow(
                    "repeated_topic",
                    "Same topic again",
                    formatPenalty(topicPenalty),
                  )}
                  <icon-range-slider
                    min="0"
                    max="1"
                    step="0.1"
                    .value=${flipPenalty(topicPenalty)}
                    .valueText=${formatPenalty(topicPenalty)}
                    ariaLabel="Same topic again"
                    ?disabled=${this.#settingsBusy()}
                    @slider-preview=${(event: CustomEvent<{ value: number }>) => {
                      this.previewTopicPenalty = flipPenalty(event.detail.value);
                    }}
                    @slider-change=${(event: CustomEvent<{ value: number }>) => {
                      this.#commitTopicPenalty(flipPenalty(event.detail.value));
                    }}
                  ></icon-range-slider>
                </div>`
              : this.#renderStaticPenalty("repeated_topic", "Same topic again")
          }
        </div>
      </section>
    `;
  }

  #renderStaticPenalty(nodeId: string, label: string): TemplateResult {
    return html`<button
      class="penalty-pill"
      type="button"
      @click=${(event: Event) => {
        this.#openNode(nodeId, event.currentTarget as HTMLElement);
      }}
    >
      <span>${label}</span><span class="info-icon" aria-hidden="true">i</span>
    </button>`;
  }

  #supportsControl(control: FeedControlName): boolean {
    return (
      getRootStore()?.preferencesStore.supportsControl(this.selectedAlgorithm, control) ?? false
    );
  }

  #supportsPolitics(): boolean {
    return (
      getRootStore()?.preferencesStore.supportsControl(this.selectedAlgorithm, "politics") ?? false
    );
  }

  #renderPolitics(politics: number): TemplateResult {
    return html`
      <div class="tune-row politics-card">
        ${this.#labelRow("politics", "Politics", formatPolitics(politics))}
        <div class="politics-control">
          <icon-range-slider
            min="0"
            max="2"
            step="0.5"
            .value=${politics}
            .valueText=${formatPolitics(politics)}
            ariaLabel="Politics multiplier"
            ?disabled=${this.#settingsBusy()}
            @slider-preview=${(event: CustomEvent<{ value: number }>) => {
              this.previewPolitics = event.detail.value;
            }}
            @slider-change=${(event: CustomEvent<{ value: number }>) => {
              this.#commitPolitics(event.detail.value);
            }}
          ></icon-range-slider>
        </div>
      </div>
    `;
  }

  // The slider announces its value itself, so the visible copy is hidden from
  // screen readers.
  #labelRow(nodeId: string, label: string, valueText: string): TemplateResult {
    return html`
      <div class="control-label-row">
        ${this.#titleButton(nodeId, label)}
        <span class="control-value" aria-hidden="true">${valueText}</span>
      </div>
    `;
  }

  #titleButton(nodeId: string, label: string): TemplateResult {
    return html`
      <button
        class="component-title"
        type="button"
        aria-label=${`Learn more about ${label}`}
        @click=${(event: Event) => {
          this.#openNode(nodeId, event.currentTarget as HTMLElement);
        }}
      >
        <span class="component-title-text">${label}</span>
        <span class="info-icon" aria-hidden="true">i</span>
      </button>
    `;
  }

  // Drops one query param from the hash without adding a history entry, so a
  // reload or Back doesn't act on it again.
  #clearRouteParam(name: "tune" | "preset"): void {
    const hash = window.location.hash;
    const queryStart = hash.indexOf("?");
    if (queryStart === -1) return;
    const params = new URLSearchParams(hash.slice(queryStart + 1));
    if (!params.has(name)) return;
    params.delete(name);
    const rest = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${window.location.search}${hash.slice(0, queryStart)}${rest ? `?${rest}` : ""}`,
    );
  }

  // Arriving from a "Your setting ›" link: act once, then drop `?tune=` so a
  // reload or a later visit doesn't move focus again. An unknown or
  // unsupported control just leaves the page as it is.
  #applyTuneControl(): void {
    const control = this.tuneControl;
    if (control === null) {
      this.handledTuneControl = null;
      return;
    }
    if (this.isLoading || this.handledTuneControl === control) return;
    this.handledTuneControl = control;
    this.#clearRouteParam("tune");
    void this.#focusTuneControl(control);
  }

  async #focusTuneControl(control: TuneControl): Promise<void> {
    // Nothing in a tucked sheet can take focus.
    if (this.sheet === "tucked") {
      this.sheet = "open";
      await this.updateComplete;
    }
    let slider: IconRangeSlider | null | undefined;
    if (control === "author" || control === "topic") {
      // Random has no penalty controls.
      if (this.selectedAlgorithm === "random") return;
      await this.#openVarietyView();
      const label = control === "author" ? "Same person again" : "Same topic again";
      slider = Array.from(
        this.renderRoot.querySelectorAll<IconRangeSlider>(".penalty-card icon-range-slider"),
      ).find((candidate) => candidate.ariaLabel === label);
    } else {
      const selectors = {
        source: ".source-dial-card icon-range-slider",
        tone: ".tone-card icon-range-slider",
        politics: ".politics-card icon-range-slider",
      } as const;
      slider = this.renderRoot.querySelector<IconRangeSlider>(selectors[control]);
    }
    if (!slider) return;
    await slider.updateComplete;
    if (!this.desktopLayoutQuery?.matches) await this.#sheetAtHeight();
    slider.scrollIntoView({ block: "center" });
    slider.focus({ preventScroll: true });
  }

  // A sheet on its way up is still short: centring in it now would leave the
  // control under its header. With reduced motion there is nothing to wait for.
  async #sheetAtHeight(): Promise<void> {
    await this.updateComplete;
    const sheet = this.renderRoot.querySelector(".controls-column");
    const moving = sheet && "getAnimations" in sheet ? sheet.getAnimations() : [];
    // A height change that is cut short rejects: carry on from where it is.
    await Promise.all(moving.map((animation) => animation.finished.catch(() => undefined)));
  }

  async #openVarietyView(): Promise<void> {
    this.varietyViewOpen = true;
    await this.updateComplete;
    // Below the desktop breakpoint the app shell scrolls the page; at desktop
    // width the controls column scrolls itself.
    this.scrollIntoView({ block: "start" });
    const column = this.renderRoot.querySelector<HTMLElement>(".controls-column");
    if (column) column.scrollTop = 0;
    this.renderRoot
      .querySelector<HTMLButtonElement>(".variety-back-btn")
      ?.focus({ preventScroll: true });
  }

  async #openSourcesView(): Promise<void> {
    this.sourcesViewOpen = true;
    await this.updateComplete;
    this.scrollIntoView({ block: "start" });
    const column = this.renderRoot.querySelector<HTMLElement>(".controls-column");
    if (column) column.scrollTop = 0;
    this.renderRoot
      .querySelector<HTMLButtonElement>(".sources-view .variety-back-btn")
      ?.focus({ preventScroll: true });
  }

  async #closeSourcesView(): Promise<void> {
    this.sourcesViewOpen = false;
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLButtonElement>(".source-value-link")?.focus();
  }

  async #closeVarietyView(): Promise<void> {
    this.varietyViewOpen = false;
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLButtonElement>(".variety-edit-btn")?.focus();
  }

  #openNode(nodeId: string, trigger: HTMLElement): void {
    const node = SETTINGS_NODES[nodeId];
    if (!node) return;
    this.selectedNode = nodeId;
    this.nodeTrigger = trigger;
    getRootStore()?.services.analyticsService.capture("howItWorksComponentClicked", {
      component_id: nodeId,
      component_label: node.label,
      component_type: node.type,
      ...feedAnalyticsProperties(this.selectedAlgorithm),
    });
    void this.#showNodeDialog();
  }

  async #showNodeDialog(): Promise<void> {
    await this.updateComplete;
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>("dialog.popup-card");
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    dialog.querySelector<HTMLButtonElement>(".popup-confirm")?.focus();
  }

  // Escape can fire both cancel and close, so only the first call does anything.
  // Focus goes back by hand: Safari doesn't focus a button on tap.
  async #closeNode(): Promise<void> {
    if (this.selectedNode === null) return;
    const trigger = this.nodeTrigger;
    this.nodeTrigger = null;
    this.selectedNode = null;
    await this.updateComplete;
    trigger?.focus({ preventScroll: true });
  }

  #isAtDefaults(preferences: Preferences): boolean {
    if (this.#supportsPolitics() && preferences.politics !== DEFAULT_PREFERENCES.politics) {
      return false;
    }
    if (preferences.freshness !== DEFAULT_PREFERENCES.freshness) return false;
    if (
      this.#supportsControl("author_penalty") &&
      preferences.authorPenalty !== DEFAULT_PREFERENCES.authorPenalty
    ) {
      return false;
    }
    if (
      this.#supportsControl("topic_penalty") &&
      preferences.topicPenalty !== DEFAULT_PREFERENCES.topicPenalty
    ) {
      return false;
    }
    if (
      this.selectedAlgorithm !== "random" &&
      preferences.purpose !== DEFAULT_PREFERENCES.purpose
    ) {
      return false;
    }
    if (this.selectedAlgorithm !== "your-feed") return true;
    return (
      preferences.sourceWeights.following === DEFAULT_PREFERENCES.sourceWeights.following &&
      preferences.sourceWeights.networkLikes === DEFAULT_PREFERENCES.sourceWeights.networkLikes &&
      preferences.sourceWeights.authorsTopics === DEFAULT_PREFERENCES.sourceWeights.authorsTopics &&
      preferences.sourceWeights.popular === DEFAULT_PREFERENCES.sourceWeights.popular &&
      preferences.sourceWeights.llm === DEFAULT_PREFERENCES.sourceWeights.llm
    );
  }

  async #restoreDefaults(): Promise<void> {
    if (this.isResetting || this.#settingsBusy()) return;
    const root = getRootStore();
    if (!root) return;
    const before = this.#settingsPatch(root.preferencesStore.valuesFor(this.selectedAlgorithm));
    const after = this.#settingsPatch(DEFAULT_PREFERENCES);
    if (JSON.stringify(before) === JSON.stringify(after)) return;

    this.#clearSliderPreviews();
    this.isResetting = true;
    await this.#applyImmediateChange(
      before,
      after,
      originsFor(after, "reset_defaults"),
      resetPresetFor(this.selectedAlgorithm),
    );
    this.isResetting = false;
  }

  #commitSourceWeights(weights: SourceWeights, origin: SourceWeightChangeOrigin): void {
    this.previewSourceWeights = null;
    this.previewDialPosition = null;
    this.sourceStartWeights = null;
    const current = getRootStore()?.preferencesStore.valuesFor(
      this.selectedAlgorithm,
    ).sourceWeights;
    if (!current || sourceWeightsEqual(current, weights)) return;
    void this.#applyImmediateChange(
      { sourceWeights: { ...current } },
      { sourceWeights: { ...weights } },
      { source_weights: origin },
    );
  }

  #previewSourceWeight(weights: SourceWeights, key: SourceWeightKey, value: number): void {
    if (!this.sourceStartWeights) this.sourceStartWeights = { ...weights };
    this.previewSourceWeights = redistributeSourceWeights(
      this.sourceStartWeights,
      key,
      value,
      this.#frozenSources(),
    );
  }

  #previewSourceDial(weights: SourceWeights, position: number): void {
    if (!this.sourceStartWeights) this.sourceStartWeights = { ...weights };
    this.previewDialPosition = Math.round(position);
    this.previewSourceWeights = sourceWeightsForDial(this.sourceStartWeights, position);
  }

  #commitSourceDial(weights: SourceWeights, position: number): void {
    const next = sourceWeightsForDial(this.sourceStartWeights ?? weights, position);
    this.sourceStartWeights = null;
    this.#commitSourceWeights(next, "source_mix_master");
  }

  #commitSourceWeight(
    weights: SourceWeights,
    key: SourceWeightKey,
    origin: "llm" | "following" | "network_likes" | "authors_topics" | "popular",
    value: number,
  ): void {
    const start = this.sourceStartWeights ?? weights;
    const next =
      this.previewSourceWeights ??
      redistributeSourceWeights(start, key, value, this.#frozenSources());
    this.sourceStartWeights = null;
    this.#commitSourceWeights(next, origin);
  }

  #commitFreshness(value: number): void {
    this.previewFreshness = null;
    const current = getRootStore()?.preferencesStore.valuesFor(this.selectedAlgorithm).freshness;
    if (current === undefined || current === value) return;
    void this.#applyImmediateChange({ freshness: current }, { freshness: value });
  }

  #commitPurpose(value: number): void {
    this.previewPurpose = null;
    const current = getRootStore()?.preferencesStore.valuesFor(this.selectedAlgorithm).purpose;
    if (current === undefined || current === value) return;
    void this.#applyImmediateChange({ purpose: current }, { purpose: value });
  }

  #commitPolitics(value: number): void {
    this.previewPolitics = null;
    if (!this.#supportsPolitics()) return;
    const current = getRootStore()?.preferencesStore.valuesFor(this.selectedAlgorithm).politics;
    if (current === undefined || current === value) return;
    void this.#applyImmediateChange({ politics: current }, { politics: value });
  }

  #commitAuthorPenalty(value: number): void {
    this.previewAuthorPenalty = null;
    if (!this.#supportsControl("author_penalty")) return;
    const current = getRootStore()?.preferencesStore.valuesFor(
      this.selectedAlgorithm,
    ).authorPenalty;
    if (current === undefined || current === value) return;
    void this.#applyImmediateChange({ authorPenalty: current }, { authorPenalty: value });
  }

  #commitTopicPenalty(value: number): void {
    this.previewTopicPenalty = null;
    if (!this.#supportsControl("topic_penalty")) return;
    const current = getRootStore()?.preferencesStore.valuesFor(this.selectedAlgorithm).topicPenalty;
    if (current === undefined || current === value) return;
    void this.#applyImmediateChange({ topicPenalty: current }, { topicPenalty: value });
  }

  #settingsPatch(values: Preferences): FeedPreferences {
    const patch: FeedPreferences = { freshness: values.freshness };
    if (this.#supportsControl("author_penalty")) patch.authorPenalty = values.authorPenalty;
    if (this.#supportsControl("topic_penalty")) patch.topicPenalty = values.topicPenalty;
    if (this.#supportsPolitics()) patch.politics = values.politics;
    if (this.selectedAlgorithm !== "random") patch.purpose = values.purpose;
    if (this.selectedAlgorithm === "your-feed") {
      patch.sourceWeights = { ...values.sourceWeights };
    }
    return patch;
  }

  async #applyImmediateChange(
    before: FeedPreferences,
    after: FeedPreferences,
    origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>> = {},
    presetAfter: PresetKey | null = null,
  ): Promise<boolean> {
    const root = getRootStore();
    if (!root || this.#settingsBusy()) return false;
    const presetBefore = root.preferencesStore.presetFor(this.selectedAlgorithm);
    if (JSON.stringify(before) === JSON.stringify(after) && presetBefore === presetAfter)
      return false;
    const previousHistory = this.historyEntry;
    this.settingsError = "";
    this.presetStatus = "";
    // A preset or a reset waits longer, like a source or time window change.
    const change = this.#markSettingsChanged(
      presetAfter !== null || after.sourceWeights !== undefined || after.freshness !== undefined,
    );
    const entry: SettingsHistoryEntry = {
      id: change,
      before: clonePatch(before),
      after: clonePatch(after),
      presetBefore,
      presetAfter,
      mode: "undo",
    };
    this.historyEntry = entry;

    const succeeded = await this.#savePatch(clonePatch(after), origins, presetAfter);
    if (!succeeded && this.#isOnScreen(change)) {
      const currentHistory = this.#currentHistoryEntry();
      if (currentHistory?.id === entry.id && currentHistory.mode === "undo") {
        this.historyEntry = previousHistory;
      }
      this.settingsError = "Settings could not be updated. Please try again.";
      this.#dropFailedChange(change);
    }
    return succeeded;
  }

  async #toggleHistory(): Promise<void> {
    const root = getRootStore();
    const entry = this.historyEntry;
    if (!root || !entry || this.isApplyingHistory || this.#settingsBusy()) return;
    const previousMode = entry.mode;
    const nextMode = previousMode === "undo" ? "redo" : "undo";
    const patch = previousMode === "undo" ? entry.before : entry.after;
    this.historyEntry = { ...entry, mode: nextMode };
    this.settingsError = "";
    this.presetStatus = "";
    const change = this.#markSettingsChanged(changesSourcing(entry.before, entry.after));
    this.isApplyingHistory = true;
    const origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>> = patch.sourceWeights
      ? { source_weights: previousMode }
      : {};
    const succeeded = await this.#savePatch(
      clonePatch(patch),
      origins,
      previousMode === "undo" ? entry.presetBefore : entry.presetAfter,
    );
    if (!succeeded && this.#isOnScreen(change)) {
      const currentHistory = this.#currentHistoryEntry();
      if (currentHistory?.id === entry.id && currentHistory.mode === nextMode) {
        this.historyEntry = entry;
      }
      this.settingsError = `${previousMode === "undo" ? "Undo" : "Redo"} could not be applied. Please try again.`;
      this.#dropFailedChange(change);
    }
    this.isApplyingHistory = false;
  }

  // A manual change leaves the preset at the store's default: none.
  #savePatch(
    patch: FeedPreferences,
    origins: Partial<Record<FeedControlName, SourceWeightChangeOrigin>>,
    preset: PresetKey | null,
  ): Promise<boolean> {
    const store = getRootStore()?.preferencesStore;
    if (!store) return Promise.resolve(false);
    return preset === null
      ? store.savePatch(this.selectedAlgorithm, patch, origins)
      : store.savePatch(this.selectedAlgorithm, patch, origins, preset);
  }

  #currentHistoryEntry(): SettingsHistoryEntry | null {
    return this.historyEntry;
  }

  async #retryBlockCheck(): Promise<void> {
    const root = getRootStore();
    const store = getSettingsPreviewStore();
    if (!root || !store) return;
    const feed = this.selectedAlgorithm;
    const revision = this.settingsRevision;
    const patch = this.#settingsPatch(root.preferencesStore.valuesFor(feed));
    const isCurrent = (): boolean => this.isConnected && this.selectedAlgorithm === feed;
    await inTurn(store, () =>
      store.retryBlockCheck(
        patch,
        () => isCurrent() && this.settingsRevision === revision && !this.#settingsBusy(),
      ),
    );
    if (isCurrent()) {
      if (
        store.blockCheckExpired ||
        (store.blockRetryError && !store.displayedFilteringCounts.blockCheckUnavailableCount)
      ) {
        this.unshownChanges.add(++this.changeSequence);
        this.previewNeeded = true;
      }
      this.#drainBaselineSyncQueue();
    }
  }

  async #retryPreview(): Promise<void> {
    const store = getSettingsPreviewStore();
    if (!store) return;
    // The opening feed never loaded and nothing has changed: load it again
    // rather than send a new preview to MySky.
    // A failed reorder has nothing waiting either, but needs a new run.
    if (
      store.baselineGeneratedAt === null &&
      !this.previewNeeded &&
      this.previewRunError !== REORDER_FAILED
    ) {
      this.previewRunError = "";
      await this.#activateSelectedFeed(this.selectedAlgorithm);
      return;
    }
    await this.#previewChanges(true);
  }

  /** `force` runs even with no change waiting, for Retry. */
  async #previewChanges(force = false): Promise<void> {
    const store = getSettingsPreviewStore();
    const root = getRootStore();
    // A run already under way on this page covers this one: if the settings
    // have changed since it began, it starts another when it ends.
    if (!store || !root || !(force || this.#isPreviewDue()) || this.activeRun !== null) {
      return;
    }
    // Retry shows loading at once, whatever it replaces.
    if (force) this.#awaitUpdate(true);
    if (this.#settingsBusy()) {
      // The run waits: `updated` starts it.
      this.runDue = true;
      this.runOwed ||= force;
      return;
    }
    // This run covers whatever was waiting for one.
    const forced = force || this.runOwed;
    this.#forgetPendingRun();
    const run = ++this.runSequence;
    this.activeRun = run;
    this.forcedRun = forced;
    this.previewRunError = "";
    if (store.isRefreshingBaseline) this.baselineSyncPending = true;
    const feedName = this.selectedAlgorithm;
    const revision = this.settingsRevision;
    // Stale once the settings change, the feed is switched or the page is left.
    const isStale = (): boolean => this.activeRun !== run || this.settingsRevision !== revision;
    this.previewPhase = "generating";
    const accepted = await inTurn(store, async () => {
      if (isStale()) return null;
      const result = await this.#requestPreview(root, store, feedName, isStale);
      // MySky holds this list and the page is gone: the store takes it now,
      // before a later run can accept a newer one.
      if (result && !this.isConnected && isOnMySky(result)) store.acceptPreview(result);
      return result;
    });
    // Switching feeds or leaving the page has already reset the run.
    if (this.activeRun !== run) {
      this.#drainBaselineSyncQueue();
      return;
    }
    this.activeRun = null;
    const stale = revision !== this.settingsRevision;
    if (!stale && accepted) {
      this.unshownChanges.clear();
      this.unshownSourcing.clear();
      this.previewNeeded = false;
      this.#commitMovement(store);
      await this.#moveTo(store, accepted);
      return;
    }
    if (!stale) {
      // The list on screen is one MySky accepted, whatever happened after it.
      this.#commitMovement(store, { keepError: true });
      void store.fillInDetails();
      this.#endUpdate();
    }
    this.previewPhase = this.movement ? "reordering" : this.settledPhase;
    this.#drainBaselineSyncQueue();
    if (!stale) return;
    this.runOwed ||= forced;
    if (!this.#isPreviewDue()) this.#endLoadingUnlessMoving();
    // With a pause pending, its timer starts the next run instead.
    if (this.pauseTimer === null) void this.#previewChanges();
  }

  // The requests of one run. Gives the accepted preview, or null.
  async #requestPreview(
    root: RootStore,
    store: SettingsPreviewStore,
    feedName: AlgorithmId,
    isStale: () => boolean,
  ): Promise<GeneratedSettingsPreview | null> {
    // A stale run's failure says nothing about the settings now in effect.
    const fail = (message: string): null => {
      if (!isStale()) this.previewRunError = message;
      return null;
    };
    const persistenceSucceeded = await root.preferencesStore
      .waitForPendingSaves(feedName)
      .catch(() => false);
    if (!persistenceSucceeded) {
      return fail("Settings could not be saved, so Preview was not updated.");
    }
    if (isStale()) return null;
    const patch = this.#settingsPatch(root.preferencesStore.valuesFor(feedName));
    const generateFailed = (): null => fail("Preview could not be generated. Please try again.");
    const syncFailed = (): null =>
      fail("Preview could not be synchronized with MySky. Please try again.");
    const generated = await store.preview(patch).catch(generateFailed);
    if (!generated || isStale()) return null;
    const accepted = await store.acceptGeneratedPreview(generated, patch).catch(syncFailed);
    const conflicted = store.acceptanceConflict;
    if (accepted || !conflicted || isStale()) return accepted;
    const synchronized = await root.preferencesStore
      .syncSnapshot(feedName, patch)
      .catch(() => false);
    if (isStale()) return null;
    if (!synchronized) {
      store.markPreviewSyncFailure();
      return null;
    }
    const regenerated = await store.preview(patch).catch(generateFailed);
    if (!regenerated || isStale()) return null;
    const retried = await store.acceptGeneratedPreview(regenerated, patch).catch(syncFailed);
    if (!retried && store.acceptanceConflict && !isStale()) store.markPreviewSyncFailure();
    return retried;
  }

  // Ends a movement still going: the store takes its list, which puts the
  // posts in their final order.
  #commitMovement(store: SettingsPreviewStore, options?: { keepError: boolean }): void {
    const movement = this.movement;
    if (!movement) return;
    this.movement = null;
    this.previewAnimationOperation++;
    this.settledPhase = "complete";
    if (options) store.acceptPreview(movement, options);
    else store.acceptPreview(movement);
  }

  // Moves the posts to an accepted list, then gives it to the store. Not part
  // of the run: the next one can fetch while the posts are still moving.
  async #moveTo(store: SettingsPreviewStore, next: GeneratedSettingsPreview): Promise<void> {
    const operation = ++this.previewAnimationOperation;
    const isSuperseded = (): boolean => operation !== this.previewAnimationOperation;
    this.movement = next;
    const feed = this.renderRoot.querySelector<SettingsFeedPreview>("settings-feed-preview");
    try {
      this.previewPhase = "reordering";
      await this.updateComplete;
      // The list may just have taken a committed movement: let it render first.
      await feed?.updateComplete;
      if (isSuperseded()) return;
      // The posts start moving now, unless a newer change still waits.
      if (!this.#isUpdateWaiting()) this.#endLoading();
      // Behind an open Why screen nobody would see the posts move.
      if (feed && this.whyUri === null) {
        await feed.animateTo(next.items, [...store.displayedItems]);
      }
      if (isSuperseded()) return;
      this.#landMovement(store, next);
    } catch {
      if (isSuperseded()) return;
      this.movement = null;
      if (!this.#isUpdateWaiting()) this.#endUpdate();
      if (this.activeRun === null) this.previewRunError = REORDER_FAILED;
      this.previewPhase = this.activeRun === null ? this.settledPhase : "generating";
    } finally {
      this.#drainBaselineSyncQueue();
    }
  }

  // The store takes the list the posts were moving to, and the page settles.
  #landMovement(store: SettingsPreviewStore, next: GeneratedSettingsPreview): void {
    this.movement = null;
    store.acceptPreview(next);
    this.settledPhase = "complete";
    // With a newer run under way, its movement must not be cut short by
    // details arriving for this list.
    if (this.activeRun === null) void store.fillInDetails();
    this.previewPhase = this.activeRun === null ? "complete" : "generating";
    // A newer change still waiting keeps the message, with no result in between.
    if (this.#isUpdateWaiting()) return;
    this.buildingShown = false;
    this.announceResult = true;
  }

  // Cuts a movement short: the posts take their final order at once.
  #finishMovement(store: SettingsPreviewStore): void {
    const next = this.movement;
    if (!next) return;
    this.previewAnimationOperation++;
    if (!this.#isUpdateWaiting()) this.#endLoading();
    this.#landMovement(store, next);
    this.#drainBaselineSyncQueue();
  }

  async #refreshCurrentFeed(): Promise<BaselineRefreshOutcome> {
    const store = getSettingsPreviewStore();
    if (!store) {
      return { status: "deferred" };
    }

    const feedName = this.selectedAlgorithm;
    const outcome = await store.refreshBaselineIfNew(feedName);
    if (!this.isConnected || feedName !== this.selectedAlgorithm) return outcome;

    if (outcome.status === "updated") {
      await this.updateComplete;
      this.renderRoot
        .querySelector<SettingsFeedPreview>("settings-feed-preview")
        ?.settleAsOrigin(store.baselineItems);
    }
    return outcome;
  }

  async #activateSelectedFeed(feedName: AlgorithmId): Promise<void> {
    const store = getSettingsPreviewStore();
    if (!store) return;
    await store.activateFeed(feedName);
    if (!this.isConnected || this.selectedAlgorithm !== feedName) return;
    this.#drainBaselineSyncQueue();
  }

  #scheduleBaselineSync(): void {
    if (this.baselineSyncTimer || !this.isConnected || document.visibilityState === "hidden") {
      return;
    }
    this.baselineSyncTimer = setTimeout(() => {
      this.baselineSyncTimer = null;
      void this.#requestBaselineSync();
    }, 0);
  }

  async #requestBaselineSync(): Promise<void> {
    if (!this.isConnected || document.visibilityState === "hidden") return;
    const store = getSettingsPreviewStore();
    if (!store) return;
    if (store.isLoadingBaseline || this.#isPreviewBusy(store)) {
      this.baselineSyncPending = true;
      return;
    }
    if (this.baselineSyncPromise) {
      this.baselineSyncPending = true;
      await this.baselineSyncPromise;
      return;
    }

    this.baselineSyncPending = false;
    const sync = this.#refreshCurrentFeed().then(() => undefined);
    this.baselineSyncPromise = sync;
    try {
      await sync;
    } finally {
      if (this.baselineSyncPromise === sync) this.baselineSyncPromise = null;
      this.#drainBaselineSyncQueue();
    }
  }

  #drainBaselineSyncQueue(): void {
    if (!this.baselineSyncPending) return;
    const store = getSettingsPreviewStore();
    if (
      !store ||
      store.isLoadingBaseline ||
      this.#isPreviewBusy(store) ||
      this.baselineSyncPromise
    ) {
      return;
    }
    this.baselineSyncPending = false;
    this.#scheduleBaselineSync();
  }

  #cancelScheduledBaselineSync(): void {
    if (this.baselineSyncTimer) clearTimeout(this.baselineSyncTimer);
    this.baselineSyncTimer = null;
  }

  // "Why? ›" on a preview post: the Why screen for that post, from the top,
  // with focus on its back button. The post list stays mounted underneath.
  // "Open in Bluesky" sends no analytics: preview posts send none today.
  async #openWhy(uri: string): Promise<void> {
    const store = getSettingsPreviewStore();
    if (!store) return;
    this.#finishMovement(store);
    if (!store.displayedItems.some((item) => item.atUri === uri)) return;
    this.whyUri = uri;
    await this.updateComplete;
    const layer = this.renderRoot.querySelector<HTMLElement>(".why-layer");
    if (layer) layer.scrollTop = 0;
    await this.renderRoot.querySelector("why-this-post")?.focusBack();
  }

  // Back: close, then focus the same post's "Why? ›" without scrolling.
  async #closeWhy(): Promise<void> {
    const uri = this.whyUri;
    if (uri === null) return;
    this.whyUri = null;
    await this.updateComplete;
    await this.#focusWhyButton(uri);
  }

  async #focusWhyButton(uri: string | null): Promise<void> {
    await this.updateComplete;
    const feed = this.renderRoot.querySelector<SettingsFeedPreview>("settings-feed-preview");
    // The list may have changed along with the page: let it render first.
    await feed?.updateComplete;
    feed?.focusWhyButton(uri);
  }

  // "Your setting ›" from the Why screen. On desktop the screen stays open and
  // the control on the left gets focus; on phones the screen closes first, so
  // the sheet under it can take focus. The sliders are not in the page while the Variety or Sources
  // view is open, so those close first.
  async #showTuneControl(control: TuneControl): Promise<void> {
    if (!this.desktopLayoutQuery?.matches) this.whyUri = null;
    if (control === "author" || control === "topic") {
      this.sourcesViewOpen = false;
    } else {
      this.varietyViewOpen = false;
      this.sourcesViewOpen = false;
    }
    await this.updateComplete;
    await this.#focusTuneControl(control);
  }

  #isPreviewBusy(store = getSettingsPreviewStore()): boolean {
    return (
      Boolean(store?.isGenerating) ||
      Boolean(store?.isRetryingBlockCheck) ||
      this.previewPhase === "generating" ||
      this.previewPhase === "reordering"
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "settings-page": SettingsPage;
  }
}
