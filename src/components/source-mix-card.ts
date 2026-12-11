import { LitElement, html, css, nothing, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { SourceMix } from "../models/source-mix";

const posts = (count: number): string => `${String(count)} ${count === 1 ? "post" : "posts"}`;

/**
 * "Where these posts came from": how many posts MySky found, how many it
 * showed, and each source's share of the shown posts. It reads no store; the
 * host passes the mix in. The bar is decoration: the legend carries every
 * name and percentage as text.
 */
@customElement("source-mix-card")
export class SourceMixCard extends LitElement {
  @property({ attribute: false }) mix: SourceMix | null = null;

  static styles = css`
    * {
      box-sizing: border-box;
    }
    :host {
      display: block;
      min-width: 0;
      padding: 0.75rem 0.75rem 0;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      min-width: 0;
      padding: 0.875rem;
      border: 1px solid var(--color-border-default);
      border-radius: 1rem;
      background: var(--color-background-surface);
    }
    .title {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 700;
      color: var(--color-text-default);
    }
    .sentence {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.4;
      color: var(--color-text-muted);
      overflow-wrap: anywhere;
    }
    .bar {
      display: flex;
      height: 12px;
      overflow: hidden;
      border-radius: 6px;
    }
    .bar-slice {
      display: block;
      height: 100%;
      min-width: 0;
    }
    .legend {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 0.875rem;
      color: var(--color-text-default);
      font-variant-numeric: tabular-nums;
    }
    .legend-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }
    .legend-dot {
      flex: none;
      width: 11px;
      height: 11px;
      border-radius: 50%;
    }
    .legend-label {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .legend-percent {
      flex: none;
      margin-inline-start: auto;
      font-weight: 700;
    }
  `;

  render() {
    const mix = this.mix;
    if (!mix || mix.shownCount === 0) return nothing;
    return html`
      <section class="card" aria-labelledby="mix-title">
        <h2 class="title" id="mix-title">Where these posts came from</h2>
        <p class="sentence">${this.#sentence(mix)}</p>
        ${mix.slices.length > 0 ? this.#renderShares(mix) : nothing}
      </section>
    `;
  }

  #sentence(mix: SourceMix): string {
    const shown = mix.shownCount;
    // "…found about N posts and showed you the best M." has no "posts" after M;
    // without N the sentence stands alone, so it keeps the noun.
    const best =
      shown === 1 ? "the best post" : mix.foundCount === null ? `the best ${posts(shown)}` : `the best ${String(shown)}`;
    const found =
      mix.foundCount === null
        ? "MySky showed you"
        : `MySky found about ${posts(mix.foundCount)} and showed you`;
    const share = shown === 1 ? "that post" : `those ${String(shown)}`;
    return mix.slices.length > 0
      ? `${found} ${best}. Share of ${share} by source:`
      : `${found} ${best}.`;
  }

  #renderShares(mix: SourceMix): TemplateResult {
    return html`
      <div class="bar" aria-hidden="true">
        ${mix.slices.map(
          (slice) =>
            html`<span
              class="bar-slice"
              style=${`flex: ${String(slice.percent)} 1 0; background: ${slice.color};`}
            ></span>`,
        )}
      </div>
      <ul class="legend">
        ${mix.slices.map(
          (slice) => html`
            <li class="legend-row">
              <span
                class="legend-dot"
                aria-hidden="true"
                style=${`background: ${slice.color};`}
              ></span>
              <span class="legend-label">${slice.label}</span>
              <span class="legend-percent">${slice.percent}%</span>
            </li>
          `,
        )}
      </ul>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "source-mix-card": SourceMixCard;
  }
}
