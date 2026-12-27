import { html, type TemplateResult } from "lit";
import { MobxLitElement } from "@adobe/lit-mobx";
import { customElement, property, state } from "lit/decorators.js";
import { getRootStore } from "../main";
import { formatLlmFilter, MAX_PROMPT_CHARS } from "../pages/settings-page-config";
import "./icon-range-slider";

// The second fitted prompt (api#566, role "filter" in the api): a description
// of a kind of post, and a slider shaped like Politics that moves the posts
// matching it down or up. Renders into the page's DOM so its styles apply;
// state lives in the root's llmFilterStore. It never saves preferences: it
// emits filter-preview and filter-change ({ value }) and filter-prompt-changed
// ({ fitted }) and the page acts, so undo and redo keep working.

const LLM_FILTER_TITLE = "Show me more or fewer posts that:";
const LLM_FILTER_PLACEHOLDER = "(e.g.) are about airplanes";

@customElement("llm-filter-card")
export class LlmFilterCard extends MobxLitElement {
  @property({ type: Number }) value = 1;
  @property({ type: Boolean }) disabled = false;
  @state() private draft = "";

  protected createRenderRoot(): HTMLElement {
    return this;
  }

  #emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  async #send(draft: string): Promise<void> {
    const store = getRootStore()?.llmFilterStore;
    const text = draft.trim();
    if (!store || !text || store.isFitting || store.isRemoving) return;
    try {
      await store.fit(text);
      if (this.draft === draft) this.draft = "";
      this.#emit("filter-prompt-changed", { fitted: true });
    } catch {
      // The store keeps the failure; it shows below the editor.
    }
  }

  async #remove(promptKey: string): Promise<void> {
    const store = getRootStore()?.llmFilterStore;
    if (store && (await store.remove(promptKey))) {
      this.#emit("filter-prompt-changed", { fitted: false });
    }
  }

  render(): TemplateResult {
    const store = getRootStore()?.llmFilterStore;
    const fitted = store?.prompt ?? null;
    const isFitting = store?.isFitting ?? false;
    const isRemoving = store?.isRemoving ?? false;
    const failure = store?.failure ?? null;
    const draft = this.draft;
    const inactive = fitted === null;
    const sliderDisabled = this.disabled || inactive;
    const canSend = !this.disabled && !isFitting && draft.trim().length > 0;
    return html`
      <div
        class="control-card source-card filter-card ${inactive ? "inactive" : ""} ${isFitting ? "thinking" : ""}"
        aria-busy=${isFitting ? "true" : "false"}
      >
        <div class="component-title component-title-static">
          <span class="component-title-text">${LLM_FILTER_TITLE}</span>
        </div>
        <div class="prompt-editor">
          ${
            fitted
              ? html`
                  <div class="active-prompt">
                    <div class="active-prompt-content expanded">
                      <button
                        class="prompt-remove-btn"
                        type="button"
                        aria-label="Remove this description"
                        title="Remove"
                        ?disabled=${isRemoving || isFitting}
                        @click=${() => {
                          void this.#remove(fitted.promptKey);
                        }}
                      >
                        <span aria-hidden="true">${isRemoving ? "…" : "×"}</span>
                      </button>
                      <span class="active-prompt-label">Posts that</span>
                      <p class="active-prompt-text" .textContent=${fitted.prompt}></p>
                    </div>
                  </div>
                `
              : ""
          }
          <div class="prompt-composer">
            <textarea
              class="prompt-input filter-prompt-input"
              rows="2"
              placeholder=${LLM_FILTER_PLACEHOLDER}
              aria-label="Describe a kind of post"
              maxlength=${MAX_PROMPT_CHARS}
              .value=${draft}
              ?disabled=${isFitting}
              @input=${(event: Event) => {
                this.draft = (event.target as HTMLTextAreaElement).value;
              }}
            ></textarea>
            <div class="prompt-footer">
              <span class="prompt-count">${draft.length} / ${MAX_PROMPT_CHARS}</span>
              <button
                class="prompt-send-btn filter-prompt-send-btn"
                type="button"
                aria-label="Send description"
                ?disabled=${!canSend}
                @click=${() => {
                  void this.#send(draft);
                }}
              >
                <span class="prompt-send-label">${isFitting ? "Thinking…" : "Send"}</span>
              </button>
            </div>
          </div>
          ${failure ? html`<p class="filter-error" role="alert">${failure.message}</p>` : ""}
        </div>
        <div class="filter-slider">
          <span class="control-value" aria-hidden="true">${formatLlmFilter(this.value)}</span>
          <icon-range-slider
            min="0"
            max="2"
            step="0.5"
            .value=${this.value}
            .valueText=${formatLlmFilter(this.value)}
            ariaLabel="More or fewer posts like this"
            ?disabled=${sliderDisabled}
            @slider-preview=${(event: CustomEvent<{ value: number }>) => {
              event.stopPropagation();
              this.#emit("filter-preview", { value: event.detail.value });
            }}
            @slider-change=${(event: CustomEvent<{ value: number }>) => {
              event.stopPropagation();
              this.#emit("filter-change", { value: event.detail.value });
            }}
          ></icon-range-slider>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "llm-filter-card": LlmFilterCard;
  }
}
