import { css } from "lit";

export const layoutStyles = css`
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

  .preview-update-status {
    margin: 0 auto;
    color: var(--color-text-default);
    font-size: 0.875rem;
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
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
    opacity: 1;
    transition: opacity 180ms ease;
  }

  .preview-viewport.is-generating .preview-surface {
    opacity: 0.24;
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

  /* The empty live region stays in the page without the paragraph's margins. */
  .preview-moves:empty {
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
  .header-row h2 {
    flex: 1;
    margin: 0;
    color: var(--color-text-default);
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 700;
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
`;
