import { describe, expect, it } from "vitest";
import { drawsNeeded, likelyTwins, nextRound, orderEntries, roundsOf, seatPlan, standingOf, twinsOf, type ListEntry, type TwinCandidate } from "./entry-lists";

/**
 * The lists page's own reckoning (docs/admissions.md, step 16): the seats a
 * Class's list fills, the order and standing of each child, the draws left,
 * and the twins Rahat suggests. The lists themselves are built by the
 * database, proven in the tenant-isolation suite.
 */

const entry = (over: Partial<ListEntry> & Pick<ListEntry, "applicationId" | "outcome">): ListEntry => ({
  childName: over.applicationId,
  reference: "ADM-0000-0000",
  seatGroup: "general",
  appliedGroup: "general",
  points: 0,
  breakdown: [],
  twinSet: null,
  place: null,
  ...over,
});

describe("seatPlan", () => {
  it("takes a quarter for the Directorate, keeps each group's seats and passes the empty ones to the general seats", () => {
    const plan = seatPlan(
      {
        seats: 40,
        generalFill: "points",
        groups: [
          { kind: "sibling", seats: 4, fill: "lottery" },
          { kind: "alumni", seats: 3, fill: "points" },
          { kind: "management", seats: 5, fill: "discretion" },
        ],
      },
      (g) => ({ sibling: 9, alumni: 1, staff_child: 0, general: 30 })[g],
    );
    expect(plan).toEqual({
      declared: 40,
      directorate: 10,
      open: 30,
      management: 5,
      groups: [
        { kind: "sibling", fill: "lottery", declared: 4, held: 0, seats: 4, passed: 0, children: 9 },
        { kind: "alumni", fill: "points", declared: 3, held: 0, seats: 3, passed: 0, children: 1 },
        // 30 open - 12 kept = 18, and the 2 the alumni seats leave empty.
        { kind: "general", fill: "points", declared: 18, held: 0, seats: 20, passed: 2, children: 30 },
      ],
    });
  });

  it("rounds the Directorate's quarter up, as the scheme does", () => {
    expect(seatPlan({ seats: 13, generalFill: "lottery", groups: [] }, () => 0)).toMatchObject({ directorate: 4, open: 9, groups: [{ kind: "general", seats: 9 }] });
  });

  it("on a later list, fills only the seats children did not keep, as entry_list_compute does (step 21b)", () => {
    const plan = seatPlan(
      {
        seats: 40,
        generalFill: "points",
        groups: [
          { kind: "sibling", seats: 4, fill: "lottery" },
          { kind: "alumni", seats: 3, fill: "points" },
        ],
      },
      // Still waiting: 2 for the sibling seats, none for the alumni seats, 12 for the general seats.
      (g) => ({ sibling: 2, alumni: 0, staff_child: 0, general: 12 })[g],
      // Kept: 3 sibling seats, 1 alumni seat, 19 general seats (one of them over, for twins).
      (g) => ({ sibling: 3, alumni: 1, staff_child: 0, general: 19 })[g],
    );
    expect(plan.groups).toEqual([
      { kind: "sibling", fill: "lottery", declared: 4, held: 3, seats: 1, passed: 0, children: 2 },
      // Nobody waits for the 2 alumni seats left, so they pass to the general seats.
      { kind: "alumni", fill: "points", declared: 3, held: 1, seats: 2, passed: 0, children: 0 },
      // 30 open - 7 kept for groups = 23, + 2 passed, - 19 kept = 6.
      { kind: "general", fill: "points", declared: 23, held: 19, seats: 6, passed: 2, children: 12 },
    ]);
  });

  it("never fills fewer than no seats, when twins took one over", () => {
    const plan = seatPlan({ seats: 8, generalFill: "points", groups: [] }, () => 3, () => 7);
    expect(plan.groups).toEqual([{ kind: "general", fill: "points", declared: 6, held: 7, seats: 0, passed: 0, children: 3 }]);
  });
});

describe("rounds (step 21b)", () => {
  const steps = [
    { step: "first_list", startsOn: "2027-01-23" },
    { step: "second_list", startsOn: "2027-02-09" },
    { step: "later_list", startsOn: "2027-03-05" },
    { step: "closing", startsOn: "2027-03-19" },
  ];

  it("are the lists the scheme has a day for, in order", () => {
    expect(roundsOf(steps)).toEqual([
      { round: "first", on: "2027-01-23" },
      { round: "second", on: "2027-02-09" },
      { round: "later", on: "2027-03-05" },
    ]);
    expect(roundsOf(steps.filter((s) => s.step !== "second_list")).map((r) => r.round)).toEqual(["first", "later"]);
  });

  it("are built one after the other: the next is the first not published, none once all are", () => {
    expect(nextRound(["first", "second", "later"], new Set())).toBe("first");
    expect(nextRound(["first", "second", "later"], new Set(["first"] as const))).toBe("second");
    expect(nextRound(["first", "later"], new Set(["first"] as const))).toBe("later");
    expect(nextRound(["first", "second"], new Set(["first", "second"] as const))).toBeNull();
  });
});

describe("orderEntries and standingOf", () => {
  // A points list for 5 seats: 2 offered; 3 tied at 70 across the last 3 seats... and the waiting list.
  const entries = [
    entry({ applicationId: "Eli", outcome: "draw", place: 3, points: 50 }),
    entry({ applicationId: "Ana", outcome: "waiting", place: 2, points: 55 }),
    entry({ applicationId: "Tara", outcome: "offered", place: 2, points: 75, twinSet: "t" }),
    entry({ applicationId: "Bina", outcome: "draw", place: null, points: 70 }),
    entry({ applicationId: "Gita", outcome: "offered", place: 1, points: 75 }),
    entry({ applicationId: "Tarun", outcome: "offered", place: 2, points: 70, twinSet: "t" }),
    entry({ applicationId: "Chen", outcome: "draw", place: null, points: 70 }),
    entry({ applicationId: "Dev", outcome: "draw", place: 3, points: 50 }),
    entry({ applicationId: "Farah", outcome: "draw", place: null, points: 70 }),
  ];

  it("shows the offered first, then the tie for the last seats, then the waiting list by place", () => {
    expect(orderEntries(entries).map((e) => e.applicationId)).toEqual(["Gita", "Tara", "Tarun", "Bina", "Chen", "Farah", "Ana", "Dev", "Eli"]);
  });

  it("says what each place means: a seat, a tie for the seats left, the waiting list, a tie over waiting places", () => {
    const group = { fill: "points" as const, seats: 5 };
    const of = (name: string) => standingOf(entries.find((e) => e.applicationId === name)!, group, entries);
    expect(of("Gita")).toEqual({ kind: "offered", place: 1 });
    // Gita and the twins take 3 seats: 2 are left for the three tied at 70.
    expect(of("Bina")).toEqual({ kind: "tie_for_seats", points: 70, seats: 2 });
    expect(of("Ana")).toEqual({ kind: "waiting", place: 2 });
    expect(of("Dev")).toEqual({ kind: "tie_waiting", points: 50, from: 3, to: 4 });
    // Twins are tied at the higher twin's points.
    expect(standingOf(entry({ applicationId: "Lal", outcome: "draw", place: 1, points: 50, twinSet: "l" }), group, [
      entry({ applicationId: "Lal", outcome: "draw", place: 1, points: 50, twinSet: "l" }),
      entry({ applicationId: "Lila", outcome: "draw", place: 1, points: 55, twinSet: "l" }),
      entry({ applicationId: "Mohan", outcome: "draw", place: 1, points: 55 }),
    ])).toEqual({ kind: "tie_waiting", points: 55, from: 1, to: 2 });
  });

  it("puts a whole lottery to the draw", () => {
    expect(standingOf(entry({ applicationId: "Sia", outcome: "draw", seatGroup: "sibling" }), { fill: "lottery", seats: 4 }, [])).toEqual({ kind: "lottery", seats: 4 });
  });

  it("counts the draws a list still needs, one per lottery or tie", () => {
    expect(drawsNeeded(entries)).toEqual({ draws: 2, children: 5 });
    expect(
      drawsNeeded([...entries, entry({ applicationId: "Sia", outcome: "draw", seatGroup: "sibling" }), entry({ applicationId: "Sam", outcome: "draw", seatGroup: "sibling" })]),
    ).toEqual({ draws: 3, children: 7 });
    expect(drawsNeeded([entry({ applicationId: "Gita", outcome: "offered", place: 1 })])).toEqual({ draws: 0, children: 0 });
  });

  it("names a child's twins", () => {
    expect(twinsOf(entries.find((e) => e.applicationId === "Tara")!, entries)).toEqual(["Tarun"]);
    expect(twinsOf(entries.find((e) => e.applicationId === "Gita")!, entries)).toEqual([]);
  });
});

describe("likelyTwins", () => {
  const app = (over: Partial<TwinCandidate> & Pick<TwinCandidate, "id">): TwinCandidate => ({
    firstName: over.id,
    childName: `${over.id} Rao`,
    dateOfBirth: "2023-02-02",
    group: "general",
    contacts: ["9830000001"],
    twinSet: null,
    ...over,
  });

  it("suggests children with one birthday, one group and a parent's contact in common, under different names", () => {
    expect(likelyTwins([app({ id: "Tara" }), app({ id: "Tarun" }), app({ id: "Gita", dateOfBirth: "2023-05-05" })]).map((s) => s.map((a) => a.id))).toEqual([["Tara", "Tarun"]]);
  });

  it("links triplets through any parent's contact, and keeps different families apart", () => {
    const sets = likelyTwins([
      app({ id: "Ira", contacts: ["9830000001"] }),
      app({ id: "Isha", contacts: ["9830000001", "mother@example.test"] }),
      app({ id: "Ivan", contacts: ["mother@example.test"] }),
      app({ id: "Zoya", contacts: ["9830000099"] }),
    ]);
    expect(sets.map((s) => s.map((a) => a.id))).toEqual([["Ira", "Isha", "Ivan"]]);
  });

  it("leaves out the same name twice (a duplicate form, not twins), another group, and twins already confirmed", () => {
    expect(likelyTwins([app({ id: "a", firstName: "Tara" }), app({ id: "b", firstName: "tara " })])).toEqual([]);
    expect(likelyTwins([app({ id: "Tara" }), app({ id: "Tarun", group: "sibling" })])).toEqual([]);
    expect(likelyTwins([app({ id: "Tara", twinSet: "t" }), app({ id: "Tarun", twinSet: "t" })])).toEqual([]);
  });
});
