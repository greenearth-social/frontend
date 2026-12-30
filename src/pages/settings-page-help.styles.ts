import { css } from "lit";

export const helpStyles = css`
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

    .controls-column {
      transition: none !important;
    }
  }
`;
