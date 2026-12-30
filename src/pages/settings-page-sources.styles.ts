import { css } from "lit";

export const sourcesStyles = css`
  .source-slider-main {
    grid-column: 1;
    grid-row: 2;
    min-width: 0;
  }

  .source-slider-card > .control-label-row {
    grid-column: 1;
    grid-row: 1;
  }

  /* The Source dial: label row, then the slider, as a bare row of the list. */
  .source-dial-card {
    padding-block: 0;
  }

  .source-dial-card > .control-label-row .control-value {
    display: flex;
    justify-content: flex-end;
  }

  /* Keeps the slider's z-index: 2 input inside the slider, below the value link's tap area. */
  .source-dial-card icon-range-slider {
    isolation: isolate;
  }

  .source-value-link {
    position: relative;
    /* Above the dial's slider, which overlaps the lower part of the tap area. */
    z-index: 1;
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-text-link);
    font: inherit;
    font-size: 0.875rem;
    text-align: right;
    cursor: pointer;
  }

  .source-value-text {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .source-value-chevron {
    margin-left: 0.3125rem;
  }

  /* 44px tap area around the smaller link. */
  .source-value-link::before {
    position: absolute;
    top: 50%;
    right: -0.25rem;
    left: -0.25rem;
    height: 44px;
    content: "";
    transform: translateY(-50%);
  }

  .source-value-link:focus-visible {
    border-radius: 0.25rem;
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  /* "Where posts come from": the bar on top, then one row per source. */
  .mix-panel {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    margin-inline: 0.25rem;
    padding: 0.75rem;
    border-radius: 14px;
    box-sizing: border-box;
    background: var(--color-background-surface);
  }

  .mix-panel-title {
    margin: 0;
    color: var(--color-text-link);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .mix-bar {
    display: flex;
    height: 12px;
    border-radius: 6px;
    overflow: hidden;
  }

  .mix-segment {
    display: block;
    /* Sized by flex-grow (the share times 100) from a zero basis, so the
       segments always fill the bar, even while fast drags restart their
       transitions. */
    flex: 0 0 0;
    height: 100%;
    transition: flex-grow 0.25s ease;
  }

  .source-rows {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
    margin: 0.75rem 0.25rem 0;
  }

  /* Bare on the screen, as in the prototype: the row's edges line up with the
     panel's, and the label row's own 3px inset lines the text up with the thumb. */
  .source-row {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .source-row-name {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    min-height: 32px;
    font-size: var(--text-base);
    font-weight: 700;
  }

  .source-dot {
    flex: none;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--source-color);
  }

  .source-row-description {
    margin: 0 3px 0.125rem;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .source-row icon-range-slider {
    --icon-fill-color: var(--source-color);
  }

  @media (prefers-reduced-motion: reduce) {
    .mix-segment {
      transition: none;
    }
  }

  .fixed-source {
    display: grid;
    place-items: center;
    min-height: 62px;
  }

  .fixed-source .component-title {
    margin: 0;
  }

  .penalties {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.4rem;
  }

  .penalty-card {
    min-width: 0;
  }

  .penalty-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0.5rem 0.875rem;
    border: 0;
    border-radius: 9999px;
    background: var(--color-background-action);
    color: var(--color-text-on-action);
    font-family: inherit;
    font-size: 0.75rem;
    font-style: italic;
    font-weight: 700;
    cursor: pointer;
    transition: transform 150ms ease;
  }

  /* Muted gray fails contrast on the action blue. */
  .penalty-pill .info-icon {
    border-color: currentColor;
    color: currentColor;
  }

  .penalty-pill:hover,
  .penalty-pill:focus-visible {
    transform: translateY(-2px);
  }

  .penalty-pill:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }
`;
