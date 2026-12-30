import { html, type TemplateResult } from "lit";
import { formatPolitics, formatTone } from "./settings-page-config";
import { renderLabelRow, type OpenHelp, type SliderControl } from "./settings-page-labels";

interface RankingRowsOptions {
  purpose: SliderControl;
  /** Null where the api doesn't offer the control: no row. */
  politics: SliderControl | null;
  busy: boolean;
  onOpenHelp: OpenHelp;
}

// Tone and Politics sit in the flat list as two plain rows, no box or heading.
export function renderRankingRows(options: RankingRowsOptions): TemplateResult {
  const { purpose, politics, busy, onOpenHelp } = options;
  return html`
    <div class="tune-row tone-card">
      ${renderLabelRow("tone", "Tone", formatTone(purpose.value), onOpenHelp)}
      <icon-range-slider
        min="0"
        max="1"
        step="0.01"
        .value=${purpose.value}
        .valueText=${formatTone(purpose.value)}
        ariaLabel="Tone"
        ?disabled=${busy}
        @slider-preview=${(event: CustomEvent<{ value: number }>) => {
          purpose.onPreview(event.detail.value);
        }}
        @slider-change=${(event: CustomEvent<{ value: number }>) => {
          purpose.onCommit(event.detail.value);
        }}
      ></icon-range-slider>
    </div>
    ${politics ? renderPolitics(politics, busy, onOpenHelp) : ""}
  `;
}

function renderPolitics(
  politics: SliderControl,
  busy: boolean,
  onOpenHelp: OpenHelp,
): TemplateResult {
  return html`
    <div class="tune-row politics-card">
      ${renderLabelRow("politics", "Politics", formatPolitics(politics.value), onOpenHelp)}
      <div class="politics-control">
        <icon-range-slider
          min="0"
          max="2"
          step="0.5"
          .value=${politics.value}
          .valueText=${formatPolitics(politics.value)}
          ariaLabel="Politics multiplier"
          ?disabled=${busy}
          @slider-preview=${(event: CustomEvent<{ value: number }>) => {
            politics.onPreview(event.detail.value);
          }}
          @slider-change=${(event: CustomEvent<{ value: number }>) => {
            politics.onCommit(event.detail.value);
          }}
        ></icon-range-slider>
      </div>
    </div>
  `;
}
