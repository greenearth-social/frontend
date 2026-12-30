import { html, type TemplateResult } from "lit";

/** Opens the help popup for a node. `trigger` gets the focus back when it closes. */
export type OpenHelp = (nodeId: string, trigger: HTMLElement) => void;

/** One slider: the value to show, and what to do while it is dragged and once it is let go. */
export interface SliderControl {
  value: number;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}

// The slider announces its value itself, so the visible copy is hidden from
// screen readers.
export function renderLabelRow(
  nodeId: string,
  label: string,
  valueText: string,
  onOpenHelp: OpenHelp,
): TemplateResult {
  return html`
    <div class="control-label-row">
      ${renderTitleButton(nodeId, label, onOpenHelp)}
      <span class="control-value" aria-hidden="true">${valueText}</span>
    </div>
  `;
}

export function renderTitleButton(
  nodeId: string,
  label: string,
  onOpenHelp: OpenHelp,
): TemplateResult {
  return html`
    <button
      class="component-title"
      type="button"
      aria-label=${`Learn more about ${label}`}
      @click=${(event: Event) => {
        onOpenHelp(nodeId, event.currentTarget as HTMLElement);
      }}
    >
      <span class="component-title-text">${label}</span>
      <span class="info-icon" aria-hidden="true">i</span>
    </button>
  `;
}
