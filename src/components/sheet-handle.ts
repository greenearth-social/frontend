import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";

/** How far the phone's settings sheet is up: only its handle, part way, or to the header. */
export type SheetHeight = "tucked" | "open" | "tall";

const HEIGHTS: readonly SheetHeight[] = ["tucked", "open", "tall"];

// A shorter pointer movement is a tap.
const DRAG_STEP_PX = 24;

/**
 * The handle at the top of the settings sheet. A tap tucks the sheet or brings
 * it back; a drag or an arrow key moves it one height. Emits `sheet-height`.
 */
@customElement("sheet-handle")
export class SheetHandle extends LitElement {
  @property() height: SheetHeight = "open";

  private startY: number | null = null;
  private dragged = false;

  static styles = css`
    :host {
      display: block;
    }

    button {
      display: flex;
      width: 100%;
      height: 44px;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: grab;
      /* A drag here moves the sheet, not the page. */
      touch-action: none;
    }

    button::before {
      width: 36px;
      height: 4px;
      border-radius: 999px;
      background: var(--color-text-muted);
      content: "";
    }

    button:focus-visible {
      outline: var(--focus-ring);
      outline-offset: -4px;
    }
  `;

  render() {
    return html`<button
      type="button"
      aria-label="Resize settings sheet"
      aria-expanded=${this.height === "tucked" ? "false" : "true"}
      @click=${this.onClick}
      @keydown=${this.onKeyDown}
      @pointerdown=${this.onPointerDown}
      @pointerup=${this.onPointerUp}
      @pointercancel=${this.onPointerCancel}
    ></button>`;
  }

  private readonly onClick = (event: MouseEvent): void => {
    // The click that ends a drag. Enter and Space have no detail.
    if (this.dragged && event.detail !== 0) return;
    this.choose(this.height === "tucked" ? "open" : "tucked");
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    this.step(event.key === "ArrowUp" ? 1 : -1);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.startY = event.clientY;
    this.dragged = false;
    // The drag still ends here when the pointer leaves the handle.
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.startY === null) return;
    const up = this.startY - event.clientY;
    this.startY = null;
    if (Math.abs(up) < DRAG_STEP_PX) return;
    this.dragged = true;
    this.step(up > 0 ? 1 : -1);
  };

  private readonly onPointerCancel = (): void => {
    this.startY = null;
  };

  private step(direction: 1 | -1): void {
    const next = HEIGHTS[HEIGHTS.indexOf(this.height) + direction];
    if (next) this.choose(next);
  }

  private choose(height: SheetHeight): void {
    this.dispatchEvent(new CustomEvent("sheet-height", { detail: { height } }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "sheet-handle": SheetHandle;
  }
}
