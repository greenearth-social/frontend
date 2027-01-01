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

  /* The title and one message, the same in both layouts. Its size follows its
     own width, never the message, so the title stays put. */
  .preview-header {
    position: relative;
    flex: none;
    height: 60px;
    padding: 0 0.5rem;
    border-bottom: 1px solid var(--color-bluesky-line);
    box-sizing: border-box;
    background: var(--color-bluesky-bg);
    text-align: center;
    container-type: inline-size;
  }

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

  .history-btn:hover:not(:disabled) {
    border-color: var(--color-border-action);
    background: var(--color-background-surface-hover);
  }

  .history-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .history-btn:disabled {
    color: var(--color-text-muted);
    cursor: default;
    opacity: 0.5;
  }

  .history-btn:disabled {
    opacity: 0.4;
  }

  .preview-eyebrow {
    color: var(--color-text-muted);
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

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

  .preview-viewport {
    position: relative;
    min-height: 0;
    flex: 1;
  }

  /* The butterfly in the middle of what the preview shows. It blocks no click
     or scroll. */
  .preview-badge {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    pointer-events: none;
  }

  /* Only the way out fades: it appears, and comes back, at once. */
  .preview-badge.leaving {
    opacity: 0;
    transition: opacity 260ms ease;
  }

  .preview-badge-circle {
    display: grid;
    width: 72px;
    height: 72px;
    box-sizing: border-box;
    place-items: center;
    border: 1px solid var(--color-border-media);
    border-radius: 50%;
    background: var(--color-bluesky-pill);
    box-shadow: var(--shadow-menu);
  }

  .preview-badge img {
    width: 42px;
    height: 42px;
    object-fit: contain;
    animation: preview-badge-breathe 900ms cubic-bezier(0.45, 0, 0.55, 1) infinite;
  }

  @keyframes preview-badge-breathe {
    0%,
    100% {
      transform: scale(1.12);
    }

    50% {
      transform: scale(0.65);
    }
  }

  /* "Why? ›" screen. On desktop it covers the post list only; the header and
     the line stay usable. It scrolls by itself. */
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
    /* Updates leave the scroll position alone: scroll anchoring would follow a
       card that moves. */
    overflow-anchor: none;
  }

  .preview-surface {
    min-height: 100%;
  }

  .preview-message {
    margin-top: 2px;
    color: var(--color-bluesky-text-secondary);
    font-size: 0.75rem;
    line-height: 17px;
  }

  .preview-moves-hint,
  .preview-moves {
    margin: 0;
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

  h1,
  .header-row h2,
  h2.preview-title {
    flex: 1;
    margin: 0;
    color: var(--color-text-default);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 700;
  }

  /* As wide as its words, so it never lies under a header button. */
  .preview-header .preview-title {
    width: fit-content;
    margin: 5px auto 0;
    line-height: 27px;
  }

  .sheet-footer {
    display: flex;
    justify-content: center;
    padding: 0 0.75rem 1rem;
  }

  .back-to-bluesky {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    padding-inline: 0.75rem;
    border-radius: 0.375rem;
    color: var(--color-text-link);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .back-to-bluesky:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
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

  .prompt-card.thinking::after {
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
    .prompt-card.thinking::after {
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

  .prompt-remove-btn,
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

  .prompt-remove-btn {
    float: right;
    color: var(--color-text-default);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-left: 0.75rem;
    padding: 6px 0;
    border-radius: 999px;
    font-weight: 700;
    text-align: center;
    white-space: nowrap;
  }

  .prompt-remove-label {
    display: inline-flex;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    min-height: 32px;
    padding: 0.25rem 0.625rem;
    border-radius: 999px;
    background: var(--color-background-chip);
    transition: background-color 150ms ease;
  }

  .prompt-expand-btn {
    min-width: 5rem;
    margin-bottom: -0.375rem;
    text-align: left;
  }

  .prompt-remove-btn:hover:not(:disabled) .prompt-remove-label {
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

  .prompt-card .prompt-editor {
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

  .prompt-status,
  .preview-announcer {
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

    .preview-badge.leaving {
      transition: none;
    }

    .preview-badge img {
      animation: none;
    }

    .controls-column {
      transition: none !important;
    }
  }

  /* Phones: the preview is the page and the settings are a sheet over the
     bottom of it. Stacking: the sheet, then "Why?", then the menu drawer. */
  @media (max-width: 1023px) {
    :host {
      --sheet-height: 62dvh;
    }

    :host,
    .settings-layout {
      height: 100dvh;
      min-height: 0;
      overflow: hidden;
    }

    /* The feed ends at the sheet's top edge. */
    .feed-column {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      padding-bottom: var(--sheet-height);
      box-sizing: border-box;
    }

    .hamburger-btn {
      display: flex;
    }

    /* Level with the title; the message runs the full width under them. */
    .preview-header .hamburger-btn,
    .preview-header .settings-toggle {
      position: absolute;
      top: 0;
      height: 37px;
    }

    .preview-header .hamburger-btn {
      left: 0.5rem;
    }

    .preview-header .settings-toggle {
      right: 0.5rem;
    }

    .settings-toggle {
      position: relative;
      display: inline-flex;
      width: 36px;
      height: 36px;
      flex: none;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: var(--color-text-default);
      cursor: pointer;
    }

    /* A 44px tap area from the top of the header, around either button. */
    .preview-header .hamburger-btn::before,
    .preview-header .settings-toggle::before {
      position: absolute;
      top: 0;
      left: 50%;
      width: 44px;
      height: 44px;
      content: "";
      transform: translateX(-50%);
    }

    .settings-toggle wa-icon {
      width: 1.375rem;
      height: 1.375rem;
      font-size: 1.375rem;
    }

    /* Inside the button: outside it, the top of the screen would cut the ring. */
    .preview-header .hamburger-btn:focus-visible,
    .preview-header .settings-toggle:focus-visible {
      outline: var(--focus-ring);
      outline-offset: -3px;
    }

    .controls-column {
      position: fixed;
      z-index: 60;
      right: 6px;
      bottom: 0;
      left: 6px;
      height: var(--sheet-height);
      overflow-y: auto;
      overscroll-behavior: contain;
      padding-bottom: env(safe-area-inset-bottom);
      border: 1px solid var(--color-border-default);
      border-bottom: 0;
      border-radius: 20px 20px 0 0;
      box-shadow: var(--shadow-menu);
      transition: height 200ms ease;
    }

    /* Tucked: only the handle shows, and only it can take focus. */
    :host([sheet="tucked"]) {
      --sheet-height: calc(45px + env(safe-area-inset-bottom));
    }

    :host([sheet="tucked"]) .header-row,
    :host([sheet="tucked"]) .page-content,
    :host([sheet="tucked"]) .sheet-footer {
      display: none;
    }

    :host([sheet="tucked"]) .sticky-header {
      border-bottom: 0;
    }

    /* Tall: up to the header. The feed under it keeps its size. */
    :host([sheet="tall"]) .controls-column {
      height: calc(100dvh - 60px);
    }

    .header-row,
    .page-content,
    .sheet-footer {
      width: 100%;
      max-width: 560px;
      box-sizing: border-box;
      margin-inline: auto;
    }

    .header-row {
      gap: 0.25rem;
      padding: 0 1rem 0.5rem;
    }

    .page-content {
      min-height: 0;
      padding-bottom: 0.75rem;
    }

    .why-layer {
      position: fixed;
      z-index: 65;
      height: 100dvh;
    }

    .prompt-toast {
      bottom: calc(var(--sheet-height) + 0.5rem);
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

    /* With its 1px border, as high as the preview header beside it. */
    .header-row {
      box-sizing: border-box;
      min-height: 59px;
      padding-block: 0;
    }

    .feed-column {
      position: relative;
      display: flex;
      min-height: 0;
      flex-direction: column;
    }
  }

  @media (max-width: 340px) {
    h1,
    .header-row h2 {
      font-size: 1.125rem;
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
      gap: 0.125rem;
      padding-inline: 0.375rem;
    }

    h1,
    .header-row h2 {
      font-size: 1rem;
    }

    .hamburger-btn {
      width: 32px;
    }
  }

  /* A preview header under 356px (its 340px of content): the longest message
     takes two lines, so the lines are tighter. Last, to win over the rules
     above. */
  @container (max-width: 339.98px) {
    .preview-header .preview-title {
      margin-top: 2px;
      line-height: 26px;
    }

    .preview-message {
      margin-top: 0;
      line-height: 15px;
    }

    .preview-header .hamburger-btn,
    .preview-header .settings-toggle {
      height: 30px;
    }
  }
`;
