import { css } from "lit";

export const controlsStyles = css`
  /* One flat list: the rows sit 16px apart, with no boxes, headings or arrows. */
  .diagram-wrapper {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    width: 100%;
    max-width: 560px;
    box-sizing: border-box;
  }

  .tune-row {
    min-width: 0;
    padding-inline: 0.75rem;
    box-sizing: border-box;
    color: var(--color-text-default);
  }

  .preset-section {
    min-width: 0;
    padding-inline: 0.75rem;
    box-sizing: border-box;
  }

  .preset-heading {
    margin: 0 0 0.5rem;
    color: var(--bluesky-text-secondary);
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .preset-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .preset-tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.3125rem;
    min-width: 0;
    padding: 0.625rem 0.75rem;
    border: 1.5px solid var(--color-border-default);
    border-radius: 14px;
    background: var(--color-background-surface);
    color: var(--color-text-default);
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 500;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .preset-tile wa-icon {
    color: var(--color-border-action);
    font-size: 1.25rem;
  }

  .preset-tile-line {
    color: var(--bluesky-text-secondary);
    font-size: 0.72rem;
    font-weight: 400;
    line-height: 1.3;
  }

  .preset-tile[aria-pressed="true"] {
    border-color: var(--color-border-action);
    background: var(--color-background-action);
    color: var(--color-white);
    font-weight: 700;
  }

  .preset-tile[aria-pressed="true"] wa-icon,
  .preset-tile[aria-pressed="true"] .preset-tile-line {
    color: var(--color-white);
  }

  .preset-tile:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .preset-tile:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .preset-status {
    margin: 0.5rem 0 0;
    color: var(--bluesky-text-secondary);
    font-size: 0.8125rem;
  }

  .preset-status:empty {
    margin: 0;
  }

  .section {
    width: calc(100% - 0.5rem);
    margin-inline: 0.25rem;
    padding: 0.75rem 0.625rem;
    border-radius: 16px;
    box-sizing: border-box;
  }

  .section-time-window,
  .section-variety,
  .section-features {
    background: var(--color-background-surface);
  }

  .variety-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .variety-row-label {
    min-width: 0;
    color: var(--color-text-default);
    font-size: var(--text-base);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .variety-edit-btn {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    padding: 0.25rem 0.75rem;
    border: 1.5px solid var(--color-border-action);
    border-radius: 999px;
    background: transparent;
    color: var(--color-text-link);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 700;
    cursor: pointer;
  }

  /* 44px tap area around the smaller pill. */
  .variety-edit-btn::before {
    position: absolute;
    top: 50%;
    right: 0;
    left: 0;
    height: 44px;
    content: "";
    transform: translateY(-50%);
  }

  .variety-edit-btn:hover {
    background: var(--color-background-surface-hover);
  }

  .variety-edit-btn wa-icon,
  .variety-back-btn wa-icon {
    width: 1rem;
    height: 1rem;
    flex: none;
    font-size: 1rem;
  }

  .variety-back-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    max-width: calc(100% - 0.5rem);
    min-height: 44px;
    margin-inline: 0.25rem;
    padding: 0.4rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--color-text-default);
    font: inherit;
    font-family: var(--font-display);
    font-size: 1.125rem;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }

  .variety-back-btn span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .variety-back-btn:hover {
    background: var(--color-background-surface-hover);
  }

  .variety-subtitle {
    margin: 0.25rem 0.75rem 0.75rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .section-time-window + .section-variety {
    margin-top: 0.75rem;
  }

  .reset-link {
    display: flex;
    align-items: center;
    justify-content: center;
    width: fit-content;
    max-width: 100%;
    min-height: 44px;
    margin: 0.75rem auto 0;
    padding: 0.4rem 0.75rem;
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--color-text-link);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 700;
    text-decoration: underline;
    cursor: pointer;
  }

  .reset-link:disabled {
    color: var(--color-text-muted);
    text-decoration: none;
    cursor: default;
  }

  .variety-edit-btn:focus-visible,
  .variety-back-btn:focus-visible,
  .reset-link:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .section-title {
    margin: 0 0 0.5rem;
    color: var(--color-text-default);
    font-family: var(--font-display);
    font-size: 0.9375rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-align: center;
  }

  .section-heading {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    margin-bottom: 0.5rem;
  }

  .section-heading .section-title {
    margin: 0;
  }

  .section-info-btn {
    position: relative;
    display: grid;
    width: 24px;
    height: 24px;
    place-items: center;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-icon-action);
    font-family: inherit;
    cursor: pointer;
  }

  .section-info-btn::before {
    position: absolute;
    width: 44px;
    height: 44px;
    content: "";
  }

  .section-info-btn:focus-visible {
    border-radius: 9999px;
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .control-card {
    min-width: 0;
    padding: 0.5rem;
    border-radius: 12px;
    box-sizing: border-box;
    background: var(--color-background-surface);
    color: var(--color-text-default);
  }

  .control-card:focus-within {
    z-index: 1;
  }

  .saved-settings-loading {
    display: grid;
    place-items: center;
    width: min(560px, 100%);
    min-height: 15rem;
    box-sizing: border-box;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    font-weight: 700;
    text-align: center;
  }

  .control-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
    /* Lines the text up with the thumb's outer edge at either end. */
    padding-inline: 3px;
  }

  /* The name takes the width it needs; a long value wraps in what is left. */
  .control-label-row > .component-title {
    flex: 0 1 auto;
  }

  .control-value {
    flex: 1 1 0;
    min-width: 0;
    color: var(--color-text-link);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .component-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    min-height: 32px;
    margin: 0;
    padding: 0.1rem 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--text-base);
    font-weight: 700;
    text-align: left;
    cursor: pointer;
    transition:
      background 0.15s,
      transform 0.15s;
  }

  .component-title-text {
    min-width: 0;
  }

  .info-icon {
    display: inline-grid;
    place-items: center;
    box-sizing: border-box;
    width: 22px;
    height: 22px;
    flex: 0 0 22px;
    border: 1.5px solid var(--color-text-muted);
    border-radius: 9999px;
    color: var(--color-text-muted);
    font-size: 0.75rem;
    font-style: normal;
    font-weight: 700;
    line-height: 1;
  }

  .component-title:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .component-title:active {
    transform: scale(0.98);
  }

  .sources-layout {
    min-width: 0;
  }

  .source-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
  }

  .source-slider-card {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-items: center;
    min-width: 0;
    padding: 0.375rem 0.5rem;
  }

  .source-slider-card.inactive .source-slider-main {
    opacity: 0.45;
  }

  /* The value dims with its slider: same opacity as a disabled slider. */
  .source-slider-card:has(icon-range-slider[disabled]) .control-value {
    opacity: 0.42;
  }
`;
