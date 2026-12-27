import { css } from "lit";

export const settingsPageStyles = css`
  :host {
    display: block;
  }

  .settings-layout {
    min-height: 100dvh;
  }

  .controls-column {
    min-width: 0;
    box-sizing: border-box;
    background: var(--color-background-page);
  }

  .feed-column {
    display: none;
    min-width: 0;
    background: var(--color-bluesky-bg);
  }

  .preview-header {
    position: relative;
    display: flex;
    min-height: 60px;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--color-bluesky-line);
    box-sizing: border-box;
    background: var(--color-bluesky-bg);
  }

  .update-preview-btn,
  .mobile-preview-btn,
  .history-btn {
    min-height: 36px;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--color-border-default);
    border-radius: 999px;
    background: var(--color-background-surface);
    color: var(--color-text-default);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }

  .update-preview-btn {
    display: none;
    min-height: 44px;
    padding: 0.6rem 1.25rem;
    border-color: var(--color-border-action);
    background: var(--color-background-action);
    color: var(--color-text-on-action);
    font-size: 0.875rem;
    white-space: nowrap;
  }

  .preview-progress {
    position: relative;
    display: inline-block;
    line-height: 1;
    white-space: nowrap;
  }

  .preview-butterfly {
    position: absolute;
    top: 50%;
    left: calc(100% + 0.375rem);
    width: 1rem;
    height: 1rem;
    object-fit: contain;
    pointer-events: none;
    transform-origin: center;
    animation: preview-butterfly-breathe 900ms cubic-bezier(0.45, 0, 0.55, 1) infinite;
  }

  @keyframes preview-butterfly-breathe {
    0%,
    100% {
      transform: translateY(-50%) scale(1.12);
    }

    50% {
      transform: translateY(-50%) scale(0.65);
    }
  }

  .mobile-preview-btn {
    display: inline-flex;
    min-height: 42px;
    align-items: center;
    justify-content: center;
    padding-inline: 1rem;
    border-color: var(--color-border-action);
    background: var(--color-background-action);
    color: var(--color-text-on-action);
    font-size: 0.8125rem;
  }

  .history-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
  }

  .history-btn {
    position: relative;
    display: inline-flex;
    width: 36px;
    min-width: 0;
    height: 36px;
    min-height: 36px;
    align-items: center;
    justify-content: center;
    padding: 0;
    border-width: 1.5px;
    border-color: var(--color-border-default);
    background: transparent;
  }

  /* 44px tap area around the 36px button; two buttons 8px apart just touch. */
  .history-btn::before {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 44px;
    height: 44px;
    content: "";
    transform: translate(-50%, -50%);
  }

  .history-btn wa-icon {
    width: 0.9375rem;
    height: 0.9375rem;
    flex: none;
    font-size: 0.9375rem;
  }

  .preview-mobile-primary-actions {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr) 36px;
    min-width: 0;
    flex: 1;
    align-items: center;
    gap: 0.4rem;
  }

  .preview-mobile-primary-actions::after {
    width: 36px;
    height: 1px;
    content: "";
  }

  .mobile-preview-status {
    grid-column: 2;
    justify-self: center;
    color: var(--color-text-default);
    font-size: 1.125rem;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
    white-space: nowrap;
  }

  .history-btn:hover:not(:disabled) {
    border-color: var(--color-border-action);
    background: var(--color-background-surface-hover);
  }

  .update-preview-btn:focus-visible,
  .mobile-preview-btn:focus-visible,
  .history-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .update-preview-btn:disabled,
  .mobile-preview-btn:disabled,
  .history-btn:disabled {
    color: var(--color-text-muted);
    cursor: default;
    opacity: 0.5;
  }

  .history-btn:disabled {
    opacity: 0.4;
  }

  .update-preview-btn:disabled,
  .mobile-preview-btn:disabled {
    border-color: var(--color-border-default);
    background: var(--color-background-surface);
    box-shadow: none;
  }

  .update-preview-btn.is-generating:disabled {
    padding-right: 1.75rem;
    padding-left: 1rem;
    border-color: var(--color-border-action);
    background: var(--color-background-action);
    color: var(--color-text-on-action);
    cursor: progress;
    opacity: 1;
  }

  .preview-header h2 {
    margin: 0.1rem 0 0;
    color: var(--color-text-default);
    font-size: 0.9375rem;
  }

  .preview-eyebrow {
    color: var(--color-text-muted);
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .preview-close,
  .preview-error button {
    min-height: 36px;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--color-border-default);
    border-radius: 999px;
    background: var(--color-background-surface);
    color: var(--color-text-default);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }

  .preview-close:disabled {
    cursor: wait;
    opacity: 0.55;
  }

  .preview-close {
    display: inline-grid;
    width: 36px;
    min-width: 36px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    place-items: center;
  }

  .preview-close wa-icon {
    width: 1.125rem;
    height: 1.125rem;
    font-size: 1.125rem;
  }

  .preview-close:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .preview-viewport {
    position: relative;
    min-height: 0;
    flex: 1;
  }

  /* "Why? ›" screen. On desktop it covers the post list only; the header, the
     line and the Preview button stay usable. It scrolls by itself. */
  .why-layer {
    position: absolute;
    inset: 0;
    z-index: 3;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: var(--color-background-page);
  }

  .feed-scroll {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .preview-surface {
    min-height: 100%;
    opacity: 1;
    transition: opacity 180ms ease;
  }

  .preview-viewport.is-generating .preview-surface {
    opacity: 0.24;
  }

  .preview-viewport.is-busy .feed-scroll {
    overflow: hidden;
    overscroll-behavior: none;
    touch-action: none;
  }

  .preview-generation-overlay {
    position: absolute;
    z-index: 2;
    inset: 0;
    display: grid;
    background: color-mix(in srgb, var(--color-background-page) 24%, transparent);
    pointer-events: auto;
    place-items: center;
    touch-action: none;
  }

  .preview-generation-overlay wa-spinner {
    width: 2.5rem;
    height: 2.5rem;
    color: var(--color-icon-action);
    font-size: 2.5rem;
  }

  .preview-moves-hint,
  .preview-moves:not(:empty) {
    margin: 0;
    padding: 0.6rem 0.9rem;
    border-bottom: 1px solid var(--color-border-default);
    color: var(--color-bluesky-text-secondary);
    font-size: 0.75rem;
    line-height: 1.35;
    text-align: center;
  }

  .move-part {
    white-space: nowrap;
  }

  .move-part .glyph.up {
    color: var(--color-text-success);
  }

  .move-part .glyph.down {
    color: var(--color-text-danger);
  }

  .settings-error {
    margin: 0.75rem 1rem 0;
    padding: 0.7rem 0.8rem;
    border: 1px solid var(--color-border-default);
    border-radius: 0.75rem;
    background: var(--color-background-surface);
    color: var(--color-text-muted);
    font-size: 0.75rem;
    line-height: 1.4;
  }

  .preview-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin: 0;
    padding: 0.6rem 0.9rem;
    border-top: 1px solid var(--color-border-default);
    color: var(--color-text-muted);
    font-size: 0.75rem;
    line-height: 1.35;
  }

  .sticky-header {
    position: sticky;
    top: 0;
    z-index: 30;
    border-bottom: 1px solid var(--color-border-default);
    background: var(--color-background-page);
  }

  .header-row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.75rem 1.5rem;
  }

  h1 {
    flex: 1;
    margin: 0;
    color: var(--color-text-default);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 700;
  }

  .mobile-preview-row {
    display: flex;
    min-width: 0;
    max-width: 8.75rem;
    flex: 1 1 0;
  }

  .mobile-preview-row .mobile-preview-btn {
    width: 100%;
  }

  .hamburger-btn {
    display: none;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    padding: 0;
    border: 0;
    border-radius: 9999px;
    background: transparent;
    color: var(--color-text-default);
    font-family: inherit;
    cursor: pointer;
  }

  .hamburger-btn svg {
    width: 22px;
    height: 22px;
  }

  .page-content {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: calc(100dvh - 60px);
    padding: 0.75rem 0.375rem 2rem;
  }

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

  /* Titles that read as a sentence to complete; nothing to click. */
  .component-title-static,
  .component-title-static:active {
    /* A div, not a button: size it border-box so width: 100% plus padding fits. */
    box-sizing: border-box;
    cursor: default;
    transform: none;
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

  .prompt-card {
    position: relative;
    grid-template-rows: auto auto auto;
    border: 1px solid var(--color-border-llm);
    background: linear-gradient(145deg, var(--color-background-llm-start), var(--color-background-surface));
  }

  /* The title is a sentence that wraps; the share keeps its own width beside it. */
  .prompt-card > .control-label-row .control-value {
    flex: 0 0 auto;
  }

  .prompt-card.thinking::after,
  .filter-card.thinking::after {
    content: "";
    position: absolute;
    inset: -2px;
    border-radius: inherit;
    padding: 2px;
    background: conic-gradient(
      from var(--prompt-light-angle),
      transparent 70%,
      var(--color-border-focus) 100%
    );
    mask:
      linear-gradient(currentColor 0 0) content-box,
      linear-gradient(currentColor 0 0);
    mask-composite: exclude;
    pointer-events: none;
    animation: prompt-light 2.4s linear infinite;
  }

  @keyframes prompt-light {
    from {
      --prompt-light-angle: 0deg;
    }
    to {
      --prompt-light-angle: 360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .prompt-card.thinking::after,
    .filter-card.thinking::after {
      animation: none;
      background: var(--color-border-focus);
    }
  }

  .active-prompt {
    --active-prompt-line-height: 1.3125rem;
    min-width: 0;
    padding: 0.375rem 0.75rem 0.5rem;
    border: 1px solid var(--color-border-suggestion);
    border-radius: 0.75rem;
    background: var(--color-background-suggestion);
    color: var(--color-text-default);
  }

  .active-prompt-content {
    display: flow-root;
    max-height: calc(1.125rem + 0.375rem + 3 * var(--active-prompt-line-height));
    overflow: hidden;
  }

  .active-prompt-content.expanded {
    max-height: none;
  }

  .active-prompt-label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.125rem;
    color: var(--color-text-suggestion);
  }

  .active-prompt-text {
    margin: 0;
    font-size: 0.875rem;
    line-height: var(--active-prompt-line-height);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .active-prompt-text::before {
    content: "“";
  }

  .active-prompt-text::after {
    content: "”";
  }

  .prompt-expand-btn {
    min-height: 44px;
    padding: 0.375rem 0;
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--color-text-suggestion);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 500;
    cursor: pointer;
  }

  /* A small round × in the corner of the active prompt. */
  .prompt-remove-btn {
    float: right;
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    margin: 0 0 0.25rem 0.5rem;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: var(--color-background-chip);
    color: var(--color-text-default);
    font: inherit;
    font-size: 1.125rem;
    line-height: 1;
    cursor: pointer;
    transition: background-color 150ms ease;
  }

  .prompt-expand-btn {
    min-width: 5rem;
    margin-bottom: -0.375rem;
    text-align: left;
  }

  .prompt-remove-btn:hover:not(:disabled) {
    background: var(--color-background-surface-hover);
  }

  .prompt-expand-btn:hover {
    text-decoration: underline;
  }

  .prompt-remove-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .prompt-remove-btn:focus-visible,
  .prompt-expand-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  /* The second prompt card (api#566): title, prompt editor, on/off switch. */
  .filter-card {
    position: relative;
    display: grid;
    gap: 0.375rem;
    min-width: 0;
    padding: 0.375rem 0.5rem 0.625rem;
    border: 1px solid var(--color-border-llm);
    background: linear-gradient(145deg, var(--color-background-llm-start), var(--color-background-surface));
  }

  .filter-card.inactive .filter-toggle {
    opacity: 0.45;
  }

  .filter-error {
    margin: 0;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--color-border-default);
    border-radius: 0.5rem;
    color: var(--color-text-danger);
    font-size: 0.9rem;
  }

  /* Sliding on/off switch over a native checkbox (components/toggle-switch.ts). */
  .ge-switch {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 44px;
    min-width: 0;
    cursor: pointer;
  }

  .ge-switch-input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }

  .ge-switch-track {
    position: relative;
    flex: 0 0 auto;
    width: 40px;
    height: 22px;
    border-radius: 999px;
    background: var(--color-background-track);
    box-shadow: inset 0 0 0 1px var(--color-border-default);
    transition: background-color 150ms ease;
  }

  .ge-switch-track::after {
    content: "";
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--color-white);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
    transition: transform 150ms ease;
  }

  .ge-switch-input:checked + .ge-switch-track {
    background: var(--color-background-action);
  }

  .ge-switch-input:checked + .ge-switch-track::after {
    transform: translateX(18px);
  }

  .ge-switch-input:focus-visible + .ge-switch-track {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .ge-switch:has(.ge-switch-input:disabled) {
    cursor: not-allowed;
  }

  .ge-switch-input:disabled + .ge-switch-track {
    opacity: 0.5;
  }

  .ge-switch-text {
    color: var(--color-text-default);
    font-size: 0.8125rem;
    line-height: 1.3;
  }

  .prompt-card .prompt-editor,
  .filter-card .prompt-editor {
    grid-column: 1 / -1;
    grid-row: 2;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.25rem;
  }

  .prompt-composer {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--color-border-default);
    border-radius: 0.75rem;
    background: var(--color-background-input);
  }

  .prompt-composer:focus-within {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .prompt-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0 0.5rem 0.5rem 0.75rem;
  }

  .prompt-card .source-slider-main {
    grid-row: 3;
  }

  .prompt-input {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-height: calc(1.4em + 1.25rem);
    resize: none;
    overflow-y: hidden;
    padding: 0.625rem 0.75rem;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--color-text-default);
    font: inherit;
    font-size: 1rem;
    line-height: 1.4;
  }

  .prompt-input::placeholder {
    color: var(--color-text-muted);
  }

  .prompt-send-btn {
    display: inline-flex;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    width: 5.5rem;
    height: 44px;
    flex: none;
    padding: 6px 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--color-text-on-accent);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
  }

  .prompt-send-label {
    display: inline-flex;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 32px;
    padding: 0.25rem 0.625rem;
    border-radius: 999px;
    background: var(--color-background-selected);
    line-height: 1.25;
  }

  .prompt-send-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .prompt-send-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .prompt-count {
    color: var(--color-text-muted);
    font-size: 0.75rem;
  }

  .prompt-status {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .prompt-toast {
    position: fixed;
    z-index: 70;
    bottom: max(1rem, env(safe-area-inset-bottom));
    left: 50%;
    transform: translateX(-50%);
    box-sizing: border-box;
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    width: min(26rem, calc(100vw - 2rem));
    padding: 1rem;
    border-radius: 0.875rem;
    background: var(--color-background-toast);
    color: var(--color-text-on-toast);
    font-size: 0.85rem;
    line-height: 1.5;
  }

  .prompt-toast p {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .prompt-toast button {
    flex: none;
    width: 32px;
    height: 32px;
    margin: -0.25rem;
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 1.5rem;
    cursor: pointer;
  }

  .prompt-toast button:focus-visible {
    /* the one exception to --focus-ring: the light ring colour is about 1.9:1 on the toast */
    outline: 3px solid var(--color-text-on-toast);
    outline-offset: var(--focus-ring-offset);
  }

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

  /* A bottom sheet here; a centred dialog from 1024px. */
  .popup-card {
    position: fixed;
    inset: auto 0 0;
    z-index: 100;
    box-sizing: border-box;
    width: 100%;
    max-width: 600px;
    max-height: calc(100dvh - 2rem);
    margin: 0 auto;
    padding: 0;
    border: 1px solid var(--color-border-default);
    border-bottom: 0;
    border-radius: 26px 26px 0 0;
    overflow: hidden;
    background: var(--color-background-dialog);
    box-shadow: var(--shadow-dialog);
    color: var(--color-text-default);
  }

  .popup-card::backdrop {
    background: var(--color-background-scrim);
    backdrop-filter: blur(4px);
  }

  /* Scrolls here, not on the dialog, so using the scrollbar can't count as a
     click outside. */
  .popup-content {
    box-sizing: border-box;
    max-height: calc(100dvh - 2rem - 2px);
    padding: 0.75rem 1.375rem 2.125rem;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .popup-grab {
    display: block;
    width: 40px;
    height: 5px;
    margin: 0 auto 1rem;
    border-radius: var(--radius-full);
    background: var(--color-background-track);
  }

  .popup-title {
    margin: 0;
    color: var(--color-text-default);
    font-family: var(--font-display);
    font-size: 1.375rem;
  }

  .popup-confirm {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-height: 44px;
    margin-top: 1.25rem;
    padding: 0.75rem 1rem;
    border: 0;
    border-radius: var(--radius-full);
    background: var(--color-background-action);
    color: var(--color-text-on-action);
    font-family: inherit;
    font-size: var(--text-base);
    font-weight: var(--weight-bold);
    cursor: pointer;
  }

  .popup-confirm:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .popup-description {
    margin: 0.75rem 0 0;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    line-height: 1.6;
  }

  .popup-values {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    margin-top: 0.75rem;
  }

  .popup-detail-row {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .popup-detail-row .popup-more {
    flex-shrink: 0;
    margin: 0.75rem 0 0 auto;
  }

  .popup-metric {
    display: inline-flex;
    align-items: baseline;
    gap: 0.35rem;
  }

  .popup-metric-label {
    color: var(--color-text-muted);
    font-size: 0.6875rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .popup-metric-value {
    color: var(--color-text-default);
    font-size: 0.9375rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .popup-more {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 44px;
    margin-top: 0.5rem;
    color: var(--color-text-link);
    font-size: 0.875rem;
    font-weight: 700;
    text-decoration: none;
  }

  .popup-more:hover {
    text-decoration: underline;
  }

  .popup-more:focus-visible {
    border-radius: 4px;
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .popup-more svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }

  @media (min-width: 1024px) {
    .popup-card {
      inset: 0;
      width: min(420px, calc(100vw - 2rem));
      height: fit-content;
      margin: auto;
      border-bottom: 1px solid var(--color-border-default);
      border-radius: 18px;
    }

    .popup-content {
      padding: 1.25rem 1.5rem 1.5rem;
    }

    .popup-grab {
      display: none;
    }
  }

  @media (min-width: 480px) {
    .page-content {
      padding: 1.25rem 0.75rem 2.5rem;
    }

    .section {
      width: calc(100% - 1rem);
      margin-inline: 0.5rem;
      padding: 1rem 0.75rem;
    }

    .variety-back-btn {
      max-width: calc(100% - 1rem);
      margin-inline: 0.5rem;
    }

    .variety-subtitle {
      margin-inline: 1rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .preview-butterfly {
      animation: none;
      transform: translateY(-50%);
    }

    .preview-surface {
      transition: none;
    }
  }

  @media (max-width: 1023px) {
    .hamburger-btn {
      display: flex;
    }

    .header-row {
      gap: 0.25rem;
      padding: 0.65rem 1rem;
    }

    h1 {
      min-width: max-content;
      overflow: visible;
      font-size: 1.25rem;
      line-height: 1.25;
      text-overflow: clip;
      white-space: nowrap;
    }

    .header-row > .mobile-preview-row {
      width: auto;
      min-width: 0;
      max-width: 8.75rem;
      min-height: 40px;
      flex: 1 1 0;
    }
  }

  @media (max-width: 767px) {
    .header-row {
      display: grid;
      grid-template-columns: 36px max-content minmax(0, 1fr) minmax(0, 6.25rem) auto;
      gap: 0.35rem;
      padding: 0.6rem 0.5rem;
    }

    .hamburger-btn {
      grid-row: 1;
      grid-column: 1;
    }

    h1 {
      grid-row: 1;
      grid-column: 2;
    }

    .mobile-preview-row {
      grid-row: 1;
      grid-column: 4;
    }

    .history-actions {
      grid-row: 1;
      grid-column: 5;
    }

    .mobile-preview-row .mobile-preview-btn {
      max-width: none;
      min-height: 38px;
      padding-inline: 0.45rem;
      font-size: 0.75rem;
    }

    .preview-header {
      gap: 0.25rem;
      padding-inline: 0.5rem;
    }
  }

  @media (max-width: 479px) {
    .header-row {
      grid-template-columns: 36px max-content minmax(0, 1fr) auto;
    }

    .hamburger-btn {
      grid-column: 1;
    }

    h1 {
      grid-column: 2;
    }

    .history-actions {
      grid-row: 1;
      grid-column: 4;
      justify-self: end;
    }

    .header-row > .mobile-preview-row {
      grid-row: 2;
      grid-column: 1 / -1;
      width: 100%;
      max-width: none;
      justify-content: center;
      margin-top: 0.15rem;
    }

    .mobile-preview-row .mobile-preview-btn {
      width: min(75%, 18rem);
      min-height: 44px;
      font-size: 0.8125rem;
    }
  }

  @media (max-width: 1023px) {
    /* On phones the Why screen is full screen, over the preview header too. */
    .why-layer {
      position: fixed;
      z-index: 5;
      height: 100dvh;
    }

    .mobile-preview-open .controls-column {
      opacity: 0;
      pointer-events: none;
    }

    .mobile-preview-open .feed-column {
      position: fixed;
      inset: 0;
      z-index: 400;
      display: flex;
      flex-direction: column;
      height: 100dvh;
    }
  }

  @media (min-width: 1024px) {
    :host,
    .settings-layout {
      height: 100dvh;
      min-height: 0;
      overflow: hidden;
    }

    .settings-layout {
      display: grid;
      grid-template-columns: minmax(28rem, 1.15fr) minmax(18rem, 0.85fr);
    }

    .controls-column {
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .feed-column {
      position: relative;
      display: flex;
      min-height: 0;
      flex-direction: column;
    }

    .preview-close {
      display: none;
    }

    .preview-mobile-primary-actions,
    .mobile-preview-row,
    .mobile-preview-btn {
      display: none;
    }

    .update-preview-btn {
      position: absolute;
      left: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transform: translateX(-50%);
    }

    .update-preview-btn.is-status:disabled {
      min-height: 0;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--color-text-default);
      font-size: 1.125rem;
      font-weight: 700;
      line-height: 1.1;
      box-shadow: none;
      cursor: default;
      opacity: 1;
    }

    .update-preview-btn.is-status.is-generating:disabled {
      padding-right: 1.75rem;
      cursor: progress;
    }
  }

  @media (max-width: 340px) {
    h1 {
      font-size: 1.125rem;
    }

    .mobile-preview-btn {
      padding-inline: 0.65rem;
      font-size: 0.8125rem;
    }

    .page-content {
      padding-inline: 0.25rem;
    }

    .section {
      width: 100%;
      margin-inline: 0;
      padding-inline: 0.5rem;
    }

    .tune-row,
    .preset-section {
      padding-inline: 0.5rem;
    }

    .control-card {
      padding-inline: 0.5rem;
    }
  }

  @media (max-width: 300px) {
    .header-row {
      grid-template-columns: 32px max-content minmax(0, 1fr) auto;
      gap: 0.125rem;
      padding: 0.4rem 0.375rem 0.5rem;
    }

    h1 {
      grid-row: 1;
      grid-column: 2;
      font-size: 1rem;
      text-align: left;
    }

    .history-actions {
      grid-row: 1;
      grid-column: 4;
      justify-self: end;
    }

    .mobile-preview-row .mobile-preview-btn {
      width: 75%;
      min-height: 42px;
      padding-inline: 0.35rem;
      font-size: 0.75rem;
    }

    .hamburger-btn {
      width: 32px;
    }
  }
`;
