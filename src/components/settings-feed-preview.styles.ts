import { css } from "lit";
import { postMediaStyles } from "./post-media";

export const settingsFeedPreviewStyles = css`
    ${postMediaStyles}

    :host {
      display: block;
      min-height: 100%;
      color: var(--color-text-default);
    }

    .status {
      display: grid;
      min-height: 15rem;
      place-items: center;
      padding: 2rem;
      color: var(--color-bluesky-text-secondary);
      text-align: center;
    }

    .feed {
      display: grid;
      gap: 0.5rem;
      padding: 0.75rem;
    }

    .pagination {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      padding: 0.25rem 0.75rem 1rem;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .page-button {
      display: inline-grid;
      min-width: 2.75rem;
      min-height: 2.75rem;
      place-items: center;
      padding: 0;
      border: 1px solid var(--color-bluesky-pill-border);
      border-radius: 999px;
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text);
      font-family: inherit;
      cursor: pointer;
    }

    .page-button:hover:not(:disabled),
    .page-button:focus-visible {
      background: var(--color-background-post-hover);
    }

    .page-button:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .page-button:disabled {
      cursor: default;
      opacity: 0.4;
    }

    .page-button wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    .card {
      position: relative;
      box-sizing: border-box;
      display: block;
      overflow: hidden;
      min-height: 4.375rem;
      padding: 0.75rem;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.875rem;
      background: transparent;
      color: var(--color-bluesky-text);
      font-family: var(--font-bluesky);
      opacity: 1;
      text-decoration: none;
      transition: opacity 450ms ease;
      will-change: transform, opacity;
    }

    .card.linked {
      cursor: pointer;
    }

    .card.linked:hover,
    .card.linked:has(.card-link:focus-visible) {
      background: var(--color-background-post-hover);
    }

    /* The link covers the whole card, so a click anywhere opens the post. The
       "Why? ›" button sits above it; a button cannot be nested in a link. */
    .card-link {
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }

    .card-link:focus-visible {
      outline: var(--focus-ring);
      outline-offset: calc(var(--focus-ring-offset) * -1);
    }

    .metadata {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 0.5rem;
      line-height: 1.25rem;
    }

    .avatar-placeholder {
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text);
    }

    .identity {
      display: grid;
      min-width: 0;
      flex: 1;
    }

    .author {
      overflow: hidden;
      color: var(--color-bluesky-text);
      font-size: 0.875rem;
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .byline {
      display: flex;
      min-width: 0;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.8125rem;
    }

    .handle {
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .post-time {
      flex: none;
      white-space: pre;
    }

    .post-time::before {
      content: " · ";
    }

    .card.partial {
      border-style: dashed;
    }

    .card.partial .author {
      color: var(--color-text-muted);
    }

    .engagement {
      display: flex;
      min-height: 1.25rem;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 1.25rem;
      margin-top: 0.625rem;
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .count {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }

    .count wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    /* Movement chip and "Why? ›" in one pill at the end of the row. */
    .rank-pill {
      position: relative;
      z-index: 1;
      display: inline-flex;
      min-width: 0;
      flex: none;
      align-items: center;
      margin-left: auto;
      padding: 0.125rem 0.625rem;
      border: 1px solid var(--color-bluesky-pill-border);
      border-radius: 999px;
      background: var(--color-bluesky-pill);
    }

    .pill-sep {
      margin: 0 0.4rem;
      color: var(--color-text-muted);
      font-weight: 700;
    }

    .why-btn {
      position: relative;
      padding: 0;
      border: 0;
      background: none;
      color: var(--color-text-link);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 700;
      cursor: pointer;
    }

    /* A 44px-high tap area without making the pill taller. */
    .why-btn::after {
      position: absolute;
      inset: -0.875rem -0.5rem;
      content: "";
    }

    .why-btn:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }

    .movement {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 0.125rem;
      color: var(--color-text-muted);
      font-size: 0.6875rem;
      font-variant-numeric: tabular-nums;
      font-weight: 700;
    }

    .movement wa-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }

    .movement.up {
      color: var(--color-text-success);
    }

    .movement.down {
      color: var(--color-text-danger);
    }

    .movement.new {
      color: var(--color-text-link);
    }

    .post-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.625rem;
      margin-top: 0.5rem;
    }

    .post-text {
      margin: 0;
      color: var(--color-bluesky-text);
      font-size: 0.875rem;
      line-height: 1.25rem;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .media-tile {
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text-secondary);
    }

    .video-box,
    .link-image {
      position: relative;
      display: grid;
      overflow: hidden;
      width: 100%;
      place-items: center;
    }

    .video-box {
      box-sizing: border-box;
      aspect-ratio: 16 / 9;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.5rem;
      background: var(--color-bluesky-bg);
    }

    .video-thumbnail,
    .link-image img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .video-thumbnail {
      filter: brightness(0.75);
    }

    .video-label {
      position: relative;
      padding: 0.375rem 0.75rem;
      border-radius: 999px;
      background: var(--color-bluesky-bg);
      color: var(--color-bluesky-text);
      font-size: 0.8125rem;
      font-weight: 700;
    }

    .link-card {
      overflow: hidden;
      border: 1px solid var(--color-bluesky-line);
      border-radius: 0.5rem;
    }

    .link-image {
      aspect-ratio: 1.91 / 1;
      background: var(--color-bluesky-pill);
      color: var(--color-bluesky-text-secondary);
    }

    .link-details {
      display: grid;
      gap: 0.125rem;
      padding: 0.5rem 0.75rem;
      overflow-wrap: anywhere;
    }

    .link-title {
      color: var(--color-bluesky-text);
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1.125rem;
    }

    .link-site {
      color: var(--color-bluesky-text-secondary);
      font-size: 0.75rem;
    }

    .fade-out .card.removed {
      opacity: 0;
      transition-delay: var(--removal-delay, 0ms);
    }

    .move .card.new {
      opacity: 0;
    }

    .fade-in .card.new {
      animation: reveal-card 450ms ease both;
      animation-delay: var(--reveal-delay, 0ms);
    }

    @keyframes reveal-card {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }

    @media (max-width: 1023px) {
      /* A tap anywhere on a card opens "Why?", which has "Open in Bluesky":
         one tab stop per post. */
      .card-link {
        display: none;
      }

      .rank-pill,
      .why-btn {
        position: static;
      }

      .why-btn::after {
        z-index: 1;
        inset: 0;
      }

      .pagination {
        gap: 0.5rem;
      }

      .page-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.25rem;
        padding: 0 0.75rem;
      }

      /* "‹ Prev", "Page n of N", "Next ›". */
      .page-button.previous::after {
        content: "Prev";
      }

      .page-button.next::before {
        content: "Next";
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .card {
        transition: none;
      }
    }
  `;
