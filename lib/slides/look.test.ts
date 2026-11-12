import { describe, expect, it } from "vitest";
import { anchorOf, isBoldRole, isHeading, PLACE_HINTS, SCHOOL_HEADING, THEME_NAMES, themeLook } from "./look";
import { TEXT_ROLES, THEMES } from "./model";

/** A deck's look: each theme's colours, the school's heading colour, and where words sit. */

describe("a theme", () => {
  it("draws the school's headings in the school's colour, and Rahat's navy until one is picked", () => {
    expect(themeLook("school", "#7A1F2B").heading).toBe("#7A1F2B");
    expect(themeLook("school").heading).toBe(SCHOOL_HEADING);
    expect(themeLook("school", "red").heading).toBe(SCHOOL_HEADING);
    expect(themeLook("school", "#7a1f2b").heading).toBe(SCHOOL_HEADING);
  });

  it("is the same in every school for the four plain themes, and every theme has a name", () => {
    expect(themeLook("night", "#7A1F2B")).toEqual(themeLook("night"));
    expect(themeLook("night").background).toBe("#111827");
    for (const t of THEMES) {
      expect(THEME_NAMES[t]).toBeTruthy();
      expect(Object.values(themeLook(t)).every((c) => /^#[0-9A-F]{6}$/.test(c))).toBe(true);
    }
  });
});

describe("a text box's words", () => {
  it("sit in the middle for a title and from the top otherwise; titles are bold and headings coloured", () => {
    expect(anchorOf("title")).toBe("middle");
    expect(anchorOf("body")).toBe("top");
    expect([isBoldRole("title"), isBoldRole("subtitle")]).toEqual([true, false]);
    expect([isHeading("subtitle"), isHeading("body")]).toEqual([true, false]);
    for (const r of TEXT_ROLES) expect(PLACE_HINTS[r]).toMatch(/^Click to add/);
  });
});
