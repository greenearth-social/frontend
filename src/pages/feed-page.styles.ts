import { css } from "lit";

export const feedPageStyles = css`
    :host {
      display: block;
      overscroll-behavior-y: contain;
    }
    .pull-refresh {
      display: none;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      box-sizing: border-box;
      height: 0;
      overflow: hidden;
      color: var(--bluesky-text-secondary);
      font-size: 0.75rem;
      font-weight: 700;
      transition: height 180ms ease;
    }
    .pull-refresh.tracking {
      transition: none;
    }
    .pull-refresh svg,
    .pull-refresh wa-spinner {
      width: 1rem;
      height: 1rem;
      flex-shrink: 0;
    }
    .pull-refresh svg {
      fill: currentColor;
      transform: rotate(var(--pull-rotation, 0deg));
    }
    @media (max-width: 1023px) {
      .pull-refresh {
        display: flex;
      }
    }
    .loader-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 400px;
    }
    .block-check-warning {
      margin: 0.75rem 1rem 0;
    }
    .block-check-warning button {
      margin-inline-start: 0.5rem;
      padding: 0.25rem 0.55rem;
      border: 1px solid var(--bluesky-border);
      border-radius: 0.375rem;
      background: var(--bluesky-bg-card);
      color: var(--bluesky-text);
      font: inherit;
      cursor: pointer;
    }
    .block-check-warning button:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 400px;
      color: var(--bluesky-text-secondary);
    }
    .sticky-header-wrapper {
      position: sticky;
      top: 0;
      z-index: 30;
      background: var(--color-background-header);
    }
    /* One centred column holds the title, subtitle, tabs, mix card and list. */
    .column {
      box-sizing: border-box;
      width: 100%;
      max-width: 720px;
      min-width: 0;
      margin-inline: auto;
    }
    .header-subtitle {
      margin: 0;
      padding: 0 1rem 0.5rem;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    @media (max-width: 480px) {
      .header-subtitle {
        padding-inline: 0.75rem;
      }
    }
    @media (min-width: 640px) {
      .header-title {
        font-size: 1.875rem;
        line-height: 1.1;
      }
    }
    @media (max-width: 1023px) {
      /* Centre the first line on the 36px menu button; a second line hangs below. */
      .header-title {
        padding-top: max(0px, calc((2.25rem - 1lh) / 2));
      }
    }
    .header-row {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.75rem 1rem 0.5rem;
    }
    .source-breakdown-button {
      display: inline-grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      min-height: 2.5rem;
      padding: 0;
      border: 1px solid var(--bluesky-border);
      border-radius: 9999px;
      color: var(--bluesky-text);
      background: var(--color-background-surface);
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1;
      cursor: pointer;
      flex-shrink: 0;
      white-space: nowrap;
    }
    .source-breakdown-button wa-icon {
      font-size: 1.25rem;
    }
    .source-breakdown-button:hover,
    .source-breakdown-button:focus-visible {
      border-color: var(--bluesky-brand);
      background: var(--color-background-surface-hover);
    }
    .source-breakdown-button:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    .source-breakdown-button:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .header-title {
      font-family: var(--font-display);
      font-size: clamp(0.9375rem, 3.5vw, 1.25rem);
      font-weight: 700;
      color: var(--bluesky-text);
      margin: 0;
      /* Wrap onto at most two lines. */
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    .why-missing {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      min-width: 0;
      padding: 0.5rem 0.75rem 2rem;
    }
    .why-title {
      /* The full width of the note, so the title wraps only when it can't fit. */
      align-self: stretch;
      min-width: 0;
      margin: 0;
      font-size: inherit;
      font-weight: inherit;
      line-height: inherit;
    }
    .why-back-btn {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      gap: 0.35rem;
      max-width: 100%;
      min-height: 44px;
      margin-inline: -0.5rem 0;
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
    .why-back-btn wa-icon {
      flex: none;
      font-size: 1rem;
    }
    .why-back-btn span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .why-back-btn:hover {
      background: var(--color-background-surface-hover);
    }
    .why-back-btn:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    .why-missing-text {
      margin: 0;
      padding: 1rem;
      border: 1px solid var(--color-border-default);
      border-radius: 1rem;
      background: var(--color-background-surface);
      color: var(--color-text-default);
      font-size: 0.9375rem;
      line-height: 1.45;
    }
    @media (max-width: 480px) {
      .header-row {
        gap: 0.5rem;
        padding-inline: 0.75rem;
      }
      .source-breakdown-button {
        width: 2.5rem;
        height: 2.5rem;
        min-height: 2.5rem;
      }
    }
  `;
