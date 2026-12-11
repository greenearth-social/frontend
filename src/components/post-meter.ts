import { css, html, type TemplateResult } from "lit";

/** A labelled level meter: the label and its word on one row, a bar under it. */
export interface PostMeterValue {
  /** The word for the level ("Medium", "Not political"…). */
  level: string;
  /** Fill of the bar, 0–100. */
  percent: number;
}

/** Layout shared by every post meter. Each component sets its own spacing overrides. */
export const postMeterStyles = css`
  .meter-row {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.375rem;
    color: var(--color-text-muted);
    font-size: 0.75rem;
  }
  .meter {
    height: 8px;
    margin-top: 0.375rem;
    overflow: hidden;
    border-radius: 4px;
    background: var(--color-background-track);
  }
  .meter-fill {
    display: block;
    height: 100%;
    border-radius: 4px;
  }
`;

/**
 * The bar is `aria-hidden`: the level word on the row above it carries the
 * meaning, so the fill never has to be read. With a null label the row is the
 * level word alone.
 */
export function renderMeter(
  label: string | null,
  meter: PostMeterValue,
  color: string,
): TemplateResult {
  const row =
    label === null
      ? html`<span>${meter.level}</span>`
      : html`<span>${label}</span> <span>${meter.level}</span>`;
  return html`
    <div class="meter-row">${row}</div>
    <div class="meter" aria-hidden="true">
      <span class="meter-fill" style=${`width: ${String(meter.percent)}%; background: ${color};`}></span>
    </div>
  `;
}
