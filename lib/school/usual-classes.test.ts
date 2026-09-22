import { describe, expect, it } from "vitest";
import {
  LEVEL_RANGE,
  NUMBER_STYLES,
  classNumeral,
  levelOptions,
  numeralsInUse,
  usualClasses,
} from "./usual-classes";

describe("the usual Classes (one click, then editable)", () => {
  it("is Nursery, LKG, UKG, then Class I to Class XII, in that order", () => {
    const list = usualClasses("Class", "roman");
    expect(list.map((c) => c.name)).toEqual([
      "Nursery", "LKG", "UKG",
      "Class I", "Class II", "Class III", "Class IV", "Class V", "Class VI",
      "Class VII", "Class VIII", "Class IX", "Class X", "Class XI", "Class XII",
    ]);
    expect(list.map((c) => c.sortOrder)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
  });

  it("gives each its hidden level: pre-primary at zero and below, Class I to XII as 1 to 12", () => {
    const levels = usualClasses("Class", "roman").map((c) => c.standardLevel);
    expect(levels).toEqual([-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const l of levels) {
      expect(l).toBeGreaterThanOrEqual(LEVEL_RANGE.min);
      expect(l).toBeLessThanOrEqual(LEVEL_RANGE.max);
    }
  });

  it("writes names and Section labels the school's way, in all three styles", () => {
    const at = (style: (typeof NUMBER_STYLES)[number]) => usualClasses("Class", style)[10];
    expect(at("roman")).toMatchObject({ name: "Class VIII", shortName: "VIII" });
    expect(at("numbers")).toMatchObject({ name: "Class 8", shortName: "8" });
    expect(at("roman_names_number_labels")).toMatchObject({ name: "Class VIII", shortName: "8" });
    expect(usualClasses("Grade", "numbers")[6]).toMatchObject({ name: "Grade 4", shortName: "4" });
    expect(usualClasses("Standard", "roman")[0]).toMatchObject({ name: "Nursery", shortName: "Nursery" });
  });

  it("never repeats a name or a short name (both are unique in the database)", () => {
    for (const style of NUMBER_STYLES) {
      const list = usualClasses("Standard", style);
      expect(new Set(list.map((c) => c.name.toLowerCase())).size).toBe(list.length);
      expect(new Set(list.map((c) => c.shortName.toLowerCase())).size).toBe(list.length);
    }
  });
});

describe("classNumeral", () => {
  it("writes 1 to 12 in Roman numerals or as numbers", () => {
    expect(classNumeral(9, "roman")).toBe("IX");
    expect(classNumeral(12, "numbers")).toBe("12");
  });

  it("refuses anything outside 1 to 12", () => {
    expect(() => classNumeral(0, "roman")).toThrow(RangeError);
    expect(() => classNumeral(13, "numbers")).toThrow(RangeError);
  });
});

describe("numeralsInUse", () => {
  it("reads the school's numerals from its Class names", () => {
    expect(numeralsInUse(["Nursery", "Class IV"], "Class")).toBe("roman");
    expect(numeralsInUse(["LKG", "Grade 4"], "Grade")).toBe("numbers");
  });

  it("looks only at names made of the school's word and a number", () => {
    expect(numeralsInUse([], "Class")).toBe("roman");
    expect(numeralsInUse(["Nursery", "Balvatika 1", "Class 4"], "Class")).toBe("numbers");
    expect(numeralsInUse(["Nursery", "Balvatika 1"], "Class")).toBe("roman");
    expect(numeralsInUse(["Class 4 Science"], "Class")).toBe("roman");
  });
});

describe("levelOptions (Which year of school is this?)", () => {
  it("offers every level the database accepts, and none of these", () => {
    const opts = levelOptions("Class", "roman");
    const levels = opts.map((o) => o.level);
    expect(levels.filter((l) => l !== null)).toEqual(
      Array.from({ length: LEVEL_RANGE.max - LEVEL_RANGE.min + 1 }, (_, i) => LEVEL_RANGE.min + i),
    );
    expect(opts.at(-1)).toEqual({ level: null, label: "None of these" });
    expect(new Set(opts.map((o) => o.label)).size).toBe(opts.length);
  });

  it("counts the years before Class I back from it, in the school's words", () => {
    const opts = levelOptions("Grade", "numbers");
    expect(opts[0].label).toBe("4 years before Grade 1, such as Pre-Nursery or Playgroup");
    expect(opts[3].label).toBe("The year before Grade 1, such as UKG, KG II or Prep");
    expect(opts.find((o) => o.level === 12)?.label).toBe("Grade 12");
  });
});
