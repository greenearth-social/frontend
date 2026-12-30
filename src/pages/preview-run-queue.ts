import type {
  GeneratedSettingsPreview,
  SettingsPreviewStore,
} from "../stores/settings-preview-store";

// Preview requests go out one run at a time. Kept per store, not per page, so
// a run waits for one that an earlier visit to Settings left behind.
const runQueues = new WeakMap<SettingsPreviewStore, Promise<unknown>>();

export function inTurn<T>(store: SettingsPreviewStore, task: () => Promise<T>): Promise<T> {
  const turn = (runQueues.get(store) ?? Promise.resolve()).then(task);
  runQueues.set(
    store,
    turn.catch(() => undefined),
  );
  return turn;
}

// False for a preview whose block check was unavailable: it is shown, but
// MySky was never asked to accept it.
export function isOnMySky(preview: GeneratedSettingsPreview): boolean {
  const { filteringCounts } = preview as Partial<GeneratedSettingsPreview>;
  return !filteringCounts?.blockCheckUnavailableCount;
}
