import { describe, expect, it } from "vitest";
import { averages, balance, bandsOf, classComingUp, inOrder, tickedOf, yearBefore, yearsToArrange, namedOnHome, waitingClasses, type NextYearChild, type YearRow } from "./next-year";

/**
 * What the Next year's Sections page works out for itself (the plan's checks 2, 7 and 8 of 22 December 2026). The
 * rules it shares with the database are held to it in supabase/rls.integration.test.ts.
 */

const year = (id: string, startsOn: string, endsOn: string, archivedAt: string | null = null): YearRow => ({ id, name: id, startsOn, endsOn, archivedAt });
const Y25 = year("2025-26", "2025-04-01", "2026-03-31");
const Y26 = year("2026-27", "2026-04-01", "2027-03-31");
const Y27 = year("2027-28", "2027-04-01", "2028-03-31");
const Y28 = year("2028-29", "2028-04-01", "2029-03-31");

const child = (n: number, more: Partial<NextYearChild> = {}): NextYearChild => ({
  studentId: `c${String(n).padStart(3, "0")}`,
  name: `Child ${n}`,
  fromLabel: "3-A",
  repeating: false,
  outcome: "placed",
  toSectionId: "4A",
  filledBy: "kept_together",
  setByName: null,
  average: null,
  marksOpen: true,
  marksHere: false,
  testsClosed: false,
  band: "none",
  ...more,
});

describe("which school year the page arranges", () => {
  it("in March 2027, with 2026-27 current, it is 2027-28, whose children come from 2026-27, though 2028-29 is set up too", () => {
    const years = [Y28, Y25, Y27, Y26];
    expect(yearsToArrange(years, Y26.id, new Set([Y27.id]), false).map((y) => y.id)).toEqual(["2027-28"]);
    expect(yearBefore(years, Y27.id)?.id).toBe("2026-27");
  });

  it("on 3 April 2027, with 2027-28 current, 2027-28 is still there to save a late list, and stays beside 2028-29", () => {
    expect(yearsToArrange([Y26, Y27], Y27.id, new Set([Y27.id]), false).map((y) => y.id)).toEqual(["2027-28"]);
    expect(yearsToArrange([Y26, Y27, Y28], Y27.id, new Set([Y27.id]), false).map((y) => y.id)).toEqual(["2028-29", "2027-28"]);
  });

  it("there is none before the admin sets next year up, with no current year, or when next year is archived", () => {
    expect(yearsToArrange([Y25, Y26], Y26.id, new Set(), false)).toEqual([]);
    expect(yearsToArrange([Y26, Y27], null, new Set(), false)).toEqual([]);
    expect(yearsToArrange([Y26, { ...Y27, archivedAt: "2027-01-01" }], Y26.id, new Set(), false)).toEqual([]);
  });

  it("on 3 April 2027 Mr Das (teacher; Section allotment for Class VI), whose list was never started, still finds 2027-28 to start it, while children are still in 2026-27", () => {
    expect(yearsToArrange([Y26, Y27], Y27.id, new Set(), true).map((y) => y.id)).toEqual(["2027-28"]);
  });

  it("Home names 2027-28 to whoever arranges it before it begins, and once it is current only while children are still in 2026-27", () => {
    expect(namedOnHome(Y27, Y26.id, true)).toBe(true);
    expect(namedOnHome(Y27, Y26.id, false)).toBe(true);
    expect(namedOnHome(Y27, Y27.id, true)).toBe(true);
    expect(namedOnHome(Y27, Y27.id, false)).toBe(false);
  });

  it("an archived year is never the year the children come from", () => {
    expect(yearBefore([Y25, { ...Y26, archivedAt: "2027-01-01" }, Y27], Y27.id)?.id).toBe("2025-26");
    expect(yearBefore([Y26], Y26.id)).toBeNull();
  });
});

describe("which Class the children come up from", () => {
  const classes = [
    { id: "nursery", sortOrder: 1 },
    { id: "three", sortOrder: 5 },
    { id: "old-prep", sortOrder: 6 },
    { id: "four", sortOrder: 7 },
  ];
  const all = new Set(["nursery", "three", "four"]);

  it("Class IV's children come from Class III, passing over an old Prep Class with no Section in either year, and Nursery has none before it", () => {
    expect(classComingUp(classes, all, all, "four")).toBe("three");
    expect(classComingUp(classes, all, all, "nursery")).toBeNull();
    expect(classComingUp(classes, all, all, "unknown")).toBeNull();
  });

  it("when Prep starts next year between Class III and Class IV, Class III's children go up into Prep and none come up to Class IV", () => {
    const next = new Set([...all, "old-prep"]);
    expect(classComingUp(classes, all, next, "old-prep")).toBe("three");
    expect(classComingUp(classes, all, next, "four")).toBeNull();
  });

  it("when Prep runs only this year, its children come up to Class IV, and Class III's wait for Prep", () => {
    const now = new Set([...all, "old-prep"]);
    expect(classComingUp(classes, now, all, "four")).toBe("old-prep");
  });
});

describe("the children waiting for a Class with no Sections next year", () => {
  it("Class III's two children waiting for Class IV and Nursery's one for Class III are counted by Class, in the school's order", () => {
    const classes = [
      { id: "four", sortOrder: 7 },
      { id: "three", sortOrder: 5 },
      { id: "nursery", sortOrder: 1 },
    ];
    const rows = [
      { waitsFor: "four", from: "three" },
      { waitsFor: "three", from: "nursery" },
      { waitsFor: "four", from: "three" },
    ];
    expect(waitingClasses(rows, classes)).toEqual([
      { forClassId: "three", fromClassId: "nursery", children: 1 },
      { forClassId: "four", fromClassId: "three", children: 2 },
    ]);
    expect(waitingClasses([], classes)).toEqual([]);
  });
});

describe("each child's average and third", () => {
  it("Ishaan's 18 of 20 and 35 of 50 average 80%, each test counting once", () => {
    expect(averages([{ studentId: "ishaan", obtained: 18, max: 20 }, { studentId: "ishaan", obtained: 35, max: 50 }]).get("ishaan")).toBe(80);
  });

  it("the 56 of Lotus's 60 Class V children with marks fall 19, 19 and 18 to a third, highest first, and the other four have no marks", () => {
    const kids = Array.from({ length: 60 }, (_, i) => ({ studentId: `c${String(i).padStart(3, "0")}`, average: i < 56 ? 100 - i : null, marksOpen: true }));
    const bands = [...kids].map((k) => bandsOf(kids).get(k.studentId));
    expect(["top", "middle", "bottom", "none"].map((b) => bands.filter((x) => x === b).length)).toEqual([19, 19, 18, 4]);
    expect(bands.slice(0, 19).every((b) => b === "top")).toBe(true);
    expect(bands.slice(38, 56).every((b) => b === "bottom")).toBe(true);
  });

  it("Kavya, whose marks Mr Das cannot open, is never counted as a child with no marks", () => {
    const bands = bandsOf([{ studentId: "kavya", average: null, marksOpen: false }, { studentId: "sara", average: null, marksOpen: true }]);
    expect(bands.get("kavya")).toBe("closed");
    expect(bands.get("sara")).toBe("none");
  });
});

describe("how each new Section is balanced", () => {
  it("4-B seats 40 and has 41 children, one of them a new admission, so it is over its seats; 4-A with exactly 40 is not", () => {
    const kids = [
      ...Array.from({ length: 40 }, (_, i) => child(i, { toSectionId: "4B", band: i < 10 ? "top" : "middle" })),
      ...Array.from({ length: 40 }, (_, i) => child(100 + i)),
    ];
    const [a, b] = balance(
      [
        { id: "4A", label: "4-A", capacity: 40, alreadyPlaced: 0 },
        { id: "4B", label: "4-B", capacity: 40, alreadyPlaced: 1 },
      ],
      kids,
    );
    expect([a!.children, a!.overSeats]).toEqual([40, false]);
    expect([b!.children, b!.overSeats, b!.bands.top, b!.bands.middle]).toEqual([41, true, 10, 30]);
  });

  it("a child leaving or not yet placed takes no seat, a child repeating is counted beside the thirds, and a Section with no seats set is never over", () => {
    const [a] = balance(
      [{ id: "4A", label: "4-A", capacity: null, alreadyPlaced: 0 }],
      [child(1, { band: "top" }), child(2, { outcome: "leaves", toSectionId: null }), child(3, { outcome: null, toSectionId: null }), child(4, { repeating: true, band: "closed" })],
    );
    expect(a).toMatchObject({ children: 2, repeating: 1, overSeats: false, bands: { top: 1, middle: 0, bottom: 0, none: 0, closed: 0 } });
  });
});

describe("the children ticked on the list", () => {
  it("Vikram ticks Kabir and Aarav, and Anita marks Kabir as repeating meanwhile: only Aarav, still in the table, is counted and moved", () => {
    expect(tickedOf(new Set(["kabir", "aarav"]), [{ studentId: "aarav" }, { studentId: "meera" }])).toEqual(["aarav"]);
    expect(tickedOf(new Set(["kabir"]), [{ studentId: "aarav" }])).toEqual([]);
  });
});

describe("the order the list is read in", () => {
  const kids = [
    child(1, { name: "Meera", toSectionId: "4B", fromLabel: "3-B", average: 70 }),
    child(2, { name: "Rohan", outcome: "leaves", toSectionId: null, fromLabel: "3-A", average: null }),
    child(3, { name: "Sara", outcome: null, toSectionId: null, fromLabel: "3-B", average: 95 }),
    child(4, { name: "Ishaan", toSectionId: "4A", fromLabel: "3-A", average: 80 }),
  ];
  const names = (o: Parameters<typeof inOrder>[2]) => inOrder(kids, [{ id: "4A" }, { id: "4B" }], o).map((c) => c.name);
  it("next year's Section puts Sara, not yet placed, first and Rohan, leaving, last; the other orders read as they say", () => {
    expect(names("next")).toEqual(["Sara", "Ishaan", "Meera", "Rohan"]);
    expect(names("now")).toEqual(["Ishaan", "Rohan", "Meera", "Sara"]);
    expect(names("average")).toEqual(["Sara", "Ishaan", "Meera", "Rohan"]);
    expect(names("name")).toEqual(["Ishaan", "Meera", "Rohan", "Sara"]);
  });
});
