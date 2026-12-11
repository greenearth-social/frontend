import "@awesome.me/webawesome/dist/components/icon/icon.js";

import { LitElement, html, css, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import type { AlgorithmId } from "../constants/algorithms";
import type { FeedItemView, GeneratorDiagnostic } from "../models/feed-debug-snapshot";
import {
  explainPost,
  type Effect,
  type SettingControl,
  type ToneMeter,
} from "../models/post-explanation";
import {
  formatPenalty,
  formatPolitics,
  formatSourceDial,
  formatTone,
} from "../pages/settings-page-config";
import type { Preferences } from "../services/types";
import { countedMediaLabels } from "../utils/media-labels";
import { compactRelativeTime } from "../utils/relative-time";
import { sourceDialPosition } from "../utils/source-weight-math";
import { postMediaStyles, renderPostAvatar, renderPostGallery } from "./post-media";

export type WhyPreferences = Pick<
  Preferences,
  "sourceWeights" | "purpose" | "politics" | "authorPenalty" | "topicPenalty"
>;

const EFFECT_PARTS: Record<Effect, { arrow: string; word: string }> = {
  raised: { arrow: "↑", word: "Raised" },
  lowered: { arrow: "↓", word: "Lowered" },
  hidden: { arrow: "✕", word: "Hidden" },
  none: { arrow: "–", word: "No effect" },
};

const SETTING_LABELS: Record<SettingControl, string> = {
  source: "Your setting",
  tone: "Your setting",
  politics: "Your setting",
  author: "Same person again",
  topic: "Same topic again",
};

/**
 * "Why am I seeing this post?" for one post: the post, a match score and the
 * four steps that shaped it. It reads no store; the host passes everything in
 * and decides what Back and "Your setting ›" do.
 *
 * Events (all bubble and cross the shadow root):
 *   back                 Back was pressed
 *   open-setting         { control } a "Your setting ›" link was pressed
 *   bluesky-opened       { item } "Open in Bluesky" was followed
 */
@customElement("why-this-post")
export class WhyThisPost extends LitElement {
  @property({ attribute: false }) item: FeedItemView | null = null;
  /** The highest rank score among all items in the same load. */
  @property({ attribute: false }) topRankScore: number | null = null;
  @property({ attribute: false }) generatorDiagnostics: readonly GeneratorDiagnostic[] = [];
  @property({ attribute: false }) algorithmId: AlgorithmId | null = "your-feed";
  @property({ attribute: false }) preferences: WhyPreferences | null = null;
  /** Whether the feed has a Politics control. */
  @property({ type: Boolean }) supportsPolitics = true;

  @state() private scoreInfoOpen = false;
  @state() private failedImageUrls = new Set<string>();
  @query(".score-info-btn") private scoreInfoButton!: HTMLButtonElement | null;

  static styles = css`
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
    .meter-row {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      margin-top: 0.375rem;
      color: var(--color-text-muted);
      font-size: 0.75rem;
    }
    .meter {
      height: 8px;
      margin-top: 0.375rem;
      overflow: hidden;
      border-radius: 4px;
      background: var(--color-background-track);
    }
    .meter-fill {
      display: block;
      height: 100%;
      border-radius: 4px;
    }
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

  /** Puts keyboard focus on the back button, without scrolling. */
  async focusBack(): Promise<void> {
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLButtonElement>(".back-btn")?.focus({ preventScroll: true });
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("item")) {
      this.failedImageUrls = new Set();
      this.scoreInfoOpen = false;
    }
  }

  protected updated(changed: PropertyValues): void {
    if (changed.has("scoreInfoOpen") && this.scoreInfoOpen) {
      const dialog = this.renderRoot.querySelector<HTMLDialogElement>("dialog.popup-card");
      if (dialog && !dialog.open) {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
        dialog.querySelector<HTMLButtonElement>(".popup-confirm")?.focus();
      }
    }
  }

  render() {
    const item = this.item;
    if (!item) return nothing;

    const preferences = this.preferences;
    const explanation = explainPost(item, {
      algorithmId: this.algorithmId,
      topRankScore: this.topRankScore,
      generatorDiagnostics: this.generatorDiagnostics,
      supportsPolitics: this.supportsPolitics,
    });
    const { source, tone, politics, variety } = explanation;

    return html`
      <section class="screen" aria-label="Why am I seeing this post?">
        <h1 class="screen-title">
          <button
            class="back-btn"
            type="button"
            aria-label="Back from Why am I seeing this post?"
            @click=${() => {
              this.#emit("back");
            }}
          >
            <wa-icon library="app" name="chevron-left" aria-hidden="true"></wa-icon>
            <span>Why am I seeing this post?</span>
          </button>
        </h1>

        ${this.#renderPost(item)}
        ${explanation.showMatchScore ? this.#renderScore(explanation.matchScore) : nothing}

        <div class="step">
          ${this.#stepHead("Source", source.effect)}
          <p class="step-text">${source.text}</p>
          ${
            source.alsoFoundBy.length > 0
              ? html`<p class="step-text muted">Also found by ${source.alsoFoundBy.join(", ")}.</p>`
              : nothing
          }
          ${source.note ? html`<p class="step-text muted">${source.note}</p>` : nothing}
          ${this.#renderSettings(source.controls, preferences)}
        </div>

        ${
          tone
            ? html`<div class="step">
                ${this.#stepHead("Tone", tone.effect)}
                ${
                  tone.engaging || tone.constructive
                    ? html`<p class="step-text">This post rates:</p>
                        ${
                          tone.engaging
                            ? this.#renderMeter(
                                "Engaging",
                                tone.engaging,
                                "var(--color-data-ranker-engaging)",
                              )
                            : nothing
                        }
                        ${
                          tone.constructive
                            ? this.#renderMeter(
                                "Constructive",
                                tone.constructive,
                                "var(--color-data-ranker-constructive)",
                              )
                            : nothing
                        }`
                    : html`<p class="step-text">No ranker scores were recorded for this post.</p>`
                }
                ${this.#renderSettings(tone.controls, preferences)}
              </div>`
            : nothing
        }
        ${
          politics
            ? html`<div class="step">
                ${this.#stepHead("Politics", politics.effect)}
                <p class="step-text">${politics.text}</p>
                ${this.#renderSettings(politics.controls, preferences)}
              </div>`
            : nothing
        }
        ${
          variety
            ? html`<div class="step">
                ${this.#stepHead("Variety", variety.effect)}
                <p class="step-text">${variety.text}</p>
                ${this.#renderSettings(variety.controls, preferences)}
              </div>`
            : nothing
        }
      </section>
      ${this.scoreInfoOpen ? this.#renderScoreInfo() : nothing}
    `;
  }

  #renderPost(item: FeedItemView): TemplateResult {
    const handle = item.author.startsWith("@") ? item.author : `@${item.author}`;
    const displayName = item.displayName || handle;
    const age = compactRelativeTime(item.createdAt);
    const hasText = item.content.trim().length > 0;
    const badges = countedMediaLabels(item).filter((label) => !/^\d+ images?$/i.test(label));

    return html`
      <div class="post">
        <div class="post-head">
          ${renderPostAvatar(item.avatarUrl, displayName)}
          <div class="post-who">
            <span class="post-name">${displayName}</span>
            <span class="post-handle"
              >${handle}${
                age ? html`<time class="post-time" datetime=${item.createdAt}>${age}</time>` : ""
              }</span
            >
          </div>
          ${
            item.postUrl
              ? html`<a
                  class="bluesky-btn"
                  href=${item.postUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open in Bluesky (opens in a new tab)"
                  title="Open in Bluesky"
                  @click=${() => {
                    this.#emit("bluesky-opened", { item });
                  }}
                >
                  <wa-icon name="bluesky" library="app" aria-hidden="true"></wa-icon>
                </a>`
              : nothing
          }
        </div>
        ${
          badges.length > 0
            ? html`<div class="badges">
                ${badges.map((label) => html`<span class="badge">${label}</span>`)}
              </div>`
            : nothing
        }
        ${renderPostGallery({
          imageUrls: item.imageUrls,
          displayName,
          failedUrls: this.failedImageUrls,
          tileHref: null,
          onImageError: (url) => {
            this.failedImageUrls = new Set([...this.failedImageUrls, url]);
          },
        })}
        ${
          item.imageUrls.length === 0 && item.videoThumbnailUrl
            ? html`<div class="video-thumb">
                <img
                  src=${item.videoThumbnailUrl}
                  alt=${`Video thumbnail from ${displayName}'s post`}
                  width="640"
                  height="360"
                  loading="lazy"
                />
              </div>`
            : nothing
        }
        ${
          item.linkCard
            ? html`<div class="link-card">
                <p class="link-card-title">${item.linkCard.title || item.linkCard.url}</p>
                ${
                  item.linkCard.description
                    ? html`<p class="link-card-text">${item.linkCard.description}</p>`
                    : nothing
                }
              </div>`
            : nothing
        }
        ${hasText ? html`<p class="post-text">${item.content}</p>` : nothing}
      </div>
    `;
  }

  #renderScore(score: number | null): TemplateResult {
    return html`
      <div class="score">
        ${
          score === null
            ? html`<span class="score-label">Not scored</span>`
            : html`<span class="score-number">${String(score)}</span>
                <span class="score-label">Match score out of 100</span>`
        }
        <button
          class="score-info-btn"
          type="button"
          aria-label="About the match score"
          aria-haspopup="dialog"
          @click=${() => {
            this.scoreInfoOpen = true;
          }}
        >
          i
        </button>
      </div>
    `;
  }

  #stepHead(title: string, effect: Effect): TemplateResult {
    const { arrow, word } = EFFECT_PARTS[effect];
    return html`
      <div class="step-head">
        <h2 class="step-title">${title}</h2>
        <span class="effect effect-${effect}"
          ><span aria-hidden="true">${arrow}</span> ${word}</span
        >
      </div>
    `;
  }

  #renderMeter(label: string, meter: ToneMeter, color: string): TemplateResult {
    return html`
      <div class="meter-row"><span>${label}</span> <span>${meter.level}</span></div>
      <div class="meter" aria-hidden="true">
        <span
          class="meter-fill"
          style=${`width: ${String(meter.percent)}%; background: ${color};`}
        ></span>
      </div>
    `;
  }

  #renderSettings(
    controls: readonly SettingControl[],
    preferences: WhyPreferences | null,
  ): TemplateResult | typeof nothing {
    if (controls.length === 0 || !preferences) return nothing;
    return html`<div class="settings">
      ${controls.map((control) => {
        const label = SETTING_LABELS[control];
        const value = this.#settingValue(control, preferences);
        return html`<button
          class="setting-link"
          type="button"
          data-control=${control}
          aria-label=${`${label}: ${value}. Open it in Tune.`}
          @click=${() => {
            this.#emit("open-setting", { control });
          }}
        >
          <span>${label}:</span> <b>${value}</b><i aria-hidden="true">›</i>
        </button>`;
      })}
    </div>`;
  }

  #settingValue(control: SettingControl, preferences: WhyPreferences): string {
    switch (control) {
      case "source":
        return formatSourceDial(sourceDialPosition(preferences.sourceWeights));
      case "tone":
        return formatTone(preferences.purpose);
      case "politics":
        return formatPolitics(preferences.politics);
      case "author":
        return formatPenalty(preferences.authorPenalty);
      case "topic":
        return formatPenalty(preferences.topicPenalty);
    }
  }

  #renderScoreInfo(): TemplateResult {
    return html`
      <dialog
        class="popup-card"
        aria-modal="true"
        aria-labelledby="score-info-title"
        @click=${(event: Event) => {
          if (event.target === event.currentTarget) void this.#closeScoreInfo();
        }}
        @cancel=${(event: Event) => {
          event.preventDefault();
          void this.#closeScoreInfo();
        }}
        @close=${() => {
          void this.#closeScoreInfo();
        }}
      >
        <div class="popup-content">
          <span class="popup-grab" aria-hidden="true"></span>
          <h3 class="popup-title" id="score-info-title">Match score</h3>
          <p>The higher a post’s match score, the more likely it is to make it into your MySky feed.</p>
          <p>It builds on:</p>
          <p><b>Source.</b> Posts from sources you give a bigger share start ahead.</p>
          <p>
            <b>Tone.</b> How engaging and how constructive the post is, blended by your Tone
            setting.
          </p>
          <p>
            <b>Politics.</b> Your Politics setting raises or lowers posts depending on how political
            they are.
          </p>
          <p>
            <b>Variety.</b> It can move a post down the list when the same person or topic already
            appears higher up. That changes where the post lands, not its score.
          </p>
          <p class="closing">
            The score is relative: 100 is the strongest post MySky found in this batch.
          </p>
          <button
            class="popup-confirm"
            type="button"
            @click=${() => {
              void this.#closeScoreInfo();
            }}
          >
            Got it
          </button>
        </div>
      </dialog>
    `;
  }

  // Escape can fire both cancel and close, so only the first call does anything.
  // Focus goes back by hand: Safari doesn't focus a button on tap.
  async #closeScoreInfo(): Promise<void> {
    if (!this.scoreInfoOpen) return;
    this.scoreInfoOpen = false;
    await this.updateComplete;
    this.scoreInfoButton?.focus({ preventScroll: true });
  }

  #emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "why-this-post": WhyThisPost;
  }
}
