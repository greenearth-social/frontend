import { isAlgorithmId, toPanelFeed, type AlgorithmId } from "../constants/algorithms";
import { isPresetKey, type PresetKey } from "../services/types";

export type AppPage = "feed" | "settings" | "feedback";

export interface FeedScopedRoute {
  page: AppPage;
  feedName: AlgorithmId;
  path: string;
}

interface ParsedRoute {
  page: AppPage;
  feedName: AlgorithmId | null;
}

const APP_PAGE_SET = new Set<AppPage>(["feed", "settings", "feedback"]);

export function feedScopedPath(page: AppPage, feedName: AlgorithmId): string {
  return `/${page}/${feedName}`;
}

/** The Tune controls a "Your setting ›" link can open. */
export const TUNE_CONTROLS = ["source", "tone", "politics", "author", "topic"] as const;
export type TuneControl = (typeof TUNE_CONTROLS)[number];

export function isTuneControl(value: string | null | undefined): value is TuneControl {
  return TUNE_CONTROLS.some((control) => control === value);
}

/** The "Why am I seeing this post?" screen for one post, on the feed page. */
export function whyPath(feedName: AlgorithmId, atUri: string): string {
  return `${feedScopedPath("feed", feedName)}?why=${encodeURIComponent(atUri)}`;
}

/** Tune, opened at one control. */
export function tunePath(feedName: AlgorithmId, control: TuneControl): string {
  return `${feedScopedPath("settings", feedName)}?tune=${control}`;
}

/** The query part of a hash route (with or without the leading "#"). */
export function parseRouteQuery(hash: string): URLSearchParams {
  const queryStart = hash.indexOf("?");
  return new URLSearchParams(queryStart === -1 ? "" : hash.slice(queryStart + 1));
}

/** The post a `?why=` query names, or null. */
export function whyUriFromQuery(query: URLSearchParams): string | null {
  const uri = query.get("why");
  return uri ? uri : null;
}

/** The control a `?tune=` query names; anything unknown is ignored. */
export function tuneControlFromQuery(query: URLSearchParams): TuneControl | null {
  const control = query.get("tune");
  return isTuneControl(control) ? control : null;
}

/** Tune on Your Feed with a preset applied on arrival (the welcome post links). */
export function presetPath(key: PresetKey): string {
  return `${feedScopedPath("settings", "your-feed")}?preset=${key}`;
}

/** The preset a `?preset=` query names; anything unknown is ignored. */
export function presetKeyFromQuery(query: URLSearchParams): PresetKey | null {
  const key = query.get("preset");
  return isPresetKey(key) ? key : null;
}

/**
 * The query a route keeps when the app rewrites it (sign-in return, path
 * normalization): a valid `?preset=` on a settings route, so a preset link
 * still applies after sign-in. Everything else is dropped.
 */
export function keptRouteQuery(page: AppPage, query: URLSearchParams): string {
  const preset = page === "settings" ? presetKeyFromQuery(query) : null;
  return preset ? `?preset=${preset}` : "";
}

export function parseKnownRoute(path: string): ParsedRoute | null {
  if (path === "/controls" || path === "/how-it-works") {
    return { page: "settings", feedName: null };
  }

  const segments = path.split("/").filter(Boolean);
  const page = segments[0];
  if (!APP_PAGE_SET.has(page as AppPage)) return null;
  if (segments.length === 1) {
    return { page: page as AppPage, feedName: null };
  }
  if (segments.length !== 2) return null;

  return {
    page: page as AppPage,
    feedName: isAlgorithmId(segments[1]) ? segments[1] : "your-feed",
  };
}

export function resolveFeedScopedRoute(
  path: string,
  rememberedFeed: AlgorithmId | null,
): FeedScopedRoute | null {
  const parsed = parseKnownRoute(path);
  if (!parsed) return null;
  const feedName = toPanelFeed(parsed.feedName ?? rememberedFeed ?? "your-feed");
  return {
    page: parsed.page,
    feedName,
    path: feedScopedPath(parsed.page, feedName),
  };
}
