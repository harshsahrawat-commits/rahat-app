import { describe, expect, it } from "vitest";
import { anchorOf, brandPlaces, isBoldRole, isHeading, PLACE_HINTS, SCHOOL_HEADING, THEME_NAMES, themeLook } from "./look";
import { LAYOUTS, LAYOUT_IDS } from "./layouts";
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

describe("the school's marks", () => {
  const brand = { name: "DPS Rohini", logo: "data:image/png;base64,AA==" };

  it("go on the title slide, logo above the title and the name near the foot, and small in the corner of the others", () => {
    const title = brandPlaces("title", brand);
    expect(title.logo).toMatchObject({ corner: false });
    expect(title.name).not.toBeNull();
    const other = brandPlaces("title-points", brand);
    expect(other.logo).toMatchObject({ corner: true });
    expect(other.name).toBeNull();
  });

  it("are only the name on the title slide for a school with no logo", () => {
    expect(brandPlaces("title", { ...brand, logo: null })).toEqual({ logo: null, name: expect.any(Object) });
    expect(brandPlaces("blank", { ...brand, logo: null })).toEqual({ logo: null, name: null });
  });

  it("sit on the slide, and clear of every layout's places", () => {
    const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const layout of LAYOUT_IDS) {
      const places = brandPlaces(layout, brand);
      for (const mark of [places.logo, places.name]) {
        if (!mark) continue;
        expect(mark.x + mark.w).toBeLessThanOrEqual(100);
        expect(mark.y + mark.h).toBeLessThanOrEqual(100);
        for (const slot of LAYOUTS[layout].slots) expect(overlaps(mark, slot)).toBe(false);
      }
    }
  });
});
