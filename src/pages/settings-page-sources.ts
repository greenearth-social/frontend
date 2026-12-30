import { html, type TemplateResult } from "lit";
import type { AlgorithmId } from "../constants/algorithms";
import type { SourceWeights } from "../services/types";
import {
  sourceDialPosition,
  sourceWeightRange,
  type SourceWeightKey,
} from "../utils/source-weight-math";
import { formatSourceDial, formatSourceShare } from "./settings-page-config";
import { renderTitleButton, type OpenHelp } from "./settings-page-labels";

interface SourceRow {
  key: SourceWeightKey;
  origin: "following" | "network_likes" | "authors_topics" | "popular";
  name: string;
  description: string;
  color: string;
}

// The four sources on the "Where posts come from" screen, in feed order. The
// colours are the same data tokens the source badges use.
const SOURCE_ROWS: readonly SourceRow[] = [
  {
    key: "following",
    origin: "following",
    name: "People you follow",
    description: "Posts from accounts you follow",
    color: "var(--bluesky-brand)",
  },
  {
    key: "networkLikes",
    origin: "network_likes",
    name: "Liked by them",
    description: "Posts the people you follow liked",
    color: "var(--color-data-liked)",
  },
  {
    key: "authorsTopics",
    origin: "authors_topics",
    name: "Your interests",
    description: "Authors and topics you've liked before",
    color: "var(--color-data-interests)",
  },
  {
    key: "popular",
    origin: "popular",
    name: "Popular",
    description: "Trending across all of Bluesky",
    color: "var(--color-data-popular)",
  },
];
const PROMPT_SOURCE_COLOR = "var(--color-data-prompt)";

interface CandidateSectionOptions {
  selectedAlgorithm: AlgorithmId;
  weights: SourceWeights;
  /** Where the dial is while it is dragged; null: read it from the weights. */
  dialPosition: number | null;
  busy: boolean;
  onOpenHelp: OpenHelp;
  onOpenSources: () => void;
  onPreviewDial: (position: number) => void;
  onCommitDial: (position: number) => void;
}

export function renderCandidateSection(options: CandidateSectionOptions): TemplateResult {
  const { selectedAlgorithm, onOpenHelp } = options;
  if (selectedAlgorithm === "your-feed") return renderSourceDial(options);
  return html`
    <div class="control-card source-card fixed-source">
      ${renderTitleButton(
        selectedAlgorithm === "random" ? "random" : "following",
        selectedAlgorithm === "random" ? "Random" : "Following",
        onOpenHelp,
      )}
    </div>
  `;
}

function renderSourceDial(options: CandidateSectionOptions): TemplateResult {
  const { weights, dialPosition, busy, onOpenHelp, onOpenSources, onPreviewDial, onCommitDial } =
    options;
  const position = dialPosition ?? sourceDialPosition(weights);
  const label = formatSourceDial(position);
  return html`
    <div class="tune-row source-dial-card">
      <div class="control-label-row">
        ${renderTitleButton("source", "Source", onOpenHelp)}
        <span class="control-value">
          <button
            class="source-value-link"
            type="button"
            aria-label=${`Where posts come from, currently ${label}`}
            @click=${onOpenSources}
          >
            <span class="source-value-text">${label}</span>
            <span class="source-value-chevron" aria-hidden="true">›</span>
          </button>
        </span>
      </div>
      <icon-range-slider
        min="0"
        max="4"
        step="1"
        .value=${position}
        .valueText=${label}
        ariaLabel="Source"
        ?disabled=${busy}
        @slider-preview=${(event: CustomEvent<{ value: number }>) => {
          onPreviewDial(event.detail.value);
        }}
        @slider-change=${(event: CustomEvent<{ value: number }>) => {
          onCommitDial(event.detail.value);
        }}
      ></icon-range-slider>
    </div>
  `;
}

interface SourcesViewOptions {
  weights: SourceWeights;
  frozenSources: SourceWeightKey[];
  busy: boolean;
  onBack: () => void;
  onPreviewSource: (key: SourceWeightKey, value: number) => void;
  onCommitSource: (key: SourceWeightKey, origin: SourceRow["origin"], value: number) => void;
}

// `weights` follows the preview while a slider is being dragged, so the bar
// and the words move with the thumb.
export function renderSourcesView(options: SourcesViewOptions): TemplateResult {
  const { weights, onBack } = options;
  const segments = [
    ...SOURCE_ROWS.map((row) => ({ name: row.name, key: row.key, color: row.color })),
    ...(weights.llm > 0
      ? [{ name: "Prompt", key: "llm" as const, color: PROMPT_SOURCE_COLOR }]
      : []),
  ];
  const barLabel = `In your feed now: ${segments
    .map((segment) => `${segment.name} ${String(Math.round(weights[segment.key] * 100))}%`)
    .join(", ")}`;
  return html`
    <section
      class="sources-view"
      aria-label="Where posts come from"
      aria-describedby="sources-subtitle"
    >
      <button
        class="variety-back-btn"
        type="button"
        aria-label="Back to settings from Where posts come from"
        @click=${onBack}
      >
        <wa-icon library="app" name="chevron-left" aria-hidden="true"></wa-icon>
        <span>Where posts come from</span>
      </button>
      <p class="variety-subtitle" id="sources-subtitle">
        Move one and the others make room. The bar shows what your feed holds now.
      </p>
      <div class="mix-panel">
        <h2 class="mix-panel-title">In your feed now</h2>
        <div class="mix-bar" role="img" aria-label=${barLabel}>
          ${segments.map(
            (segment) =>
              html`<span
                class="mix-segment"
                style=${`flex-grow: ${String(Number((weights[segment.key] * 100).toFixed(4)))}; background: ${segment.color};`}
              ></span>`,
          )}
        </div>
      </div>
      <div class="source-rows">
        ${SOURCE_ROWS.map((row) => renderSourceRow(row, options))}
      </div>
    </section>
  `;
}

function renderSourceRow(row: SourceRow, options: SourcesViewOptions): TemplateResult {
  const { weights, frozenSources, busy, onPreviewSource, onCommitSource } = options;
  const share = weights[row.key];
  const words = formatSourceShare(share);
  const bounds = sourceWeightRange(weights, row.key, frozenSources);
  return html`
    <div class="source-row" style=${`--source-color: ${row.color};`}>
      <div class="control-label-row">
        <span class="source-row-name">
          <span class="source-dot" aria-hidden="true"></span>
          <span>${row.name}</span>
        </span>
        <span class="control-value" aria-hidden="true">${words}</span>
      </div>
      <p class="source-row-description">${row.description}</p>
      <icon-range-slider
        min="0"
        .max=${bounds.max}
        .scaleMin=${0}
        .scaleMax=${1}
        step="0.01"
        .value=${share}
        .valueText=${`${words}, ${String(Math.round(share * 100))}%`}
        .ariaLabel=${`${row.name} amount`}
        ?disabled=${busy}
        @slider-preview=${(event: CustomEvent<{ value: number }>) => {
          onPreviewSource(row.key, event.detail.value);
        }}
        @slider-change=${(event: CustomEvent<{ value: number }>) => {
          onCommitSource(row.key, row.origin, event.detail.value);
        }}
      ></icon-range-slider>
    </div>
  `;
}
