import { html, type TemplateResult } from "lit";
import { previewMovement } from "../models/preview-movement";
import type { SettingsPreviewStore } from "../stores/settings-preview-store";

const ARRIVAL_HINT = "Your feed as you last saw it in Bluesky…";
const CHANGE_HINT = "Change a setting and watch it move.";

export function renderPreviewProgress(label: string): TemplateResult {
  return html`
    <span class="preview-progress">
      <img
        class="preview-butterfly"
        src="/assets/slider/butterfly-slider.png"
        alt=""
        width="16"
        height="16"
        aria-hidden="true"
      />
      <span>${label}</span>
    </span>
  `;
}

// Two elements share one slot under the preview header. The hint is plain
// text and never announced. The live region stays empty until a preview has
// finished, so only the counts are announced. Both come from the feed shown
// now compared with the opening feed, so a run in progress changes nothing.
export function renderMovementLine(
  store: SettingsPreviewStore | undefined,
  arriving: boolean,
  covered: boolean,
): TemplateResult {
  const loaded = Boolean(store) && !store?.isLoadingBaseline;
  // With nothing to compare with, the hint stays and nothing is announced.
  const showCounts =
    store !== undefined &&
    loaded &&
    store.lastPreviewRequestId !== null &&
    store.baselineItems.length > 0;
  let summary: TemplateResult | string = "";
  if (store && showCounts) {
    const { left, up, down, same } = previewMovement(
      store.baselineItems,
      store.displayedItems,
    ).top;
    if (same) {
      summary = "Your top 10 posts are the same as before.";
    } else {
      const parts = [
        { count: left, glyph: "✕", tone: "down", text: "left" },
        { count: up, glyph: "↑", tone: "up", text: "moved up" },
        { count: down, glyph: "↓", tone: "down", text: "moved down" },
      ].filter((part) => part.count > 0);
      summary = html`Your top 10 posts:
      ${parts.map(
        (part, index) =>
          html`<span class="move-part"
              ><span class="glyph ${part.tone}" aria-hidden="true">${part.glyph}</span>
              ${String(part.count)} ${part.text}${index < parts.length - 1 ? "," : "."}</span
            >${index < parts.length - 1 ? " " : ""}`,
      )}`;
    }
  }
  const hint = arriving ? ARRIVAL_HINT : CHANGE_HINT;
  return html`${
    loaded && !showCounts ? html`<p class="preview-moves-hint" ?inert=${covered}>${hint}</p>` : ""
  }<p class="preview-moves" aria-live="polite" ?inert=${covered}>${summary}</p>`;
}
