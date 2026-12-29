import { afterEach, beforeAll, describe, expect, it } from "vitest";
import "../components/sheet-handle";
import type { SheetHeight } from "../components/sheet-handle";

async function mount(height: SheetHeight) {
  const handle = document.createElement("sheet-handle");
  handle.height = height;
  const chosen: SheetHeight[] = [];
  handle.addEventListener("sheet-height", (event) => {
    chosen.push((event as CustomEvent<{ height: SheetHeight }>).detail.height);
  });
  document.body.appendChild(handle);
  await handle.updateComplete;
  const button = handle.shadowRoot?.querySelector("button");
  if (!button) throw new Error("The handle has no button");
  return { button, chosen };
}

function pointer(button: HTMLButtonElement, type: string, clientY: number): void {
  button.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY }));
}

describe("sheet-handle", () => {
  beforeAll(() => {
    // jsdom has no pointer capture.
    HTMLElement.prototype.setPointerCapture = () => undefined;
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each([
    ["tucked", "open"],
    ["open", "tucked"],
    ["tall", "tucked"],
  ] as const)("a tap on a %s sheet asks for %s", async (height, next) => {
    const { button, chosen } = await mount(height);
    button.click();
    expect(chosen).toEqual([next]);
  });

  it.each([
    ["tucked", "ArrowUp", ["open"]],
    ["open", "ArrowUp", ["tall"]],
    ["tall", "ArrowUp", []],
    ["tall", "ArrowDown", ["open"]],
    ["open", "ArrowDown", ["tucked"]],
    ["tucked", "ArrowDown", []],
  ] as const)("on a %s sheet, %s asks for %s", async (height, key, asked) => {
    const { button, chosen } = await mount(height);
    button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    expect(chosen).toEqual(asked);
  });

  it.each([
    ["up", 60, "tall"],
    ["down", 140, "tucked"],
  ] as const)("a drag %s moves one height, and its click does nothing", async (_name, end, next) => {
    const { button, chosen } = await mount("open");
    pointer(button, "pointerdown", 100);
    pointer(button, "pointerup", end);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(chosen).toEqual([next]);
  });

  it("treats a small movement as a tap", async () => {
    const { button, chosen } = await mount("open");
    pointer(button, "pointerdown", 100);
    pointer(button, "pointerup", 90);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(chosen).toEqual(["tucked"]);
  });

  it("says whether the sheet is expanded", async () => {
    expect((await mount("tucked")).button.getAttribute("aria-expanded")).toBe("false");
    expect((await mount("tall")).button.getAttribute("aria-expanded")).toBe("true");
  });
});
