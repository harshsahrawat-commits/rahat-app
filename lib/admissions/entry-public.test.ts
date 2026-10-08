import { describe, expect, it } from "vitest";
import { listEntries, matchesSearch, pointsByCriterion, type PublicChild } from "./entry-public";
import { orderEntries, standingOf } from "./entry-lists";

/**
 * The public lists' own reckoning (docs/admissions.md, step 17): the first
 * list read as the Lists page's entries, finding a child, and each
 * criterion's points. What is up on which day is the database's, proven in
 * the tenant-isolation suite.
 */

const child = (over: Partial<PublicChild> & Pick<PublicChild, "reference" | "first_name">): PublicChild => ({
  last_name: "Rao",
  applied_group: "general",
  ...over,
});

describe("listEntries", () => {
  it("reads the first list as entries the Lists page orders and places", () => {
    const entries = listEntries([
      child({ reference: "ADM-3", first_name: "Chen", seat_group: "general", points: 70, outcome: "waiting", place: 1, breakdown: [{ kind: "distance", points: 70 }] }),
      child({ reference: "ADM-1", first_name: "Tara", seat_group: "general", points: 75, outcome: "offered", place: 1, twin_set: "t" }),
      child({ reference: "ADM-2", first_name: "Tarun", seat_group: "general", points: 70, outcome: "offered", place: 2, twin_set: "t" }),
    ]);
    expect(orderEntries(entries).map((e) => e.childName)).toEqual(["Tara Rao", "Tarun Rao", "Chen Rao"]);
    const group = { fill: "points" as const, seats: 1 };
    expect(standingOf(entries[0]!, group, entries)).toEqual({ kind: "waiting", place: 1 });
    expect(entries[0]!.breakdown).toEqual([{ kind: "distance", status: "accepted", points: 70 }]);
  });
});

describe("matchesSearch", () => {
  const tara = { first_name: "Tara", last_name: "Rao Singh", reference: "ADM-7F3A-91C2" };

  it("finds a child by any words of the name, in any case", () => {
    expect(matchesSearch(tara, "tara")).toBe(true);
    expect(matchesSearch(tara, "  singh TARA ")).toBe(true);
    expect(matchesSearch(tara, "tarun")).toBe(false);
  });

  it("finds a child by the reference, typed with or without the dashes", () => {
    expect(matchesSearch(tara, "ADM-7F3A-91C2")).toBe(true);
    expect(matchesSearch(tara, "7f3a 91c2")).toBe(true);
    expect(matchesSearch(tara, "91c2")).toBe(true);
    expect(matchesSearch(tara, "ADM-0000")).toBe(false);
  });

  it("shows everyone for an empty search", () => {
    expect(matchesSearch(tara, "   ")).toBe(true);
  });
});

describe("pointsByCriterion", () => {
  it("gives each of the scheme's criteria in its order: the points, none when not claimed, and a claim being checked", () => {
    expect(
      pointsByCriterion(
        ["distance", "sibling", "girl_child"],
        [
          { kind: "girl_child", points: 5 },
          { kind: "distance", points: 0, checking: true },
          { kind: "staff_child", points: 10 },
        ],
      ),
    ).toEqual([
      { kind: "distance", points: 0, checking: true },
      { kind: "sibling", points: null, checking: false },
      { kind: "girl_child", points: 5, checking: false },
    ]);
  });
});
