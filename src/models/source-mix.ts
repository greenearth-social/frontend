import { GENERATOR_LEGEND, generatorPresentation } from "../components/generator-presentation";
import type { FeedItemView, GeneratorDiagnostic } from "./feed-debug-snapshot";
import { primaryGeneratorName } from "./post-explanation";

// "Where these posts came from": how many posts MySky found, how many it
// showed, and each source's share of the shown posts. Pure: no store, no DOM.

export interface SourceSlice {
  /** The source's name as the legend shows it ("Following", "Author/Topic"…). */
  label: string;
  /** A CSS colour (a `--color-data-*` token). */
  color: string;
  /** Whole percent, 1–100. The slices of one mix add up to 100. */
  percent: number;
}

export interface SourceMix {
  /** Posts in the load: the posts the list shows. */
  shownCount: number;
  /**
   * About how many posts the sources found: the sum of every source's
   * `returnedCount`. A post found by two sources counts twice, hence "about".
   * Null when there are no diagnostics or the sum is below `shownCount`.
   */
  foundCount: number | null;
  /** In legend order; sources with no post are left out. Empty when no post names a source. */
  slices: SourceSlice[];
}

const LEGEND_ORDER = GENERATOR_LEGEND.map((entry) => entry.label);

/**
 * Each post counts once, for the first of its sources in the order the Source
 * box uses, so the bar always agrees with the posts below it. A post with no
 * recorded source is left out of the shares. The shares use largest-remainder
 * rounding, ties going to the earlier legend entry.
 */
export function sourceMix(
  items: readonly FeedItemView[],
  diagnostics: readonly GeneratorDiagnostic[],
): SourceMix {
  const shownCount = items.length;

  const returned = diagnostics.reduce((sum, diagnostic) => sum + diagnostic.returnedCount, 0);
  const foundCount = diagnostics.length > 0 && returned >= shownCount && returned > 0 ? returned : null;

  const counts = new Map<string, { label: string; color: string; count: number }>();
  let attributed = 0;
  for (const item of items) {
    const name = primaryGeneratorName(item.generators);
    if (name === null) continue;
    const { label, color } = generatorPresentation(name);
    const entry = counts.get(label) ?? { label, color, count: 0 };
    entry.count += 1;
    counts.set(label, entry);
    attributed += 1;
  }
  if (attributed === 0) return { shownCount, foundCount, slices: [] };

  const legendIndex = (label: string): number => {
    const index = LEGEND_ORDER.indexOf(label);
    return index === -1 ? LEGEND_ORDER.length : index;
  };
  const entries = [...counts.values()].sort((a, b) => legendIndex(a.label) - legendIndex(b.label));

  const exact = entries.map((entry) => (100 * entry.count) / attributed);
  const percents = exact.map((value) => Math.floor(value));
  let remaining = 100 - percents.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (remaining <= 0) break;
    percents[index] = (percents[index] ?? 0) + 1;
    remaining -= 1;
  }

  const slices = entries.map((entry, index) => ({
    label: entry.label,
    color: entry.color,
    percent: percents[index] ?? 0,
  }));
  return { shownCount, foundCount, slices: slices.filter((slice) => slice.percent > 0) };
}
