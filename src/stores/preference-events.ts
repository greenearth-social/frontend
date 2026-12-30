import { FRESHNESS_PRESETS } from "../constants/preferences";
import { CONTROL_PROPERTIES, type SourceWeightChangeOrigin } from "../models/feed-preferences";
import type { FeedControlEventProperties, FeedControlName } from "../services/analytics/types";
import type { Preferences, PresetKey } from "../services/types";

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

export function controlEventProperties(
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
