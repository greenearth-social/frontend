/// <reference lib="es2022.intl" />
import { LitElement, css, html } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { FeedbackSurface } from "../config/runtime-config";
import type { AlgorithmId } from "../constants/algorithms";
import { FEEDBACK_COUNTER_FROM, FEEDBACK_MAX_LENGTH } from "../constants/feedback";
import type { FeedbackEventPayload } from "../services/feedback/types";
import { getRootStore } from "../main";

/** Screen readers hear how much room is left at these lengths only. */
const ANNOUNCE_AT = [FEEDBACK_COUNTER_FROM, FEEDBACK_MAX_LENGTH - 100, FEEDBACK_MAX_LENGTH];

const LIMIT_REACHED = "Limit reached";

function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

function counterText(length: number): string {
  const count = `${formatCount(length)} / ${formatCount(FEEDBACK_MAX_LENGTH)}`;
  return length >= FEEDBACK_MAX_LENGTH ? `${count} · ${LIMIT_REACHED}` : count;
}

/** Cuts at the limit, before any emoji (or other grapheme) that would be split. */
function cutToLimit(value: string): string {
  if (value.length <= FEEDBACK_MAX_LENGTH) return value;
  const straddling = new Intl.Segmenter().segment(value).containing(FEEDBACK_MAX_LENGTH);
  return value.slice(0, straddling?.index ?? FEEDBACK_MAX_LENGTH);
}

@customElement("feedback-form")
export class FeedbackForm extends LitElement {
  @property({ type: String }) surface: FeedbackSurface = "general";
  @property({ type: String }) selectedFeed: AlgorithmId = "your-feed";
  @property({ type: String }) prompt =
    "Something off in your feed, or a control you wish existed? The team reads every note.";
  @property({ type: String }) placeholder = "Write anything…";

  @state() private response = "";
  @state() private isSubmitting = false;
  @state() private message = "";
  @state() private messageKind: "success" | "test" | "error" | "" = "";
  @state() private previewPayload: FeedbackEventPayload | null = null;
  @state() private announcement = "";

  #announcedPoints = 0;

  static styles = css`
    :host {
      display: block;
      width: 100%;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    label {
      color: var(--color-text-muted);
      font-size: 0.875rem;
      line-height: 1.45;
    }
    textarea {
      display: block;
      box-sizing: border-box;
      width: 100%;
      min-height: 7.5rem;
      resize: vertical;
      padding: 0.75rem;
      border: 1px solid var(--color-border-default);
      border-radius: 0.75rem;
      background: var(--color-background-input);
      color: var(--color-text-default);
      font: inherit;
      font-size: 1rem;
      line-height: 1.5;
    }
    textarea::placeholder {
      color: var(--color-text-muted);
    }
    textarea:focus {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 0.75rem;
      margin-top: -0.25rem;
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      line-height: 1.4;
    }
    /* The sizer holds the room of the longest text, so nothing moves when
       the counter appears or reaches the limit. */
    .counter-slot {
      display: grid;
      margin-left: auto;
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .counter-slot > * {
      grid-area: 1 / 1;
    }
    .counter-sizer {
      visibility: hidden;
    }
    .counter.limit {
      color: var(--color-text-danger);
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    button {
      width: 100%;
      padding: 0.8125rem 1.375rem;
      border: 0;
      border-radius: 9999px;
      background: var(--color-background-action);
      color: var(--color-text-on-action);
      cursor: pointer;
      font: inherit;
      font-size: 1rem;
      font-weight: 700;
    }
    button:focus-visible:not(:disabled) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-ring-offset);
    }
    button:disabled {
      background: var(--color-background-chip);
      color: var(--color-text-disabled);
      cursor: not-allowed;
    }
    .status {
      margin: 0;
      font-size: 0.875rem;
      line-height: 1.4;
    }
    .status.success {
      color: var(--color-text-success);
    }
    .status.test {
      color: var(--color-text-muted);
    }
    .status.error {
      color: var(--color-text-danger);
    }
    details {
      border-top: 1px solid var(--color-border-default);
      padding-top: 0.75rem;
    }
    summary {
      color: var(--color-text-muted);
      cursor: pointer;
      font-size: 0.8125rem;
      font-weight: 700;
    }
    pre {
      max-height: 20rem;
      overflow: auto;
      margin: 0.75rem 0 0;
      padding: 0.75rem;
      border-radius: 0.5rem;
      background: var(--color-background-page);
      color: var(--color-text-muted);
      font-family: var(--font-mono);
      font-size: 0.6875rem;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }
    @media (min-width: 768px) {
      form {
        padding: 1.375rem 1.5rem;
        border: 1px solid var(--color-border-default);
        border-radius: 1.125rem;
        background: var(--color-background-surface);
      }
      button {
        align-self: flex-end;
        width: auto;
        min-width: 6rem;
        padding-block: 0.6875rem;
      }
    }
  `;

  render() {
    const store = getRootStore();
    const unavailableReason =
      store?.feedbackStore.unavailableReasonFor(this.surface) ?? null;
    const unavailable = unavailableReason !== null;
    const length = this.response.length;

    return html`
      <form @submit=${this.#handleSubmit}>
        <label for="feedback-input">${this.prompt}</label>
        <textarea
          id="feedback-input"
          name="feedback"
          .value=${this.response}
          placeholder=${this.placeholder}
          maxlength=${FEEDBACK_MAX_LENGTH}
          aria-describedby="settings-note"
          required
          ?disabled=${this.isSubmitting || unavailable}
          @input=${this.#handleInput}
        ></textarea>
        <div class="meta">
          <span id="settings-note">Your current settings are included.</span>
          <span class="counter-slot" aria-hidden="true">
            <span class="counter-sizer">${counterText(FEEDBACK_MAX_LENGTH)}</span>
            <span class="counter ${length >= FEEDBACK_MAX_LENGTH ? "limit" : ""}"
              >${length >= FEEDBACK_COUNTER_FROM ? counterText(length) : ""}</span
            >
          </span>
        </div>
        <span class="visually-hidden announcement" aria-live="polite">${this.announcement}</span>
        <button
          type="submit"
          ?disabled=${this.isSubmitting || unavailable || !this.response.trim()}
        >
          ${this.isSubmitting ? "Sending…" : "Send"}
        </button>
        ${unavailable
          ? html`<p class="status error" role="status">${unavailableReason}</p>`
          : this.message
            ? html`<p
                class="status ${this.messageKind}"
                role=${this.messageKind === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                ${this.message}
              </p>`
            : ""}
        ${this.previewPayload
          ? html`
              <details>
                <summary>Preview PostHog payload</summary>
                <pre>${JSON.stringify(this.previewPayload, null, 2)}</pre>
              </details>
            `
          : ""}
      </form>
    `;
  }

  #setResponse(value: string) {
    this.response = value;
    const points = ANNOUNCE_AT.filter((point) => value.length >= point).length;
    if (points === this.#announcedPoints) return;
    if (points > this.#announcedPoints) {
      const left = FEEDBACK_MAX_LENGTH - value.length;
      this.announcement = left > 0 ? `${String(left)} characters left.` : `${LIMIT_REACHED}.`;
    } else {
      // Deleting says nothing; emptying the line lets a point speak again.
      this.announcement = "";
    }
    this.#announcedPoints = points;
  }

  #handleInput = (event: Event) => {
    const textarea = event.target as HTMLTextAreaElement;
    const value = cutToLimit(textarea.value);
    // Lit skips an unchanged .value binding, so a cut is written back here.
    if (value !== textarea.value) textarea.value = value;
    this.#setResponse(value);
    if (this.messageKind === "error") {
      this.message = "";
      this.messageKind = "";
    }
  };

  #handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    // Trimmed the same way every time, so a retry is the same note to the store.
    const response = this.response.trim();
    const store = getRootStore();
    if (!response || !store || this.isSubmitting) return;

    this.isSubmitting = true;
    this.message = "";
    this.messageKind = "";
    try {
      const result = await store.feedbackStore.submit(
        this.surface,
        response,
        this.selectedFeed,
      );
      this.previewPayload = result.sent ? null : result.payload;
      this.#setResponse("");
      this.message = result.sent
        ? "Thanks! Sent to the MySky team."
        : "Test mode: this feedback was not sent to PostHog.";
      this.messageKind = result.sent ? "success" : "test";
    } catch (error) {
      this.message =
        error instanceof Error
          ? error.message
          : "We couldn't send your feedback. Please try again.";
      this.messageKind = "error";
    } finally {
      this.isSubmitting = false;
    }
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "feedback-form": FeedbackForm;
  }
}
