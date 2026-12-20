import { describe, expect, it, vi } from "vitest";
import { IconRangeSlider } from "../components/icon-range-slider";

describe("IconRangeSlider", () => {
  it("exposes themeable track and fill colors", () => {
    const styles = IconRangeSlider.styles.toString();
    expect(styles).toContain("var(--icon-track-color)");
    expect(styles).toContain("var(--icon-fill-color)");
    expect(styles).toContain("touch-action: pan-y");
    expect(styles).toContain("touch-action: pan-x");
    expect(styles).toContain("--icon-endpoint-inset: 3px");
    expect(styles).toContain("--icon-thumb-size: 24px");
    expect(styles).toContain("--icon-thumb-overhang: 12px");
    expect(styles).toContain("--icon-control-height: 34px");
    expect(styles).toContain("height: 44px");
    expect(styles).toMatch(/@media \(max-width: 375px\)[\s\S]*--icon-control-height: 32px/);
    expect(styles).not.toContain("--icon-thumb-size: 28px");
    expect(styles).not.toContain("--icon-thumb-size: 32px");
    expect(styles).toContain(
      "margin-inline: calc(var(--icon-thumb-overhang) + var(--icon-endpoint-inset))",
    );
    expect(styles).not.toContain("transition: left");
  });

  it("renders a plain thumb with no image", async () => {
    const element = document.createElement("icon-range-slider");
    element.min = 0;
    element.max = 5;
    element.step = 1;
    element.value = 3;
    document.body.appendChild(element);
    await element.updateComplete;

    const thumb = element.shadowRoot?.querySelector(".icon-thumb");
    expect(thumb).not.toBeNull();
    expect(thumb?.querySelector("img")).toBeNull();
    expect(thumb?.children.length).toBe(0);
    const styles = IconRangeSlider.styles.toString();
    expect(styles).toMatch(/\.icon-thumb\s*\{[^}]*background:\s*var\(--color-text-default\)/);
    expect(styles).toMatch(/\.icon-thumb\s*\{[^}]*box-shadow:\s*var\(--shadow-thumb\)/);
  });

  it("draws a 6px track that runs under the thumb at both ends", () => {
    const styles = IconRangeSlider.styles.toString();
    expect(styles).toMatch(/\.track,\s*\.fill\s*\{[^}]*height:\s*6px/);
    expect(styles).toMatch(
      /\.slider:not\(\.vertical\) \.track\s*\{[^}]*left:\s*calc\(-1 \* var\(--icon-thumb-overhang\)\);\s*right:\s*calc\(-1 \* var\(--icon-thumb-overhang\)\)/,
    );
    expect(styles).toMatch(
      /\.slider:not\(\.vertical\) \.fill::before\s*\{[^}]*right:\s*100%;\s*width:\s*var\(--icon-thumb-overhang\)/,
    );
  });

  it("exposes vertical orientation and accessible range text", async () => {
    const element = new IconRangeSlider();
    element.orientation = "vertical";
    element.min = 0;
    element.max = 0.6;
    element.value = 0.45;
    element.valueText = "Balanced";
    document.body.appendChild(element);
    await element.updateComplete;

    const input = element.shadowRoot?.querySelector("input");
    expect(input?.getAttribute("aria-orientation")).toBe("vertical");
    expect(input?.getAttribute("aria-valuetext")).toBe("Balanced");
  });

  it("shows no tick marks or visual value while retaining the accessible range value", async () => {
    const element = new IconRangeSlider();
    element.value = 0.45;
    element.valueText = "Balanced";
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".tick")).toBeNull();
    expect(element.shadowRoot?.querySelector(".value")).toBeNull();
    expect(element.shadowRoot?.textContent.trim()).toBe("");
    expect(element.shadowRoot?.querySelector("input")?.getAttribute("aria-valuetext")).toBe(
      "Balanced",
    );
  });

  it("shows a constrained maximum on a full-scale source track", async () => {
    const element = new IconRangeSlider();
    element.min = 0;
    element.max = 0.8;
    element.scaleMin = 0;
    element.scaleMax = 1;
    element.value = 0.3;
    document.body.appendChild(element);
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector(".range-shell")?.getAttribute("style")).toContain(
      "--interactive-percent: 80%",
    );
    expect(element.shadowRoot?.querySelector(".icon-thumb")?.getAttribute("style")).toContain(
      "left: 30%",
    );
    expect(element.shadowRoot?.querySelector("input")?.getAttribute("aria-valuemax")).toBe("0.8");
  });

  it("tracks a coarse pointer from its first contact and keeps fill and thumb aligned", async () => {
    const element = new IconRangeSlider();
    element.min = 0;
    element.max = 0.6;
    element.scaleMin = 0;
    element.scaleMax = 1;
    element.step = 0.01;
    element.value = 0.2;
    document.body.appendChild(element);
    await element.updateComplete;

    const previewed = vi.fn();
    const committed = vi.fn();
    element.addEventListener("slider-preview", previewed);
    element.addEventListener("slider-change", committed);
    const shell = element.shadowRoot?.querySelector<HTMLElement>(".range-shell");
    const input = element.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!shell || !input) throw new Error("Range input did not render");
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 20,
      left: 100,
      top: 20,
      right: 300,
      bottom: 64,
      width: 200,
      height: 44,
      toJSON: () => ({}),
    });

    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 7,
        pointerType: "touch",
        clientX: 180,
        clientY: 42,
      }),
    );
    await element.updateComplete;

    expect(previewed).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { value: 0.4 } }));
    expect(element.shadowRoot?.querySelector(".fill")?.getAttribute("style")).toContain(
      "width: 40%",
    );
    expect(element.shadowRoot?.querySelector(".icon-thumb")?.getAttribute("style")).toContain(
      "left: 40%",
    );

    input.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 7,
        pointerType: "touch",
        clientX: 250,
        clientY: 42,
      }),
    );

    expect(committed).toHaveBeenCalledOnce();
    expect(committed).toHaveBeenCalledWith(expect.objectContaining({ detail: { value: 0.6 } }));
  });

  it("restores the starting value when a vertical scroll cancels a touch", async () => {
    const element = new IconRangeSlider();
    element.min = 0;
    element.max = 1;
    element.step = 0.01;
    element.value = 0.25;
    document.body.appendChild(element);
    await element.updateComplete;

    const committed = vi.fn();
    element.addEventListener("slider-change", committed);
    const shell = element.shadowRoot?.querySelector<HTMLElement>(".range-shell");
    const input = element.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!shell || !input) throw new Error("Range input did not render");
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 44,
      width: 100,
      height: 44,
      toJSON: () => ({}),
    });

    input.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 8,
        pointerType: "touch",
        clientX: 80,
        clientY: 22,
      }),
    );
    input.dispatchEvent(
      new PointerEvent("pointercancel", {
        bubbles: true,
        pointerId: 8,
        pointerType: "touch",
        clientX: 80,
        clientY: 22,
      }),
    );
    await element.updateComplete;

    expect(element.value).toBe(0.25);
    expect(committed).not.toHaveBeenCalled();
  });

  it("commits the last arbitrary preview value after a parent rerender", async () => {
    const element = new IconRangeSlider();
    element.min = 0.2;
    element.max = 1;
    element.step = 0.01;
    element.value = 0.4;
    document.body.appendChild(element);
    await element.updateComplete;
    const committed = vi.fn();
    element.addEventListener("slider-change", committed);
    const input = element.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Range input did not render");

    input.value = "0.53";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    element.value = 0.4;
    await element.updateComplete;
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(committed).toHaveBeenCalledWith(expect.objectContaining({ detail: { value: 0.53 } }));
  });

  it("commits the last preview on pointer release when change is omitted", async () => {
    const element = new IconRangeSlider();
    element.min = 0;
    element.max = 0.6;
    element.step = 0.01;
    element.value = 0.45;
    document.body.appendChild(element);
    await element.updateComplete;
    const committed = vi.fn();
    element.addEventListener("slider-change", committed);
    const input = element.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Range input did not render");

    input.value = "0.37";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    await Promise.resolve();

    expect(committed).toHaveBeenCalledTimes(1);
    expect(committed).toHaveBeenCalledWith(expect.objectContaining({ detail: { value: 0.37 } }));
  });

  it("does not double commit when change follows pointer release", async () => {
    const element = new IconRangeSlider();
    element.value = 0.4;
    document.body.appendChild(element);
    await element.updateComplete;
    const committed = vi.fn();
    element.addEventListener("slider-change", committed);
    const input = element.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Range input did not render");

    input.value = "0.53";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();

    expect(committed).toHaveBeenCalledTimes(1);
    expect(committed).toHaveBeenCalledWith(expect.objectContaining({ detail: { value: 0.53 } }));
  });
});
