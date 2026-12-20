import { describe, expect, it } from "vitest";
import {
  formatSourceDial,
  formatSourceShare,
  SETTINGS_NODES,
} from "../pages/settings-page-config";

describe("formatSourceDial", () => {
  it("names the five stops in order", () => {
    expect([0, 1, 2, 3, 4].map(formatSourceDial)).toEqual([
      "People you follow",
      "Mostly people you follow",
      "Balanced",
      "Mostly new voices",
      "New voices",
    ]);
  });

  it("shows the nearer word between stops, and the higher one halfway", () => {
    expect(formatSourceDial(0.49)).toBe("People you follow");
    expect(formatSourceDial(0.5)).toBe("Mostly people you follow");
    expect(formatSourceDial(2.49)).toBe("Balanced");
    expect(formatSourceDial(2.5)).toBe("Mostly new voices");
    expect(formatSourceDial(3.49)).toBe("Mostly new voices");
    expect(formatSourceDial(3.5)).toBe("New voices");
  });

  it("stays on the end words outside the range", () => {
    expect(formatSourceDial(-1)).toBe("People you follow");
    expect(formatSourceDial(9)).toBe("New voices");
  });
});

describe("formatSourceShare", () => {
  it.each([
    [0, "None"],
    [0.004, "None"],
    [0.01, "Very few"],
    [0.09, "Very few"],
    [0.1, "A few"],
    [0.19, "A few"],
    [0.2, "Some"],
    [0.34, "Some"],
    [0.35, "A lot"],
    [0.49, "A lot"],
    [0.5, "Most"],
    [0.99, "Most"],
    [1, "All"],
  ])("%s is %s", (share, word) => {
    expect(formatSourceShare(share)).toBe(word);
  });
});

describe("source help text", () => {
  it("has a text for the Source dial and the Where posts come from screen", () => {
    expect(SETTINGS_NODES.source?.description).toContain("One dial");
    expect(SETTINGS_NODES.where_posts_come_from?.description).toContain("others make room");
  });
});
