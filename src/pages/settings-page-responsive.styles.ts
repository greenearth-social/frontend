import { css } from "lit";

export const responsiveStyles = css`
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

    .preview-header {
      height: 60px;
      justify-content: flex-start;
      flex: none;
      gap: 0.25rem;
      padding-block: 0;
      padding-inline: 0.5rem;
    }

    .hamburger-btn {
      display: flex;
    }

    .preview-title {
      min-width: 0;
      flex: 1;
      text-align: center;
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

    /* 44px tap area around the 36px button. */
    .settings-toggle::before {
      position: absolute;
      inset: -4px;
      content: "";
    }

    .settings-toggle wa-icon {
      width: 1.375rem;
      height: 1.375rem;
      font-size: 1.375rem;
    }

    .settings-toggle:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .preview-title h1 {
      line-height: 1.25;
    }

    .preview-title .preview-update-status {
      min-height: 1.1em;
      color: var(--color-text-muted);
      font-size: 0.75rem;
      font-weight: 500;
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

    /* The loading spinner dims the feed but leaves it scrollable. */
    .preview-generation-overlay {
      pointer-events: none;
      touch-action: auto;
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
`;
