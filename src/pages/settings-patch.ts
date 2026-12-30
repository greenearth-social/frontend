import type { FeedPreferences, Preferences, PresetKey } from "../services/types";
import type { FeedControlName } from "../services/analytics/types";
import { PROPERTY_CONTROLS, type SourceWeightChangeOrigin } from "../models/feed-preferences";

export interface SettingsHistoryEntry {
  id: number;
  before: FeedPreferences;
  after: FeedPreferences;
  presetBefore: PresetKey | null;
  presetAfter: PresetKey | null;
  mode: "undo" | "redo";
}

// The same origin on every control a save carries.
export function originsFor(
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

export function clonePatch(patch: FeedPreferences): FeedPreferences {
  return {
    ...patch,
    ...(patch.sourceWeights ? { sourceWeights: { ...patch.sourceWeights } } : {}),
  };
}

// Whether two patches differ in the sources or the time window.
export function changesSourcing(before: FeedPreferences, after: FeedPreferences): boolean {
  return (
    before.freshness !== after.freshness ||
    JSON.stringify(before.sourceWeights) !== JSON.stringify(after.sourceWeights)
  );
}
