import { beforeEach, describe, expect, it } from "vitest";
import { SourceMixCard } from "../components/source-mix-card";
import type { SourceMix } from "../models/source-mix";

const mix: SourceMix = {
  shownCount: 30,
  foundCount: 150,
  slices: [
    { label: "Following", color: "var(--color-data-follow-text)", percent: 50 },
    { label: "Popular", color: "var(--color-data-popular)", percent: 33 },
    { label: "Prompt", color: "var(--color-data-prompt)", percent: 17 },
  ],
};

async function render(value: SourceMix | null): Promise<SourceMixCard> {
  const element = document.createElement("source-mix-card");
  element.mix = value;
  document.body.appendChild(element);
  await element.updateComplete;
  return element;
}

const root = (element: SourceMixCard): ShadowRoot => {
  if (!element.shadowRoot) throw new Error("No shadow root");
  return element.shadowRoot;
};
const text = (node: Element | null | undefined): string =>
  (node?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("SourceMixCard", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it("says how many posts MySky found and showed, and the share by source", async () => {
    const element = await render(mix);
    expect(text(root(element).querySelector(".title"))).toBe("Where these posts came from");
    expect(text(root(element).querySelector(".sentence"))).toBe(
      "MySky found about 150 posts and showed you the best 30. Share of those 30 by source:",
    );
  });

  it("lists each source with its percentage as text", async () => {
    const element = await render(mix);
    const rows = Array.from(root(element).querySelectorAll(".legend-row")).map((row) => [
      text(row.querySelector(".legend-label")),
      text(row.querySelector(".legend-percent")),
    ]);
    expect(rows).toEqual([
      ["Following", "50%"],
      ["Popular", "33%"],
      ["Prompt", "17%"],
    ]);
    const dots = Array.from(root(element).querySelectorAll<HTMLElement>(".legend-dot"));
    expect(dots.map((dot) => dot.style.background)).toEqual(mix.slices.map((s) => s.color));
  });

  it("draws one bar segment per source, sized by its percentage, hidden from assistive tech", async () => {
    const element = await render(mix);
    const bar = root(element).querySelector(".bar");
    expect(bar?.getAttribute("aria-hidden")).toBe("true");
    const slices = Array.from(bar?.querySelectorAll<HTMLElement>(".bar-slice") ?? []);
    expect(slices.map((slice) => slice.style.flexGrow)).toEqual(["50", "33", "17"]);
    expect(slices.map((slice) => slice.style.background)).toEqual(mix.slices.map((s) => s.color));
  });

  it("drops the found count when it isn't known", async () => {
    const element = await render({ ...mix, foundCount: null });
    expect(text(root(element).querySelector(".sentence"))).toBe(
      "MySky showed you the best 30 posts. Share of those 30 by source:",
    );
  });

  it("uses the singular for one post", async () => {
    const element = await render({
      shownCount: 1,
      foundCount: 1,
      slices: [{ label: "Popular", color: "var(--color-data-popular)", percent: 100 }],
    });
    expect(text(root(element).querySelector(".sentence"))).toBe(
      "MySky found about 1 post and showed you the best post. Share of that post by source:",
    );
  });

  it("shows only the sentence when no post names a source", async () => {
    const element = await render({ shownCount: 4, foundCount: 9, slices: [] });
    expect(text(root(element).querySelector(".sentence"))).toBe(
      "MySky found about 9 posts and showed you the best 4.",
    );
    expect(root(element).querySelector(".bar")).toBeNull();
    expect(root(element).querySelector(".legend")).toBeNull();
  });

  it("renders nothing without a mix or without posts", async () => {
    expect(root(await render(null)).querySelector(".card")).toBeNull();
    document.body.replaceChildren();
    expect(
      root(await render({ shownCount: 0, foundCount: null, slices: [] })).querySelector(".card"),
    ).toBeNull();
  });
});

describe("SourceMixCard layout at 320px and 960px", () => {
  const css = SourceMixCard.styles.cssText;

  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`(?:^|[},\\s])${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    if (!match?.[1]) throw new Error(`No rule for ${selector}`);
    return match[1];
  }

  it("lets everything shrink and wraps long names", () => {
    expect(rule(":host")).toMatch(/min-width:\s*0/);
    expect(rule(".card")).toMatch(/min-width:\s*0/);
    expect(rule(".legend-row")).toMatch(/min-width:\s*0/);
    expect(rule(".legend-label")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(rule("*")).toMatch(/box-sizing:\s*border-box/);
  });

  it("keeps each percentage at the right edge, in tabular numbers", () => {
    expect(rule(".legend-percent")).toMatch(/margin-inline-start:\s*auto/);
    expect(rule(".legend-percent")).toMatch(/flex:\s*none/);
    expect(rule(".legend")).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });

  it("makes the bar 12px tall", () => {
    expect(rule(".bar")).toMatch(/height:\s*12px/);
  });

  it("comes only from tokens, never a hex or rgb value", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
  });
});
