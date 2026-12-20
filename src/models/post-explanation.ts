import type { AlgorithmId } from "../constants/algorithms";
import { generatorPresentation } from "../components/generator-presentation";
import type { SourceWeights } from "../services/types";
import type { TuneControl } from "../utils/app-route";
import { DEFAULT_SOURCE_WEIGHTS } from "../stores/preferences-store";
import {
  recordedRankScore,
  type FeedItemView,
  type GeneratorDiagnostic,
} from "./feed-debug-snapshot";

// What each step of "Why am I seeing this post?" did to one post, worked out
// from the data recorded with the load. Pure: no store, no DOM.

export type Effect = "raised" | "lowered" | "hidden" | "none";

/** The Tune control a step links to. */
export type SettingControl = TuneControl;

export const ENGAGING_RANKER_NAMES: ReadonlySet<string> = new Set([
  "heavy_ranker",
  "heavy_ranker_empty_history",
]);
export const CONSTRUCTIVE_RANKER_NAME = "perspective";

// Thresholds. Each is the first value that counts as a change.
/** Source: share in this load ÷ default share. */
export const SOURCE_RAISED_RATIO = 1.1;
export const SOURCE_LOWERED_RATIO = 0.9;
/** Tone: blended score minus the plain average of Engaging and Constructive. */
export const TONE_EFFECT_DELTA = 0.03;
/** Politics: the multiplier applied to the post's score. */
export const POLITICS_RAISED_MULTIPLIER = 1.15;
export const POLITICS_LOWERED_MULTIPLIER = 0.85;
/** Variety: the smallest penalty that shows as 0.01. */
export const VARIETY_MIN_PENALTY = 0.005;

const EPSILON = 1e-9;
const atLeast = (value: number, threshold: number): boolean => value >= threshold - EPSILON;
const atMost = (value: number, threshold: number): boolean => value <= threshold + EPSILON;

// No other file maps a generator name to a source weight; labels live in
// generator-presentation.ts. Generators without a key (post_similarity,
// random_posts) are not one of the four sources plus Prompt, so they have no
// effect to explain.
export const GENERATOR_WEIGHT_KEYS: Readonly<Record<string, keyof SourceWeights>> = {
  followed_users: "following",
  network_likes: "networkLikes",
  two_tower: "authorsTopics",
  two_tower_empty_history: "authorsTopics",
  popularity: "popular",
  llm_query_vector: "llm",
};

const SOURCE_ORDER = [
  "followed_users",
  "network_likes",
  "two_tower",
  "two_tower_empty_history",
  "popularity",
  "llm_query_vector",
  "post_similarity",
  "random_posts",
];

const SOURCE_SENTENCES: Readonly<Record<string, string>> = {
  followed_users: "This post is from an account you follow.",
  network_likes: "This post was liked by people you follow.",
  two_tower: "This post is from an author or topic you’ve liked before.",
  two_tower_empty_history: "This post is from an author or topic you’ve liked before.",
  popularity: "This post is trending across Bluesky.",
  llm_query_vector: "This post matches your prompt.",
  post_similarity: "This post is similar to other posts MySky found.",
  random_posts: "This post was picked at random.",
};

export const SOURCE_RAISED_NOTE =
  "More of your feed’s posts come from this source than with the default settings.";
export const SOURCE_LOWERED_NOTE =
  "Fewer of your feed’s posts come from this source than with the default settings.";
export const SOURCE_TURNED_ON_NOTE =
  "This source is off by default; your settings turned it on.";

export interface SourceStep {
  effect: Effect;
  /** Generator name the sentence is about, or null when none was recorded. */
  primary: string | null;
  text: string;
  /** Why the effect is what it is; null when there is no effect. */
  note: string | null;
  /** Labels of the other generators that found the post. */
  alsoFoundBy: string[];
  controls: SettingControl[];
}

export interface ToneMeter {
  /** The ranker's score, as recorded. */
  score: number;
  /** Fill of the meter, 0–100. */
  percent: number;
  level: string;
}

export interface ToneStep {
  effect: Effect;
  engaging: ToneMeter | null;
  constructive: ToneMeter | null;
  controls: SettingControl[];
}

export interface PoliticsStep {
  effect: Effect;
  /** "Not political" … "Very political", or null when the post wasn't rated. */
  level: string | null;
  /** Fill of the politics meter, 4–100 (as in the prototype); null when not rated. */
  percent: number | null;
  text: string;
  controls: SettingControl[];
}

export interface VarietyStep {
  effect: Effect;
  text: string;
  controls: SettingControl[];
}

export interface PostExplanation {
  /** False on Random, which isn't ranked. */
  showMatchScore: boolean;
  /** 0–100, or null when the post or the load has no usable score. */
  matchScore: number | null;
  source: SourceStep;
  /** Null on Random, which has no ranking steps. */
  tone: ToneStep | null;
  politics: PoliticsStep | null;
  variety: VarietyStep | null;
}

export interface ExplainContext {
  algorithmId: AlgorithmId | null;
  /** The highest recorded rank score among all items in the same load. */
  topRankScore: number | null;
  generatorDiagnostics: readonly GeneratorDiagnostic[];
  /** Whether the feed has a Politics control (`supportsControl`). */
  supportsPolitics: boolean;
}

/** Meter words: Very low, Low, Medium, High, Very high. */
export function engagementLevel(score: number): string {
  const clamped = Math.min(1, Math.max(0, score));
  if (clamped < 0.2) return "Very low";
  if (clamped < 0.4) return "Low";
  if (clamped < 0.6) return "Medium";
  if (clamped < 0.8) return "High";
  return "Very high";
}

/** Politics words, from the post's politics classification score. */
export function politicalLevel(topicScore: number): string {
  if (topicScore < 0.2) return "Not political";
  if (topicScore < 0.5) return "Touches on politics";
  if (topicScore < 0.8) return "Political";
  return "Very political";
}

/** Politics meter fill: the topic score as a percent, never below 4 so the bar stays visible. */
export function politicsMeterPercent(topicScore: number): number {
  return Math.min(100, Math.max(4, Math.round(topicScore * 100)));
}

/**
 * The generator a post is named for: the first of its generators in the fixed
 * source order (the one the Source step and the mix card use), or null.
 */
export function primaryGeneratorName(generators: readonly { name: string }[]): string | null {
  return sortBySourceOrder(generators)[0]?.name ?? null;
}

/**
 * The one source-ranking rule: a copy of the generators in the fixed source
 * order (ties and unknown names keep their order). The Source step, the card's
 * Source box and the mix card all go through it.
 */
export function sortBySourceOrder<T extends { name: string }>(generators: readonly T[]): T[] {
  const rank = (name: string): number => {
    const index = SOURCE_ORDER.indexOf(name);
    return index === -1 ? SOURCE_ORDER.length : index;
  };
  return [...generators].sort((a, b) => rank(a.name) - rank(b.name));
}

/** 0–100 against the strongest post in the same load; null when unscored. */
export function matchScore(
  item: Pick<FeedItemView, "rankScore" | "politicsAdjustment" | "modelScores">,
  topRankScore: number | null,
): number | null {
  const score = recordedRankScore(item);
  if (score === null || topRankScore === null || topRankScore <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((100 * score) / topRankScore)));
}

function sourceStep(
  item: FeedItemView,
  context: ExplainContext,
): SourceStep {
  const found = sortBySourceOrder(item.generators);
  const first = found[0];
  const controls: SettingControl[] = context.algorithmId === "your-feed" ? ["source"] : [];
  if (!first) {
    return {
      effect: "none",
      primary: null,
      text: "No source was recorded for this post.",
      note: null,
      alsoFoundBy: [],
      controls,
    };
  }

  const labels: string[] = [];
  for (const generator of found.slice(1)) {
    const label = generatorPresentation(generator.name).label;
    if (label !== generatorPresentation(first.name).label && !labels.includes(label)) {
      labels.push(label);
    }
  }

  const { effect, note } =
    context.algorithmId === "your-feed"
      ? sourceEffect(found.map((generator) => generator.name), context.generatorDiagnostics)
      : { effect: "none" as const, note: null };

  return {
    effect,
    primary: first.name,
    text: SOURCE_SENTENCES[first.name] ?? `This post was found by ${first.name}.`,
    note,
    alsoFoundBy: labels,
    controls,
  };
}

function sourceEffect(
  generatorNames: readonly string[],
  diagnostics: readonly GeneratorDiagnostic[],
): { effect: Effect; note: string | null } {
  // Only generators with a weight key count, the same set the default total
  // covers; an extra one (post_similarity) must not shrink every share.
  const totalLoadWeight = diagnostics
    .filter((d) => GENERATOR_WEIGHT_KEYS[d.name] !== undefined)
    .reduce((sum, d) => sum + Math.max(0, d.weight), 0);
  if (totalLoadWeight <= 0) return { effect: "none", note: null };
  const { following, networkLikes, authorsTopics, popular, llm } = DEFAULT_SOURCE_WEIGHTS;
  const totalDefault = following + networkLikes + authorsTopics + popular + llm;

  let best: { effect: Effect; ratio: number; note: string | null } | null = null;
  const seen = new Set<keyof SourceWeights>();
  for (const name of generatorNames) {
    const key = GENERATOR_WEIGHT_KEYS[name];
    if (key === undefined || seen.has(key)) continue;
    seen.add(key);

    // Two generator names can share one key (two_tower and its empty-history
    // twin), so add up every diagnostic that maps to it.
    const loadWeight = diagnostics
      .filter((d) => GENERATOR_WEIGHT_KEYS[d.name] === key)
      .reduce((sum, d) => sum + Math.max(0, d.weight), 0);
    const loadShare = loadWeight / totalLoadWeight;
    const defaultShare = DEFAULT_SOURCE_WEIGHTS[key] / totalDefault;

    let candidate: { effect: Effect; ratio: number; note: string | null };
    if (defaultShare <= 0) {
      candidate =
        loadShare > 0
          ? { effect: "raised", ratio: Number.POSITIVE_INFINITY, note: SOURCE_TURNED_ON_NOTE }
          : { effect: "none", ratio: 1, note: null };
    } else {
      const ratio = loadShare / defaultShare;
      candidate = atLeast(ratio, SOURCE_RAISED_RATIO)
        ? { effect: "raised", ratio, note: SOURCE_RAISED_NOTE }
        : atMost(ratio, SOURCE_LOWERED_RATIO)
          ? { effect: "lowered", ratio, note: SOURCE_LOWERED_NOTE }
          : { effect: "none", ratio, note: null };
    }
    if (best === null || candidate.ratio > best.ratio) best = candidate;
  }
  return best ? { effect: best.effect, note: best.note } : { effect: "none", note: null };
}

function toneMeter(score: number): ToneMeter {
  return {
    score,
    percent: Math.min(100, Math.max(0, score * 100)),
    level: engagementLevel(score),
  };
}

function toneStep(item: FeedItemView): ToneStep {
  const engaging = item.modelScores.find((m) => ENGAGING_RANKER_NAMES.has(m.name));
  const constructive = item.modelScores.find((m) => m.name === CONSTRUCTIVE_RANKER_NAME);
  const step: ToneStep = {
    effect: "none",
    engaging: engaging ? toneMeter(engaging.score) : null,
    constructive: constructive ? toneMeter(constructive.score) : null,
    controls: ["tone"],
  };
  if (!engaging || !constructive) return step;

  const totalWeight = engaging.weight + constructive.weight;
  if (totalWeight <= 0) return step;
  const blended = (engaging.weight * engaging.score + constructive.weight * constructive.score) / totalWeight;
  const neutral = (engaging.score + constructive.score) / 2;
  const delta = blended - neutral;
  if (atLeast(delta, TONE_EFFECT_DELTA)) step.effect = "raised";
  else if (atMost(delta, -TONE_EFFECT_DELTA)) step.effect = "lowered";
  return step;
}

function politicsStep(item: FeedItemView, context: ExplainContext): PoliticsStep {
  const controls: SettingControl[] = context.supportsPolitics ? ["politics"] : [];
  const adjustment = item.politicsAdjustment;
  if (!adjustment) {
    return {
      effect: "none",
      level: null,
      percent: null,
      text: "Politics didn’t change this post’s score.",
      controls,
    };
  }

  const level = adjustment.topicScore === null ? null : politicalLevel(adjustment.topicScore);
  const percent =
    adjustment.topicScore === null ? null : politicsMeterPercent(adjustment.topicScore);
  // A post that was shown can't have been hidden by Politics, so a multiplier
  // near 0 reads as Lowered.
  const effect: Effect = atLeast(adjustment.scoreMultiplier, POLITICS_RAISED_MULTIPLIER)
    ? "raised"
    : atMost(adjustment.scoreMultiplier, POLITICS_LOWERED_MULTIPLIER)
      ? "lowered"
      : "none";
  return {
    effect,
    level,
    percent,
    text: level === null ? "This post wasn’t rated for politics." : `This post is rated “${level}”.`,
    controls,
  };
}

function varietyStep(item: FeedItemView): VarietyStep {
  const controls: SettingControl[] = ["author", "topic"];
  const diversification = item.diversification;
  if (!diversification) {
    return { effect: "none", text: "No variety adjustment was recorded.", controls };
  }

  const { authorPenalty, contentPenalty } = diversification;
  if (!atLeast(authorPenalty + contentPenalty, VARIETY_MIN_PENALTY)) {
    return {
      effect: "none",
      text: "Variety didn’t change this post’s place.",
      controls,
    };
  }

  // Name every penalty big enough to show. If each is under the minimum and
  // only their sum counts, name the larger one.
  let sameAuthor = atLeast(authorPenalty, VARIETY_MIN_PENALTY);
  let sameTopic = atLeast(contentPenalty, VARIETY_MIN_PENALTY);
  if (!sameAuthor && !sameTopic) {
    if (authorPenalty >= contentPenalty) sameAuthor = true;
    else sameTopic = true;
  }
  const cause =
    sameAuthor && sameTopic
      ? "by the same person and on the same topic as posts higher up"
      : sameAuthor
        ? "by the same person as a post higher up"
        : "on the same topic as a post higher up";
  return { effect: "lowered", text: `This post is ${cause}, so it ranks lower.`, controls };
}

export function explainPost(item: FeedItemView, context: ExplainContext): PostExplanation {
  const source = sourceStep(item, context);
  if (context.algorithmId === "random") {
    return {
      showMatchScore: false,
      matchScore: null,
      source,
      tone: null,
      politics: null,
      variety: null,
    };
  }
  return {
    showMatchScore: true,
    matchScore: matchScore(item, context.topRankScore),
    source,
    tone: toneStep(item),
    politics: politicsStep(item, context),
    variety: varietyStep(item),
  };
}
