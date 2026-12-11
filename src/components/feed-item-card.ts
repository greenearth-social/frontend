import { MobxLitElement } from "@adobe/lit-mobx";
import { html, css, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { FeedItemView } from "../models/feed-debug-snapshot";
import type { AlgorithmId } from "../constants/algorithms";
import { getRootStore } from "../main";
import { explainPost, type ExplainContext } from "../models/post-explanation";
import { compactRelativeTime } from "../utils/relative-time";
import { countedMediaLabels } from "../utils/media-labels";
import { generatorPresentation } from "./generator-presentation";
import { postMediaStyles, renderPostAvatar, renderPostGallery } from "./post-media";
import { postMeterStyles, renderMeter } from "./post-meter";

@customElement("feed-item-card")
export class FeedItemCard extends MobxLitElement {
  @property({ type: Object }) item: FeedItemView | null = null;
  @property({ attribute: false }) algorithmId: AlgorithmId | null = null;
  /**
   * What the Source / Tone / Politics boxes need beyond the post: the load's
   * top rank score and source diagnostics. The host builds it once for every
   * card. Without it the boxes still show what the post itself records.
   */
  @property({ attribute: false }) context: ExplainContext | null = null;

  @state() private failedImageUrls = new Set<string>();

  static styles = css`
    ${postMediaStyles}
    ${postMeterStyles}
    :host {
      display: block;
    }
    .card {
      background: var(--color-background-surface);
      border: 1px solid var(--color-border-default);
      border-radius: 1rem;
      padding: 0.75rem;
      max-width: 100%;
      min-width: 0;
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
    .explain-section {
      margin-top: 0.75rem;
      padding-top: 0.625rem;
      border-top: 1px solid var(--color-border-default);
    }
    .boxes {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
      gap: 0.5rem;
    }
    .boxes.source-only {
      grid-template-columns: minmax(0, 1fr);
    }
    .box {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-width: 0;
      padding: 0.625rem;
      border-radius: 0.75rem;
      background: var(--bluesky-bg);
      overflow-wrap: anywhere;
    }
    .box-source {
      grid-column: 1;
      grid-row: 1;
    }
    .box-tone {
      grid-column: 2;
      grid-row: 1 / 3;
    }
    .box-politics {
      grid-column: 1;
      grid-row: 2;
    }
    .box-title {
      font-size: 0.65625rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-text-muted);
    }
    .rk {
      display: flex;
      flex-direction: column;
      gap: 0.1875rem;
      min-width: 0;
    }
    .rk .meter-row,
    .rk .meter {
      margin-top: 0;
    }
    .rk .meter-row {
      flex-wrap: wrap;
      font-size: 0.78125rem;
    }
    .rk .meter-row span:last-child:not(:first-child) {
      color: var(--color-text-link);
    }
    .box-note {
      font-size: 0.78125rem;
      color: var(--color-text-muted);
    }
    .source-chip {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      gap: 0.375rem;
      max-width: 100%;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      background: var(--color-background-chip);
      color: var(--color-text-default);
      font-size: 0.6875rem;
      font-weight: 700;
    }
    .source-dot {
      flex: none;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
    }
    @media (min-width: 640px) {
      .boxes {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      }
      .boxes.source-only {
        grid-template-columns: minmax(0, 1fr);
      }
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

        <div class="explain-section">
          ${this.#renderBoxes(i)}
          <div class="why-row">
            <button class="why-btn" type="button" @click=${this.#openWhy}>
              <span>Full explanation</span><span aria-hidden="true">›</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // Source, Tone and Politics at a glance. The words and meters come from
  // explainPost, so they always match the "Why am I seeing this post?" screen.
  #renderBoxes(item: FeedItemView): TemplateResult {
    const { source, tone, politics } = explainPost(item, this.context ?? this.#fallbackContext());
    const presentation = source.primary ? generatorPresentation(source.primary) : null;

    const sourceBox = html`<div class="box box-source">
      <span class="box-title">Source</span>
      ${
        presentation
          ? html`<span class="source-chip"
              ><span class="source-dot" style=${`background: ${presentation.color};`}></span
              >${presentation.label}</span
            >`
          : html`<span class="box-note">Not recorded</span>`
      }
    </div>`;
    // Random isn't ranked, so it has no Tone or Politics.
    if (!tone || !politics) {
      return html`<div class="boxes source-only">${sourceBox}</div>`;
    }

    return html`<div class="boxes">
      ${sourceBox}
      <div class="box box-tone">
        <span class="box-title">Tone</span>
        ${
          tone.engaging || tone.constructive
            ? html`
                ${
                  tone.engaging
                    ? html`<div class="rk">
                        ${renderMeter("Engaging", tone.engaging, "var(--color-data-ranker-engaging)")}
                      </div>`
                    : nothing
                }
                ${
                  tone.constructive
                    ? html`<div class="rk">
                        ${renderMeter(
                          "Constructive",
                          tone.constructive,
                          "var(--color-data-ranker-constructive)",
                        )}
                      </div>`
                    : nothing
                }
              `
            : html`<span class="box-note">Not recorded</span>`
        }
      </div>
      <div class="box box-politics">
        <span class="box-title">Politics</span>
        <div class="rk">
          ${
            politics.percent === null
              ? html`<span class="box-note">Not rated</span>`
              : renderMeter(
                  null,
                  { level: politics.level ?? "", percent: politics.percent },
                  "var(--color-data-neutral)",
                )
          }
        </div>
      </div>
    </div>`;
  }

  #fallbackContext(): ExplainContext {
    return {
      algorithmId: this.algorithmId,
      topRankScore: null,
      generatorDiagnostics: [],
      supportsPolitics: true,
    };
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
