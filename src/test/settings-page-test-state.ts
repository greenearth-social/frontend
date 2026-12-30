import { vi } from "vitest";

// The root store that the settings page tests put in place of the real one, and
// what each test starts from. Every test file has its own copy of this module
// and its own `vi.mock("../main")`, whose factory imports `testState` from here.
// Do not import the page, a component or settings-page-test-helpers.ts here:
// they wait for "../main", which waits for this module, so the file would hang.
function createTestState() {
  const values = {
    sourceWeights: {
      following: 0.3,
      networkLikes: 0.2,
      authorsTopics: 0.25,
      popular: 0.25,
      llm: 0,
    },
    freshness: 5,
    politics: 0.5,
    purpose: 0.5,
    authorPenalty: 0.7,
    topicPenalty: 0.7,
  };
  return {
    values,
    capture: vi.fn(),
    rootStore: {
      preferencesStore: {
        hasLoaded: true,
        llmCgEnabled: true,
        llmPromptFitted: false,
        llmPrompt: null as { promptKey: string; prompt: string; createdAt: string } | null,
        isFittingLlmPrompt: false,
        isRemovingLlmPrompt: false,
        llmPromptFresh: false,
        llmPromptResetFresh: false,
        isRefreshingLlmPrompt: false,
        markLlmPromptResetApplied: vi.fn(),
        fitLlmPrompt: vi.fn(),
        markLlmPromptApplied: vi.fn(),
        valuesFor: vi.fn((_feedName: string) => values),
        supportsControl: vi.fn((_feedName: string, _control: string) => false),
        load: vi.fn().mockResolvedValue(undefined),
        savePatch: vi.fn(),
        presetsLoaded: false,
        presetsFor: vi.fn((_feedName: string): unknown[] => []),
        presetFor: vi.fn((feedName: string): string | null =>
          feedName === "your-feed" ? "balanced" : null,
        ),
        presetDefinition: vi.fn<(feedName: string, key: string) => unknown>(),
        syncSnapshot: vi.fn().mockResolvedValue(true),
        waitForPendingSaves: vi.fn().mockResolvedValue(true),
      },
      services: {
        analyticsService: { capture: vi.fn() },
      },
      settingsPreviewStore: {
        activateFeed: vi.fn().mockResolvedValue(undefined),
        refreshBaselineIfNew: vi.fn().mockResolvedValue({ status: "unchanged" }),
        preview: vi.fn().mockResolvedValue(null),
        acceptGeneratedPreview: vi.fn().mockResolvedValue(null),
        markPreviewSyncFailure: vi.fn(),
        abandonRun: vi.fn(),
        acceptPreview: vi.fn(),
        fillInDetails: vi.fn().mockResolvedValue(undefined),
        baselineItems: [] as { atUri: string }[],
        displayedItems: [] as { atUri: string }[],
        displayedGeneratorDiagnostics: [] as unknown[],
        displayedFilteringCounts: null as { blockCheckUnavailableCount?: number } | null,
        retryBlockCheck: vi.fn().mockResolvedValue(undefined),
        blockRetryError: null as string | null,
        blockCheckExpired: false,
        // Null when the opening feed never loaded.
        baselineGeneratedAt: null as string | null,
        isLoadingBaseline: false,
        isRefreshingBaseline: false,
        isGenerating: false,
        acceptanceConflict: false,
        error: null as string | null,
        warning: null as string | null,
        baselineRefreshError: null as string | null,
        lastPreviewRequestId: null as string | null,
      },
    },
  };
}

export const testState = createTestState();

const realMatchMedia = window.matchMedia;

// Known bug, frontend#200: not everything is reset. `waitForPendingSaves`,
// `presetsFor`, `presetFor`, `presetDefinition`, `presetsLoaded`,
// `isRemovingLlmPrompt`, `isRefreshingLlmPrompt`, `llmPromptResetFresh`,
// `markLlmPromptResetApplied` and `abandonRun` keep what an earlier test in the
// same file left, so a test that depends on one sets it first.
export function setUpSettingsPage(): void {
  document.body.replaceChildren();
  testState.values.sourceWeights = {
    following: 0.3,
    networkLikes: 0.2,
    authorsTopics: 0.25,
    popular: 0.25,
    llm: 0,
  };
  testState.values.freshness = 5;
  testState.values.politics = 0.5;
  testState.values.purpose = 0.5;
  testState.values.authorPenalty = 0.7;
  testState.values.topicPenalty = 0.7;
  testState.rootStore.preferencesStore.llmCgEnabled = true;
  testState.rootStore.preferencesStore.llmPromptFitted = false;
  testState.rootStore.preferencesStore.llmPrompt = null;
  testState.rootStore.preferencesStore.isFittingLlmPrompt = false;
  testState.rootStore.preferencesStore.llmPromptFresh = false;
  testState.rootStore.preferencesStore.fitLlmPrompt.mockReset();
  testState.rootStore.preferencesStore.markLlmPromptApplied.mockReset();
  testState.rootStore.preferencesStore.markLlmPromptApplied.mockImplementation(() => {
    testState.rootStore.preferencesStore.llmPromptFresh = false;
  });
  testState.rootStore.preferencesStore.valuesFor.mockReset();
  testState.rootStore.preferencesStore.valuesFor.mockReturnValue(testState.values);
  testState.rootStore.preferencesStore.supportsControl.mockReset();
  testState.rootStore.preferencesStore.supportsControl.mockImplementation((feedName, control) => {
    if (control === "source_weights") return feedName === "your-feed";
    if (control === "purpose" || control === "politics") return feedName !== "random";
    if (control === "author_penalty" || control === "topic_penalty") {
      return feedName !== "random";
    }
    return control === "freshness";
  });
  testState.rootStore.preferencesStore.savePatch.mockReset();
  testState.rootStore.preferencesStore.savePatch.mockImplementation(
    (_feedName: string, patch: Partial<typeof testState.values>) => {
      Object.assign(testState.values, patch, {
        sourceWeights: patch.sourceWeights
          ? { ...patch.sourceWeights }
          : testState.values.sourceWeights,
      });
      return Promise.resolve(true);
    },
  );
  testState.rootStore.preferencesStore.syncSnapshot.mockReset();
  testState.rootStore.preferencesStore.syncSnapshot.mockResolvedValue(true);
  testState.rootStore.preferencesStore.load.mockReset();
  testState.rootStore.preferencesStore.load.mockResolvedValue(undefined);
  testState.rootStore.preferencesStore.hasLoaded = true;
  testState.rootStore.services.analyticsService.capture.mockReset();
  testState.rootStore.settingsPreviewStore.activateFeed.mockReset();
  testState.rootStore.settingsPreviewStore.activateFeed.mockResolvedValue(undefined);
  testState.rootStore.settingsPreviewStore.refreshBaselineIfNew.mockReset();
  testState.rootStore.settingsPreviewStore.refreshBaselineIfNew.mockResolvedValue({
    status: "unchanged",
  });
  testState.rootStore.settingsPreviewStore.preview.mockReset();
  testState.rootStore.settingsPreviewStore.preview.mockResolvedValue(null);
  testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockReset();
  testState.rootStore.settingsPreviewStore.acceptGeneratedPreview.mockImplementation(
    (preview: unknown) => Promise.resolve(preview),
  );
  testState.rootStore.settingsPreviewStore.markPreviewSyncFailure.mockReset();
  testState.rootStore.settingsPreviewStore.acceptPreview.mockReset();
  testState.rootStore.settingsPreviewStore.acceptPreview.mockImplementation(
    (preview: { requestId?: string }) => {
      testState.rootStore.settingsPreviewStore.lastPreviewRequestId =
        preview.requestId ?? "generated-preview";
    },
  );
  testState.rootStore.settingsPreviewStore.fillInDetails.mockReset();
  testState.rootStore.settingsPreviewStore.fillInDetails.mockResolvedValue(undefined);
  testState.rootStore.settingsPreviewStore.isLoadingBaseline = false;
  testState.rootStore.settingsPreviewStore.isRefreshingBaseline = false;
  testState.rootStore.settingsPreviewStore.isGenerating = false;
  testState.rootStore.settingsPreviewStore.acceptanceConflict = false;
  testState.rootStore.settingsPreviewStore.error = null;
  testState.rootStore.settingsPreviewStore.warning = null;
  testState.rootStore.settingsPreviewStore.baselineRefreshError = null;
  testState.rootStore.settingsPreviewStore.lastPreviewRequestId = null;
  testState.rootStore.settingsPreviewStore.baselineItems = [];
  testState.rootStore.settingsPreviewStore.displayedItems = [];
  testState.rootStore.settingsPreviewStore.displayedGeneratorDiagnostics = [];
  testState.rootStore.settingsPreviewStore.displayedFilteringCounts = null;
  testState.rootStore.settingsPreviewStore.retryBlockCheck.mockReset();
  testState.rootStore.settingsPreviewStore.retryBlockCheck.mockResolvedValue(undefined);
  testState.rootStore.settingsPreviewStore.blockRetryError = null;
  testState.rootStore.settingsPreviewStore.blockCheckExpired = false;
  testState.rootStore.settingsPreviewStore.baselineGeneratedAt = "2026-09-29T10:00:00Z";
}

export function tearDownSettingsPage(): void {
  document.body.replaceChildren();
  window.matchMedia = realMatchMedia;
  vi.useRealTimers();
}
