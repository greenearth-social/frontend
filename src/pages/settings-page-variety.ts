import { html, type TemplateResult } from "lit";
import { flipPenalty, formatFreshness, formatPenalty } from "./settings-page-config";
import { renderLabelRow, type OpenHelp, type SliderControl } from "./settings-page-labels";

export function renderVarietyRow(onOpen: () => void): TemplateResult {
  return html`
    <div class="tune-row variety-row">
      <span class="variety-row-label">Variety &amp; time window</span>
      <button
        class="variety-edit-btn"
        type="button"
        aria-label="Edit Variety & time window"
        @click=${onOpen}
      >
        <span>Edit</span>
        <wa-icon library="app" name="chevron-right" aria-hidden="true"></wa-icon>
      </button>
    </div>
  `;
}

interface VarietyViewOptions {
  /** Random has only the time window. */
  isRandom: boolean;
  freshness: SliderControl;
  /** Null where the api doesn't offer the control: it shows as a plain help button. */
  authorPenalty: SliderControl | null;
  topicPenalty: SliderControl | null;
  busy: boolean;
  resetDisabled: boolean;
  onOpenHelp: OpenHelp;
  onBack: () => void;
  onReset: () => void;
}

export function renderVarietyView(options: VarietyViewOptions): TemplateResult {
  const { isRandom, resetDisabled, onBack, onReset } = options;
  return html`
    <section
      class="variety-view"
      aria-label="Variety & time window"
      aria-describedby="variety-subtitle"
    >
      <button
        class="variety-back-btn"
        type="button"
        aria-label="Back to settings from Variety & time window"
        @click=${onBack}
      >
        <wa-icon library="app" name="chevron-left" aria-hidden="true"></wa-icon>
        <span>Variety &amp; time window</span>
      </button>
      <p class="variety-subtitle" id="variety-subtitle">
        ${
          isRandom
            ? "For Random, only the time window applies."
            : "How far back to look, and how much variety."
        }
      </p>
      ${renderTimeWindowSection(options)}
      ${isRandom ? "" : renderVarietySection(options)}
      <button
        class="reset-link"
        type="button"
        ?disabled=${resetDisabled}
        @click=${onReset}
      >
        Reset everything to defaults
      </button>
    </section>
  `;
}

function renderTimeWindowSection(options: VarietyViewOptions): TemplateResult {
  const { freshness, busy, onOpenHelp } = options;
  const valueText = formatFreshness(freshness.value);
  return html`
    <section class="section section-time-window">
      <h2 class="section-title">Time window</h2>
      <div class="control-card">
        ${renderLabelRow("time_window", "Show posts from", valueText, onOpenHelp)}
        <icon-range-slider
          min="0"
          max="5"
          step="1"
          .value=${freshness.value}
          .valueText=${valueText}
          ariaLabel="Show posts from"
          ?disabled=${busy}
          @slider-preview=${(event: CustomEvent<{ value: number }>) => {
            freshness.onPreview(event.detail.value);
          }}
          @slider-change=${(event: CustomEvent<{ value: number }>) => {
            freshness.onCommit(event.detail.value);
          }}
        ></icon-range-slider>
      </div>
    </section>
  `;
}

function renderVarietySection(options: VarietyViewOptions): TemplateResult {
  const { authorPenalty, topicPenalty, busy, onOpenHelp } = options;
  return html`
    <section class="section section-variety">
      <h2 class="section-title">Variety</h2>
      <div class="penalties">
        ${
          authorPenalty
            ? html`<div class="control-card penalty-card">
                ${renderLabelRow(
                  "repeated_author",
                  "Same person again",
                  formatPenalty(authorPenalty.value),
                  onOpenHelp,
                )}
                <icon-range-slider
                  min="0"
                  max="1"
                  step="0.1"
                  .value=${flipPenalty(authorPenalty.value)}
                  .valueText=${formatPenalty(authorPenalty.value)}
                  ariaLabel="Same person again"
                  ?disabled=${busy}
                  @slider-preview=${(event: CustomEvent<{ value: number }>) => {
                    authorPenalty.onPreview(flipPenalty(event.detail.value));
                  }}
                  @slider-change=${(event: CustomEvent<{ value: number }>) => {
                    authorPenalty.onCommit(flipPenalty(event.detail.value));
                  }}
                ></icon-range-slider>
              </div>`
            : renderStaticPenalty("repeated_author", "Same person again", onOpenHelp)
        }
        ${
          topicPenalty
            ? html`<div class="control-card penalty-card">
                ${renderLabelRow(
                  "repeated_topic",
                  "Same topic again",
                  formatPenalty(topicPenalty.value),
                  onOpenHelp,
                )}
                <icon-range-slider
                  min="0"
                  max="1"
                  step="0.1"
                  .value=${flipPenalty(topicPenalty.value)}
                  .valueText=${formatPenalty(topicPenalty.value)}
                  ariaLabel="Same topic again"
                  ?disabled=${busy}
                  @slider-preview=${(event: CustomEvent<{ value: number }>) => {
                    topicPenalty.onPreview(flipPenalty(event.detail.value));
                  }}
                  @slider-change=${(event: CustomEvent<{ value: number }>) => {
                    topicPenalty.onCommit(flipPenalty(event.detail.value));
                  }}
                ></icon-range-slider>
              </div>`
            : renderStaticPenalty("repeated_topic", "Same topic again", onOpenHelp)
        }
      </div>
    </section>
  `;
}

function renderStaticPenalty(
  nodeId: string,
  label: string,
  onOpenHelp: OpenHelp,
): TemplateResult {
  return html`<button
    class="penalty-pill"
    type="button"
    @click=${(event: Event) => {
      onOpenHelp(nodeId, event.currentTarget as HTMLElement);
    }}
  >
    <span>${label}</span><span class="info-icon" aria-hidden="true">i</span>
  </button>`;
}
