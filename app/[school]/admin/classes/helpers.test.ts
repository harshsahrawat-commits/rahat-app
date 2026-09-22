import { describe, expect, it } from "vitest";
import { classesCopy } from "./copy";
import {
  bySectionName,
  checkClassFields,
  checkSectionFields,
  dropIndex,
  isWholeOrder,
  movedCount,
  orderAfterDrop,
  orderAfterMove,
  orderWithNew,
  ordinal,
  parseCapacity,
  parseSectionNames,
  placementFrom,
  placementValue,
  renumber,
  sameOrder,
  shortNameFrom,
  suggestedPlacement,
  usualOrder,
} from "./helpers";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";

// The worked-out rules of the Classes and Sections pages. The actions that
// rely on them are tested in app/actions/setup-classes.test.ts.

describe("where a new Class goes", () => {
  const usual = [
    { id: "nur", level: -2 },
    { id: "lkg", level: -1 },
    { id: "ukg", level: 0 },
    { id: "c1", level: 1 },
    { id: "c2", level: 2 },
    { id: "c12", level: 12 },
  ];

  it("goes after the last Class of the same or an earlier year", () => {
    expect(suggestedPlacement(usual, 1)).toEqual({ after: "c1" });
    expect(suggestedPlacement(usual, 5)).toEqual({ after: "c2" });
  });

  it("goes first when every Class with a year is later, and last after the last one", () => {
    expect(suggestedPlacement(usual, -3)).toBe("start");
    expect(suggestedPlacement(usual, 12)).toBe("end");
  });

  it("goes last for None of these, for a first Class, and when no Class has a year", () => {
    expect(suggestedPlacement(usual, null)).toBe("end");
    expect(suggestedPlacement([], 4)).toBe("end");
    expect(suggestedPlacement([{ id: "a", level: null }], 4)).toBe("end");
  });

  it("puts the new Class into the order at that place", () => {
    expect(orderWithNew(["a", "b"], "n", "start")).toEqual(["n", "a", "b"]);
    expect(orderWithNew(["a", "b"], "n", "end")).toEqual(["a", "b", "n"]);
    expect(orderWithNew(["a", "b"], "n", { after: "a" })).toEqual(["a", "n", "b"]);
    expect(orderWithNew(["a", "b"], "n", { after: "gone" })).toBeNull();
  });

  it("round-trips a placement through a select's value", () => {
    for (const p of ["start", "end", { after: "c1" }] as const) expect(placementFrom(placementValue(p))).toEqual(p);
  });
});

describe("moving a Class and renumbering", () => {
  it("swaps it with its neighbour and says its new place", () => {
    expect(orderAfterMove(["a", "b", "c"], "b", "up")).toEqual({ kind: "moved", order: ["b", "a", "c"], position: 1 });
    expect(orderAfterMove(["a", "b", "c"], "b", "down")).toEqual({ kind: "moved", order: ["a", "c", "b"], position: 3 });
  });

  it("will not move past either end, nor move a Class that has gone", () => {
    expect(orderAfterMove(["a", "b"], "a", "up")).toEqual({ kind: "at_end" });
    expect(orderAfterMove(["a", "b"], "b", "down")).toEqual({ kind: "at_end" });
    expect(orderAfterMove(["a", "b"], "z", "up")).toEqual({ kind: "gone" });
  });

  it("writes only the numbers that change, and heals two Classes sharing a number", () => {
    const rows = [
      { id: "a", sort_order: 1 },
      { id: "b", sort_order: 2 },
      { id: "c", sort_order: 2 },
    ];
    expect(renumber(rows, ["a", "b", "c"])).toEqual([{ id: "c", sort_order: 3 }]);
    expect(renumber(rows, ["b", "a", "c"])).toEqual([
      { id: "b", sort_order: 1 },
      { id: "a", sort_order: 2 },
      { id: "c", sort_order: 3 },
    ]);
  });
});

describe("dragging a Class, and the usual order", () => {
  it("takes a Class out and puts it in its new place", () => {
    expect(orderAfterDrop(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(orderAfterDrop(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(orderAfterDrop(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
    // A place outside the list changes nothing.
    expect(orderAfterDrop(["a", "b", "c"], 0, 3)).toEqual(["a", "b", "c"]);
    expect(orderAfterDrop(["a", "b", "c"], -1, 0)).toEqual(["a", "b", "c"]);
  });

  it("lands a dragged row by counting the other rows whose middle it has passed", () => {
    // Rows 40px tall: middles at 20, 60, 100, 140.
    const middles = [20, 60, 100, 140];
    expect(dropIndex(middles, 0, 20)).toBe(0);
    expect(dropIndex(middles, 0, 61)).toBe(1);
    expect(dropIndex(middles, 0, 500)).toBe(3);
    expect(dropIndex(middles, 3, 59)).toBe(1);
    expect(dropIndex(middles, 3, -50)).toBe(0);
    expect(dropIndex(middles, 1, 60)).toBe(1);
  });

  it("puts pre-primary first, then Class I to XII, and keeps ties and None of these in their order", () => {
    const classes = [
      { id: "i", level: 1 },
      { id: "remedial", level: null },
      { id: "nur", level: -2 },
      { id: "xii", level: 12 },
      { id: "bridge", level: null },
      { id: "pre", level: -3 },
      { id: "kg", level: 0 },
      { id: "ukg", level: 0 },
    ];
    expect(usualOrder(classes).map((c) => c.id)).toEqual(["pre", "nur", "kg", "ukg", "i", "xii", "remedial", "bridge"]);
    // Already in order: nothing moves.
    const sorted = usualOrder(classes);
    expect(usualOrder(sorted)).toEqual(sorted);
  });

  it("compares orders and counts the Classes that moved", () => {
    expect(sameOrder(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameOrder(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameOrder(["a"], ["a", "b"])).toBe(false);
    expect(movedCount(["a", "b", "c", "d"], ["a", "c", "b", "d"])).toBe(2);
    expect(movedCount(["a", "b"], ["a", "b"])).toBe(0);
  });

  it("accepts a new order only when it holds every Class of the school once", () => {
    expect(isWholeOrder(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
    expect(isWholeOrder(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(isWholeOrder(["a", "b", "c"], ["a", "b", "b"])).toBe(false);
    expect(isWholeOrder(["a", "b", "c"], ["a", "b", "z"])).toBe(false);
    expect(isWholeOrder(["a", "b"], ["a", 2])).toBe(false);
  });
});

describe("a Class's names and year", () => {
  it("suggests a short name by dropping a leading word for Class", () => {
    expect(shortNameFrom("Class IV")).toBe("IV");
    expect(shortNameFrom("  grade   4 ")).toBe("4");
    expect(shortNameFrom("Standard XII")).toBe("XII");
    expect(shortNameFrom("Nursery")).toBe("Nursery");
    expect(shortNameFrom("Class")).toBe("Class");
  });

  it("suggests nothing when the name is too long to be a short name", () => {
    // Otherwise the admin is shown a value the database refuses.
    expect(shortNameFrom("Classical Dance")).toBe("");
    expect(shortNameFrom("Bridge course")).toBe("");
    expect(shortNameFrom("Class Bridge course")).toBe("");
    expect(shortNameFrom("Balvatika 1")).toBe("Balvatika 1");
  });

  it("needs a name, a short name and a year, each within the database's limits", () => {
    const ok = { name: " Class  IV ", shortName: "IV", level: 4 };
    expect(checkClassFields(ok)).toEqual({ ok: true, name: "Class IV", shortName: "IV", level: 4 });
    expect(checkClassFields({ ...ok, level: null })).toMatchObject({ ok: true, level: null });
    expect(checkClassFields({ ...ok, name: " " })).toMatchObject({ field: "name", reason: "name_missing" });
    expect(checkClassFields({ ...ok, name: "x".repeat(41) })).toMatchObject({ reason: "name_too_long" });
    expect(checkClassFields({ ...ok, shortName: "" })).toMatchObject({ field: "shortName", reason: "short_missing" });
    expect(checkClassFields({ ...ok, shortName: "x".repeat(13) })).toMatchObject({ reason: "short_too_long" });
    expect(checkClassFields({ ...ok, level: undefined })).toMatchObject({ field: "level", reason: "level_missing" });
    expect(checkClassFields({ ...ok, level: 13 })).toMatchObject({ reason: "level_invalid" });
    expect(checkClassFields({ ...ok, level: -4 })).toMatchObject({ reason: "level_invalid" });
    expect(checkClassFields({ ...ok, level: 2.5 })).toMatchObject({ reason: "level_invalid" });
  });
});

describe("Section names and capacity", () => {
  it("reads names separated by commas, cleaned, with empty ones dropped", () => {
    expect(parseSectionNames(" A, b ,, C  ")).toEqual({ ok: true, names: ["A", "b", "C"] });
    expect(parseSectionNames("Rose,  Lily ")).toEqual({ ok: true, names: ["Rose", "Lily"] });
  });

  it("means one Section with no name when nothing is typed", () => {
    expect(parseSectionNames("")).toEqual({ ok: true, names: [] });
    expect(parseSectionNames(" , ")).toEqual({ ok: true, names: [] });
  });

  it("refuses a name given twice in any case, a name that is too long, and too many names", () => {
    expect(parseSectionNames("A, B, a")).toEqual({ ok: false, reason: "duplicate", name: "a" });
    expect(parseSectionNames(`A, ${"x".repeat(21)}`)).toMatchObject({ ok: false, reason: "too_long" });
    expect(parseSectionNames(Array.from({ length: 31 }, (_, i) => String(i + 1)).join(","))).toEqual({
      ok: false,
      reason: "too_many",
    });
  });

  it("takes a capacity from 1 to 999 as a whole number, or none", () => {
    expect(parseCapacity("")).toEqual({ ok: true, value: null });
    expect(parseCapacity(" 40 ")).toEqual({ ok: true, value: 40 });
    expect(parseCapacity("0")).toEqual({ ok: false });
    expect(parseCapacity("1000")).toEqual({ ok: false });
    expect(parseCapacity("40.5")).toEqual({ ok: false });
    expect(parseCapacity("forty")).toEqual({ ok: false });
  });

  it("checks one Section's name and capacity", () => {
    expect(checkSectionFields({ name: " B ", capacity: 40 })).toEqual({ ok: true, name: "B" });
    expect(checkSectionFields({ name: "  ", capacity: null })).toEqual({ ok: true, name: null });
    expect(checkSectionFields({ name: "x".repeat(21), capacity: null })).toMatchObject({ field: "name" });
    expect(checkSectionFields({ name: "A", capacity: 0 })).toMatchObject({ field: "capacity" });
  });

  it("orders Sections as people count: the unnamed one first, then 1, 2, 10", () => {
    const names = ["10", "B", null, "2", "a"].map((name) => ({ name }));
    expect(names.sort(bySectionName).map((s) => s.name)).toEqual([null, "2", "10", "a", "B"]);
  });
});

describe("small words", () => {
  it("writes ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 15, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "15th", "21st", "22nd", "23rd", "101st", "111th",
    ]);
  });

});

describe("the page's words", () => {
  /** Every string the copy holds or builds, for a few sample inputs. */
  function allWords(t = DEFAULT_TERMS): string[] {
    const out: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") out.push(v);
      else if (typeof v === "function") {
        const f = v as (...args: unknown[]) => unknown;
        for (const args of [["Class IV", "2026-27"], [3, 4], [1, 1], [0, 15], ["roman", t]]) {
          try {
            walk(f(...args));
          } catch {
            // Not every sample fits every function.
          }
        }
      } else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(classesCopy(t));
    return out.filter((s) => s.length > 0);
  }

  it("keeps Rahat's calm voice: no exclamation marks, no emoji, plain apostrophes", () => {
    for (const s of allWords()) {
      expect(s, s).not.toMatch(/!/);
      expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(s, s).not.toMatch(/&rsquo;|&apos;|’/);
    }
  });

  it("never names the hidden split or a table or column", () => {
    for (const s of allWords()) {
      expect(s, s).not.toMatch(
        /\b(division|primary|secondary|class_levels|standard_level|taught_to|by_choice|whole_section|choice_block|sort_order|short_name)\b/i,
      );
    }
  });

  it("writes Class and Section only with capitals, as the school's own terms", () => {
    for (const s of allWords()) {
      expect(s, s).not.toMatch(/\bsections?\b/);
      expect(s, s).not.toMatch(/(?<!co-)\bclass(es)?\b/);
    }
  });

  it("follows the school's words: a school that says Grade and Division sees them", () => {
    const words = allWords(termsFor({ termForClass: "Grade", termForSection: "Division" }));
    expect(words).toContain("Grades and Divisions");
    for (const s of words) expect(s, s).not.toMatch(/\bSections?\b/);
  });
});
