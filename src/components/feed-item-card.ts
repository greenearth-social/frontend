import { MobxLitElement } from "@adobe/lit-mobx";
import { html, css, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { FeedItemView } from "../models/feed-debug-snapshot";
import type { AlgorithmId } from "../constants/algorithms";
import { getRootStore } from "../main";
import { compactRelativeTime } from "../utils/relative-time";
import { countedMediaLabels } from "../utils/media-labels";
import { postMediaStyles, renderPostAvatar, renderPostGallery } from "./post-media";
import "./rank-scores-chart";

@customElement("feed-item-card")
export class FeedItemCard extends MobxLitElement {
  @property({ type: Object }) item: FeedItemView | null = null;
  @property({ attribute: false }) algorithmId: AlgorithmId | null = null;
  @property({ type: Number }) engagingInfluence = 0.5;
  @property({ type: Number }) constructiveInfluence = 0.5;

  @state() private failedImageUrls = new Set<string>();

  static styles = css`
    ${postMediaStyles}
    :host {
      display: block;
      margin: 0.5rem 0.75rem 0.5rem 1.5rem;
    }
    .card {
      background: var(--bluesky-bg-card);
      border: 1px solid var(--bluesky-border);
      border-radius: 0.75rem;
      padding: 0.75rem 1rem;
      transition: background 0.15s;
      max-width: 100%;
    }
    .card:hover {
      background: var(--color-background-post-hover);
    }
    .author-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .author-info {
      min-width: 120px;
      flex: 1;
    }
    .display-name {
      font-weight: 700;
      font-size: 0.9375rem;
      color: var(--bluesky-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .handle {
      font-size: 0.8125rem;
      color: var(--bluesky-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .post-time::before {
      content: " · ";
    }
    .avatar-placeholder {
      background: var(--bluesky-brand);
      color: var(--color-text-on-accent);
    }
    .author-actions {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .content-badge {
      font-size: 0.75rem;
      padding: 0.25rem 0.625rem;
      border-radius: 9999px;
      background: var(--color-background-chip);
      color: var(--bluesky-text);
      font-weight: 500;
      white-space: nowrap;
    }
    .bluesky-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2rem;
      height: 2rem;
      border-radius: 9999px;
      font-size: 1rem;
      color: var(--color-bluesky);
      background: transparent;
      border: 1.5px solid var(--color-bluesky);
      cursor: pointer;
      text-decoration: none;
      transition:
        background 0.15s,
        color 0.15s;
      flex-shrink: 0;
    }
    .bluesky-btn:hover {
      background: var(--color-background-surface-hover);
    }
    .bluesky-btn wa-icon {
      font-size: 0.875rem;
    }
    .post-body-container {
      container: post-card / inline-size;
    }
    .post-body {
      display: grid;
      gap: 1rem;
      margin-top: 0.75rem;
      min-width: 0;
    }
    .media-tile {
      background: var(--bluesky-bg);
      color: var(--bluesky-text-secondary);
    }
    a.media-tile:hover {
      background: var(--color-background-post-hover);
    }
    .post-content {
      min-width: 0;
      font-size: 0.9375rem;
      line-height: 1.45;
      color: var(--bluesky-text);
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    @container post-card (min-width: 640px) {
      .post-body.has-images-and-text {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
      }
    }
    .chart-section {
      margin-top: 0.75rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--bluesky-border);
    }
    .why-row {
      display: flex;
      justify-content: flex-end;
      margin-top: 0.25rem;
    }
    .why-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-height: 44px;
      padding: 0 0.25rem;
      border: 0;
      border-radius: 0.5rem;
      background: transparent;
      color: var(--color-text-link);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;
    }
    .why-btn:hover span {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .why-btn:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
  `;

  render() {
    if (!this.item) return html``;

    const i = this.item;
    const handle = i.author.startsWith("@") ? i.author : `@${i.author}`;
    const displayName = i.displayName || handle;
    const postAge = compactRelativeTime(i.createdAt);
    const mediaLabels = countedMediaLabels(i).filter((label) => !/^\d+ images?$/i.test(label));
    const hasText = i.content.trim().length > 0;

    return html`
      <div class="card">
        <div class="author-row">
          ${renderPostAvatar(i.avatarUrl, displayName)}
          <div class="author-info">
            <div class="display-name">${displayName}</div>
            <div class="handle">
              ${handle}${
                postAge
                  ? html`<time class="post-time" datetime=${i.createdAt}>${postAge}</time>`
                  : ""
              }
            </div>
          </div>
          <div class="author-actions">
            ${mediaLabels.map((label) => html`<span class="content-badge">${label}</span>`)}
            ${
              i.postUrl
                ? html`
                    <a
                      href=${i.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="bluesky-btn"
                      title="Open in Bluesky"
                      @click=${this.#handleBlueskyClick}
                    >
                      <wa-icon name="bluesky" library="app"></wa-icon>
                    </a>
                  `
                : ""
            }
          </div>
        </div>

        ${
          i.imageUrls.length > 0 || hasText
            ? html`<div class="post-body-container">
                <div
                  class="post-body ${i.imageUrls.length > 0 && hasText ? "has-images-and-text" : ""}"
                >
                  ${renderPostGallery({
                    imageUrls: i.imageUrls,
                    displayName,
                    failedUrls: this.failedImageUrls,
                    tileHref: i.postUrl,
                    onTileClick: this.#handleBlueskyClick,
                    onImageError: (url) => {
                      this.failedImageUrls = new Set([...this.failedImageUrls, url]);
                    },
                  })}
                  ${hasText ? html`<p class="post-content">${i.content}</p>` : nothing}
                </div>
              </div>`
            : nothing
        }

        <div class="chart-section">
          <rank-scores-chart
            .item=${this.item}
            .algorithmId=${this.algorithmId}
            .engagingInfluence=${this.engagingInfluence}
            .constructiveInfluence=${this.constructiveInfluence}
          ></rank-scores-chart>
          <div class="why-row">
            <button class="why-btn" type="button" @click=${this.#openWhy}>
              <span>Full explanation</span><span aria-hidden="true">›</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /** Asks the host to open "Why am I seeing this post?" for this post. */
  #openWhy = (): void => {
    if (!this.item) return;
    this.dispatchEvent(
      new CustomEvent("open-why", {
        bubbles: true,
        composed: true,
        detail: { uri: this.item.atUri },
      }),
    );
  };

  protected willUpdate(changedProperties: PropertyValues<this>) {
    super.willUpdate(changedProperties);
    if (changedProperties.has("item")) this.failedImageUrls = new Set();
  }

  #handleBlueskyClick = (event: Event): void => {
    event.stopPropagation();
    const item = this.item;
    if (!item) return;

    const root = getRootStore();
    const requestId = root?.feedStore.currentRequestId;
    const feedName = requestId
      ? root.feedStore.feedList.find((feed) => feed.requestId === requestId)?.feedName
      : undefined;
    root?.services.analyticsService.capture("postOpenedInBluesky", {
      item_uri: item.atUri,
      feed_name: feedName ?? "unknown",
      final_position: item.finalPosition,
    });
  };

  private _loggedAtUri: string | null = null;

  updated(_changedProperties: Map<string, unknown>) {
    super.updated(_changedProperties);
    if (this.item && this.item.atUri !== this._loggedAtUri) {
      this._loggedAtUri = this.item.atUri;
      console.groupCollapsed(`[feed-item-card] ${this.item.author} — generators & model scores`);
      console.log("atUri:", this.item.atUri);
      console.log("generators:", JSON.stringify(this.item.generators));
      console.log("modelScores:", JSON.stringify(this.item.modelScores));
      console.groupEnd();
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "feed-item-card": FeedItemCard;
  }
}
