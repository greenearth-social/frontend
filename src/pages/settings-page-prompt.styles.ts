import { css } from "lit";

export const promptStyles = css`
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
`;
