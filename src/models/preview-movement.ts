import type { FeedItemView } from "./feed-debug-snapshot";

/** How many posts at the top of the whole slate the summary counts cover. */
export const TOP_POST_COUNT = 10;

type Ranked = Pick<FeedItemView, "atUri">;

export type PostMovement =
  | { kind: "up" | "down"; delta: number }
  | { kind: "new"; delta: null }
  | { kind: "none"; delta: 0 };

export interface TopMovement {
  /** In the baseline top 10 but not in the current top 10 (may still be listed lower). */
  left: number;
  /** In the current top 10, and further down in the baseline (including 11 and lower). */
  up: number;
  /** In the current top 10, and higher up in the baseline. */
  down: number;
  /** True when left, up and down are all 0. */
  same: boolean;
}

export interface PreviewMovement {
  /** One entry per current post, keyed by atUri, across the whole slate. */
  byUri: Map<string, PostMovement>;
  top: TopMovement;
}

function indexByUri(items: readonly Ranked[]): Map<string, number> {
  const indexes = new Map<string, number>();
  items.forEach((item, index) => {
    // A post listed twice keeps its first (highest) place.
    if (!indexes.has(item.atUri)) indexes.set(item.atUri, index);
  });
  return indexes;
}

/**
 * Compares the current preview with the baseline (the feed as it was when the
 * page opened). Positions are indexes in the whole slate, not in a page.
 * Posts are matched by atUri.
 */
export function previewMovement(
  baseline: readonly Ranked[],
  current: readonly Ranked[],
): PreviewMovement {
  const baselineIndex = indexByUri(baseline);
  const currentIndex = indexByUri(current);
  const byUri = new Map<string, PostMovement>();
  let up = 0;
  let down = 0;

  current.forEach((item, index) => {
    if (currentIndex.get(item.atUri) !== index) return;
    const before = baselineIndex.get(item.atUri);
    let movement: PostMovement;
    if (before === undefined) {
      movement = { kind: "new", delta: null };
    } else if (before > index) {
      movement = { kind: "up", delta: before - index };
    } else if (before < index) {
      movement = { kind: "down", delta: index - before };
    } else {
      movement = { kind: "none", delta: 0 };
    }
    byUri.set(item.atUri, movement);
    if (index < TOP_POST_COUNT) {
      if (movement.kind === "up") up++;
      else if (movement.kind === "down") down++;
    }
  });

  const currentTop = new Set(current.slice(0, TOP_POST_COUNT).map((item) => item.atUri));
  const baselineTop = new Set(baseline.slice(0, TOP_POST_COUNT).map((item) => item.atUri));
  let left = 0;
  for (const uri of baselineTop) {
    if (!currentTop.has(uri)) left++;
  }

  return { byUri, top: { left, up, down, same: left === 0 && up === 0 && down === 0 } };
}
