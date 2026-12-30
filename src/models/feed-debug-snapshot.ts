import type { GeneratorView } from "./generator-view";
import type { ModelScoreView } from "./model-score-view";
import type { DiversificationView } from "./diversification-view";

export interface FeedSummary {
  requestId: string;
  generatedAt: string;
  feedName: string;
  apiReleaseSha: string | null;
  generatorDiagnostics: GeneratorDiagnostic[];
}

export interface GeneratorDiagnostic {
  name: string;
  weight: number;
  requestedCount: number;
  returnedCount: number;
  contributedCount: number;
  status: string;
  reason: string | null;
  mode: string;
}

export interface FeedListResponse {
  feeds: FeedSummary[] | null | undefined;
}

export interface ApiAuthorView {
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface ApiMediaView {
  imageUrls: string[];
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  linkCardUrl: string | null;
  linkCardTitle: string | null;
  linkCardDescription: string | null;
  labels: string[];
}

export interface ApiEngagementView {
  replyCount: number;
  repostCount: number;
  likeCount: number;
}

export interface PoliticsAdjustmentView {
  setting: number;
  topicScore: number | null;
  scoreMultiplier: number;
  scoreBefore: number;
  scoreAfter: number;
}

export interface ApiFeedItem {
  atUri: string;
  rank: number | null;
  rankScore: number | null;
  afterRankPosition: number | null;
  author: ApiAuthorView;
  createdAt: string | null;
  content: string | null;
  generators: GeneratorView[];
  modelScores: ModelScoreView[];
  politicsAdjustment?: PoliticsAdjustmentView | null;
  diversification: DiversificationView | null;
  media: ApiMediaView | null;
  engagement: ApiEngagementView | null;
  postUrl: string | null;
  isPartial?: boolean;
}

export interface FeedDetailResponse {
  requestId: string;
  generatedAt: string;
  apiReleaseSha: string | null;
  items: ApiFeedItem[] | null | undefined;
  filteringCounts: FilteringCounts;
  generatorDiagnostics?: GeneratorDiagnostic[];
}

export interface FilteringCounts {
  storedItemCount: number;
  displayedItemCount: number;
  publiclyFilteredCount: number;
  blockedItemCount?: number;
  blockCheckUnavailableCount?: number;
  unavailableCount: number;
  partialItemCount?: number;
}

export interface FeedItemView {
  atUri: string;
  postUrl: string | null;
  finalPosition: number;
  author: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  content: string;
  mediaLabels: string[];
  imageUrls: string[];
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  linkCard: {
    url: string;
    title: string;
    description: string;
    imageUrl: string;
  } | null;
  generators: GeneratorView[];
  rankPosition: number | null;
  rankScore: number | null;
  afterRankPosition: number | null;
  modelScores: ModelScoreView[];
  politicsAdjustment?: PoliticsAdjustmentView | null;
  diversification: DiversificationView | null;
  replyCount: number;
  repostCount: number;
  likeCount: number;
  isPartial?: boolean;
}

export function weightedRankScore(modelScores: ModelScoreView[]): number | null {
  const totalWeight = modelScores.reduce((sum, s) => sum + s.weight, 0);
  if (totalWeight <= 0) return null;
  return modelScores.reduce((sum, s) => sum + s.score * s.weight, 0) / totalWeight;
}

/** The rank score recorded for an item, falling back for older snapshots. */
export function recordedRankScore(
  item: Pick<FeedItemView, "rankScore" | "politicsAdjustment" | "modelScores">,
): number | null {
  return (
    item.rankScore ?? item.politicsAdjustment?.scoreAfter ?? weightedRankScore(item.modelScores)
  );
}

/** The newest load of one feed. On equal times, the first in the list. */
export function latestFeedSummary(
  feeds: readonly FeedSummary[],
  feedName: string,
): FeedSummary | undefined {
  return feeds
    .filter((feed) => feed.feedName === feedName)
    .reduce<FeedSummary | undefined>(
      (best, feed) => (!best || feed.generatedAt > best.generatedAt ? feed : best),
      undefined,
    );
}

/** The highest recorded rank score among `items`, or null when none has one. */
export function topRecordedRankScore(
  items: readonly Pick<FeedItemView, "rankScore" | "politicsAdjustment" | "modelScores">[],
): number | null {
  let top: number | null = null;
  for (const item of items) {
    const score = recordedRankScore(item);
    if (score !== null && (top === null || score > top)) top = score;
  }
  return top;
}

export function transformFeedItems(apiItems: ApiFeedItem[] | null | undefined): FeedItemView[] {
  return (apiItems ?? []).map((item, index) => ({
    atUri: item.atUri,
    postUrl: item.postUrl,
    finalPosition: index + 1,
    author: item.author.handle ? `@${item.author.handle}` : "unknown author",
    displayName: item.author.displayName ?? "",
    avatarUrl: item.author.avatarUrl ?? null,
    createdAt: item.createdAt ?? "",
    content: item.content ?? "",
    mediaLabels: item.media?.labels ?? [],
    imageUrls: item.media?.imageUrls ?? [],
    videoUrl: item.media?.videoUrl ?? null,
    videoThumbnailUrl: item.media?.videoThumbnailUrl ?? null,
    linkCard: item.media?.linkCardUrl
      ? {
          url: item.media.linkCardUrl,
          title: item.media.linkCardTitle ?? "",
          description: item.media.linkCardDescription ?? "",
          // The api sends a link card's thumbnail as the post's only image.
          imageUrl: item.media.imageUrls[0] ?? "",
        }
      : null,
    generators: item.generators,
    rankPosition: item.rank ?? null,
    rankScore: item.rankScore ?? null,
    afterRankPosition: item.afterRankPosition ?? null,
    modelScores: item.modelScores,
    politicsAdjustment: item.politicsAdjustment ?? null,
    diversification: item.diversification,
    replyCount: item.engagement?.replyCount ?? 0,
    repostCount: item.engagement?.repostCount ?? 0,
    likeCount: item.engagement?.likeCount ?? 0,
    isPartial: item.isPartial ?? false,
  }));
}
