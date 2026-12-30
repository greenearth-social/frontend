import "@awesome.me/webawesome/dist/components/icon/icon.js";

import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import type { AlgorithmId } from "../constants/algorithms";
import type { FeedItemView, GeneratorDiagnostic } from "../models/feed-debug-snapshot";
import {
  explainPost,
  type Effect,
  type SettingControl,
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
import { renderPostAvatar, renderPostGallery } from "./post-media";
import { renderMeter } from "./post-meter";
import { whyThisPostStyles } from "./why-this-post.styles";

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

  static styles = whyThisPostStyles;

  /** Puts keyboard focus on the back button, without scrolling. */
  async focusBack(): Promise<void> {
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLButtonElement>(".back-btn")?.focus({ preventScroll: true });
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("item")) {
      this.failedImageUrls = new Set();
      // The screen stays open through updates, so only another post closes the
      // popup.
      const samePost = changed.get("item")?.atUri === this.item?.atUri;
      if (!samePost) this.scoreInfoOpen = false;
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
                            ? renderMeter(
                                "Engaging",
                                tone.engaging,
                                "var(--color-data-ranker-engaging)",
                              )
                            : nothing
                        }
                        ${
                          tone.constructive
                            ? renderMeter(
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
