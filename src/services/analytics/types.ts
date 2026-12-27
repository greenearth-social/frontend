import type { AlgorithmId } from "../../constants/algorithms";
import type { PresetKey } from "../types";

export type FeedControlName =
  | "source_weights"
  | "freshness"
  | "politics"
  | "purpose"
  | "author_penalty"
  | "topic_penalty"
  | "llm_filter";

export type SignInFailureStage = "validation" | "initiation" | "callback";

export interface AnalyticsEventProperties {
  signInCompleted: {
    auth_method: "bluesky_oauth";
    return_route: string;
  };
  signInFailed: {
    failure_stage: SignInFailureStage;
    error_category:
      | "invalid_handle"
      | "request_failed"
      | "missing_redirect_url"
      | "missing_token"
      | "token_exchange_failed"
      | "access_denied"
      | "provider_error"
      | "callback_failed";
  };
  feedControlChanged: FeedControlEventProperties & FeedAnalyticsProperties;
  feedControlChangeFailed: FeedControlEventProperties &
    FeedAnalyticsProperties & {
      error_category: "preferences_request_failed";
    };
  /** A preset tile tap or a `?preset=` link, once its save has finished. */
  presetPicked: PresetPickEventProperties;
  presetPickFailed: PresetPickEventProperties & {
    error_category: "preferences_request_failed";
  };
  controlHelpOpened: FeedAnalyticsProperties & {
    control_name: FeedControlName;
  };
  settingsViewed: FeedAnalyticsProperties;
  howItWorksViewed: FeedAnalyticsProperties;
  promptFitted: FeedAnalyticsProperties & { prompt_role?: "cg" | "filter" };
  howItWorksComponentClicked: FeedAnalyticsProperties & {
    component_id: string;
    component_label: string;
    component_type: "source" | "signal" | "penalty" | "config";
  };
  postOpenedInBluesky: {
    item_uri: string;
    feed_name: string;
    final_position: number;
  };
  "survey sent": Record<string, string | number | boolean | null>;
}

export interface FeedAnalyticsProperties {
  feed_name: AlgorithmId;
  feed_label: string;
}

export type PresetPickEventProperties = FeedAnalyticsProperties & {
  preset: PresetKey;
  previous_preset: PresetKey | null;
  change_origin: "preset" | "preset_link";
  /** The values already matched the definition before the pick. */
  already_matching: boolean;
};

export interface FeedControlEventProperties {
  control_name: FeedControlName;
  change_origin?:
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
  /** The preset the save left selected (null: none). */
  preset?: PresetKey | null;
  /** The preset selected before the save (null: none). */
  previous_preset?: PresetKey | null;
  previous_value?: number;
  new_value?: number;
  previous_label?: string;
  new_label?: string;
  previous_following_weight?: number;
  new_following_weight?: number;
  previous_network_likes_weight?: number;
  new_network_likes_weight?: number;
  previous_authors_topics_weight?: number;
  new_authors_topics_weight?: number;
  previous_popular_weight?: number;
  new_popular_weight?: number;
  previous_llm_weight?: number;
  new_llm_weight?: number;
  previous_hours?: number;
  new_hours?: number;
  previous_engaging_weight?: number;
  new_engaging_weight?: number;
  previous_constructive_weight?: number;
  new_constructive_weight?: number;
}

export interface IAnalyticsService {
  identify(distinctId: string): void;
  reset(): void;
  capture<EventName extends keyof AnalyticsEventProperties>(
    event: EventName,
    properties: AnalyticsEventProperties[EventName],
  ): void;
}
