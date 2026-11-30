import { describe, it, expect } from "vitest";
import "../components/generator-badge";
import { GENERATOR_LEGEND, generatorPresentation } from "../components/generator-presentation";

describe("GeneratorBadge", () => {
  it("renders the friendly generator label", async () => {
    const el = document.createElement("generator-badge");
    el.name = "two_tower";
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).toContain("Author/Topic");
    document.body.removeChild(el);
  });

  it.each([
    ["followed_users", "Following"],
    ["popularity", "Popular"],
    ["network_likes", "Followed Likes"],
  ])("maps %s to %s", async (name, label) => {
    const el = document.createElement("generator-badge");
    el.name = name;
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).toContain(label);
    document.body.removeChild(el);
  });

  it("does not display a percentage", async () => {
    const el = document.createElement("generator-badge");
    el.name = "followed_users";
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).not.toContain("%");
    document.body.removeChild(el);
  });

  it("defines every friendly legend entry and shares the Author/Topic alias", () => {
    expect(GENERATOR_LEGEND.map(({ label }) => label)).toEqual([
      "Author/Topic",
      "Following",
      "Followed Likes",
      "Prompt",
      "Popular",
      "Similar",
      "Random",
    ]);
    expect(generatorPresentation("two_tower_empty_history")).toBe(
      generatorPresentation("two_tower"),
    );
  });

  it("uses a unique data hue for every non-neutral generator source", () => {
    expect(generatorPresentation("followed_users")).toMatchObject({
      color: "var(--color-data-follow-text)",
      border: "var(--color-data-follow)",
    });
    expect(generatorPresentation("network_likes")).toMatchObject({
      color: "var(--color-data-liked)",
      border: "var(--color-data-liked)",
    });
    expect(generatorPresentation("popularity")).toMatchObject({
      color: "var(--color-data-popular)",
      border: "var(--color-data-popular)",
    });

    // Similar and Random share the neutral hue on purpose
    expect(generatorPresentation("post_similarity").color).toBe("var(--color-data-neutral)");
    expect(generatorPresentation("random_posts").color).toBe("var(--color-data-neutral)");

    const colors = GENERATOR_LEGEND.map(({ color }) => color).filter(
      (color) => color !== "var(--color-data-neutral)",
    );
    expect(colors).toHaveLength(5);
    expect(new Set(colors)).toHaveLength(colors.length);
  });
});
