import type { RuntimeConfig } from "../../config/runtime-config";
import type { AnalyticsEventProperties, IAnalyticsService } from "./types";

export interface PostHogClient {
  capture(event: string, properties: Record<string, unknown>): unknown;
  identify(distinctId: string): void;
  reset(): void;
}

function currentAppRoute(): string {
  return window.location.hash.slice(1).split("?")[0] || "/feed";
}

export class NoopAnalyticsService implements IAnalyticsService {
  identify(_distinctId: string): void {}

  reset(): void {}

  capture<EventName extends keyof AnalyticsEventProperties>(
    _event: EventName,
    _properties: AnalyticsEventProperties[EventName],
  ): void {}
}

export class PostHogAnalyticsService implements IAnalyticsService {
  private identifiedId: string | null = null;

  constructor(
    private client: PostHogClient,
    private environment: string,
    private frontendReleaseSha: string | null,
    private allowed?: (uid: string) => Promise<boolean>,
  ) {}

  identify(distinctId: string): void {
    if (this.identifiedId === distinctId) return;
    this.identifiedId = distinctId;
    this.dispatch(() => {
      this.client.identify(distinctId);
    });
  }

  private deliveries = Promise.resolve();
  private generation = 0;

  private dispatch(send: () => void): void {
    const uid = this.identifiedId;
    const allowed = this.allowed;
    if (!allowed || !uid) {
      send();
      return;
    }
    const generation = this.generation;
    this.deliveries = this.deliveries
      .then(async () => {
        if ((await allowed(uid)) && generation === this.generation && this.identifiedId === uid)
          send();
      })
      .catch(() => undefined);
  }

  reset(): void {
    this.generation++;
    this.client.reset();
    this.identifiedId = null;
  }

  capture<EventName extends keyof AnalyticsEventProperties>(
    event: EventName,
    properties: AnalyticsEventProperties[EventName],
  ): void {
    const payload = {
      surface: "greenearth_web",
      environment: this.environment,
      frontend_release_sha: this.frontendReleaseSha,
      app_route: currentAppRoute(),
      schema_version: 1,
      ...properties,
    };
    this.dispatch(() => {
      this.client.capture(event, { ...payload });
    });
  }
}

export async function createAnalyticsService(
  config: RuntimeConfig,
  allowed?: (uid: string) => Promise<boolean>,
): Promise<IAnalyticsService> {
  if (config.environment !== "production" || config.posthog.mode !== "posthog") {
    return new NoopAnalyticsService();
  }

  try {
    const { default: posthog } = await import("posthog-js");
    posthog.init(config.posthog.projectKey, {
      api_host: config.posthog.host,
      autocapture: false,
      request_batching: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_heatmaps: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_feature_flags: true,
      person_profiles: "identified_only",
    });
    return new PostHogAnalyticsService(
      posthog,
      config.environment,
      config.frontendReleaseSha,
      allowed,
    );
  } catch (error) {
    console.error("Failed to initialize production analytics:", error);
    return new NoopAnalyticsService();
  }
}
