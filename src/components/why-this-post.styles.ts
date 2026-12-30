import { css } from "lit";
import { postMediaStyles } from "./post-media";
import { postMeterStyles } from "./post-meter";

export const whyThisPostStyles = css`
    ${postMediaStyles}
    :host {
      display: block;
      min-width: 0;
    }
    * {
      box-sizing: border-box;
    }
    .screen {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      min-width: 0;
      padding: 0.5rem 0.75rem 2rem;
      color: var(--color-text-default);
    }
    .screen-title {
      /* The full width of the screen, so the title wraps only when it can't fit. */
      align-self: stretch;
      min-width: 0;
      margin: 0;
      font-size: inherit;
      font-weight: inherit;
      line-height: inherit;
    }
    .back-btn {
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
    .back-btn wa-icon {
      flex: none;
      font-size: 1rem;
    }
    .back-btn span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .back-btn:hover {
      background: var(--color-background-surface-hover);
    }

    /* The post */
    .post {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      min-width: 0;
      padding: 0.75rem;
      border: 1px solid var(--color-border-default);
      border-radius: 1rem;
      background: var(--color-background-surface);
    }
    .post-head {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      min-width: 0;
    }
    .avatar,
    .avatar-placeholder {
      width: 36px;
      height: 36px;
    }
    .avatar-placeholder {
      background: var(--bluesky-brand);
      color: var(--color-text-on-accent);
      font-size: 0.8125rem;
    }
    .post-who {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      line-height: 1.3;
    }
    .post-name {
      overflow: hidden;
      color: var(--color-text-default);
      font-size: 0.9063rem;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .post-handle {
      overflow: hidden;
      color: var(--color-text-muted);
      font-size: 0.7813rem;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .post-time::before {
      content: " · ";
    }
    .bluesky-btn {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border: 1.5px solid var(--color-bluesky);
      border-radius: 9999px;
      color: var(--color-bluesky);
      text-decoration: none;
    }
    .bluesky-btn:hover {
      background: var(--color-background-surface-hover);
    }
    .bluesky-btn wa-icon {
      font-size: 0.875rem;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }
    .badge {
      padding: 0.25rem 0.625rem;
      border-radius: 9999px;
      background: var(--color-background-chip);
      color: var(--color-text-default);
      font-size: 0.75rem;
      font-weight: 500;
    }
    .media-tile {
      background: var(--bluesky-bg);
      color: var(--color-text-muted);
    }
    .video-thumb {
      position: relative;
      display: block;
      width: 100%;
      max-height: 320px;
      overflow: hidden;
      border-radius: 0.5rem;
    }
    .video-thumb img {
      display: block;
      width: 100%;
      max-height: 320px;
      object-fit: contain;
      background: var(--bluesky-bg);
    }
    .link-card {
      min-width: 0;
      padding: 0.625rem 0.75rem;
      border: 1px solid var(--color-border-default);
      border-radius: 0.75rem;
    }
    .link-card-title {
      margin: 0;
      font-size: 0.875rem;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .link-card-text {
      margin: 0.125rem 0 0;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      overflow-wrap: anywhere;
    }
    .post-text {
      min-width: 0;
      margin: 0;
      color: var(--color-text-default);
      font-size: 0.875rem;
      line-height: 1.45;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    /* Match score */
    .score {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.5rem;
      min-width: 0;
    }
    .score-number {
      font-family: var(--font-display);
      font-size: 2.125rem;
      font-weight: 700;
      line-height: 1;
    }
    .score-label {
      color: var(--color-text-muted);
      font-size: 0.8125rem;
    }
    .score-info-btn,
    .info-icon {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 1.5px solid var(--color-text-muted);
      border-radius: 9999px;
      background: transparent;
      color: var(--color-text-muted);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1;
    }
    .score-info-btn {
      align-self: center;
      position: relative;
      cursor: pointer;
    }
    /* A 44px tap area around the 22px circle. */
    .score-info-btn::before {
      content: "";
      position: absolute;
      inset: -11px;
    }

    /* Steps */
    .step {
      min-width: 0;
      padding-top: 0.875rem;
      border-top: 1px solid var(--color-border-default);
    }
    .step-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.25rem 0.625rem;
    }
    .step-title {
      margin: 0 0 0.1875rem;
      font-size: 0.875rem;
      font-weight: 700;
    }
    .effect {
      font-size: 0.7813rem;
      font-weight: 700;
      white-space: nowrap;
    }
    .effect-raised {
      color: var(--color-text-success);
    }
    .effect-lowered,
    .effect-hidden {
      color: var(--color-text-danger);
    }
    .effect-none {
      color: var(--color-text-muted);
      font-weight: 600;
    }
    .step-text {
      min-width: 0;
      margin: 0.375rem 0 0;
      color: var(--color-text-default);
      font-size: 0.8125rem;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .step-text.muted {
      color: var(--color-text-muted);
    }
    ${postMeterStyles}
    .settings {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      margin-top: 0.375rem;
    }
    .setting-link {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 0.375rem;
      min-height: 44px;
      max-width: 100%;
      padding: 0.125rem 0;
      border: 0;
      background: none;
      color: var(--color-text-muted);
      font: inherit;
      font-size: 0.8125rem;
      text-align: left;
      cursor: pointer;
    }
    .setting-link b {
      min-width: 0;
      color: var(--color-text-link);
      font-weight: 600;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 3px;
      overflow-wrap: anywhere;
    }
    .setting-link i {
      color: var(--color-text-link);
      font-size: 0.9375rem;
      font-style: normal;
      line-height: 1;
    }
    .setting-link:hover b {
      text-decoration-thickness: 2px;
    }
    .back-btn:focus-visible,
    .bluesky-btn:focus-visible,
    .score-info-btn:focus-visible,
    .setting-link:focus-visible,
    .popup-confirm:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .missing {
      padding: 1rem;
      color: var(--color-text-muted);
      font-size: 0.875rem;
      line-height: 1.45;
    }

    /* The "i" explanation: a bottom sheet, and a centred dialog from 1024px. */
    .popup-card {
      position: fixed;
      inset: auto 0 0;
      z-index: 100;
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
    .popup-content {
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
      font-family: var(--font-display);
      font-size: 1.375rem;
    }
    .popup-content p {
      margin: 0.75rem 0 0;
      color: var(--color-text-default);
      font-size: 0.875rem;
      line-height: 1.45;
    }
    .popup-content p.closing {
      padding-top: 0.625rem;
      border-top: 1px solid var(--color-border-default);
    }
    .popup-confirm {
      display: block;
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
    @media (min-width: 1024px) {
      .popup-card {
        inset: 0;
        width: min(420px, calc(100vw - 2rem));
        border-bottom: 1px solid var(--color-border-default);
        border-radius: 18px;
      }
    }
  `;
