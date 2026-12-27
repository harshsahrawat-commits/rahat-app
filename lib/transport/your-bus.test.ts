import { describe, expect, it } from "vitest";
import { movesInWords, type MoveRow } from "./your-bus";

// "Joining and leaving" on Your bus, the one page a driver and a marshal have
// (docs/transport.md). Its stops and children are lib/transport/bus-day.test.ts.

describe("who joins and leaves the bus", () => {
  const move = (over: Partial<MoveRow>): MoveRow => ({
    student_id: "aarav",
    child: "Aarav Test",
    section: "6-B",
    trip: "to_school",
    what: "joins",
    on_day: "2027-01-04",
    until: null,
    stop: "Sector 21 market",
    at: "07:05:00",
    was_stop: null,
    ...over,
  });

  it("a child who joins both ways on one day is said once, with the stop and time each way", () => {
    expect(movesInWords([move({}), move({ trip: "to_home", at: "14:40:00" })])).toEqual([
      {
        key: "joins 2027-01-04 ",
        what: "joins",
        days: "From 4 January 2027",
        children: [{ id: "aarav", name: "Aarav Test", section: "6-B", lines: ["To school: Sector 21 market at 7:05 am", "To home: Sector 21 market at 2:40 pm"] }],
      },
    ]);
  });

  it("a child on the bus for some days is said with the last of them", () => {
    expect(movesInWords([move({ until: "2027-01-08" })])[0]?.days).toBe("4 January 2027 to 8 January 2027");
    expect(movesInWords([move({ until: "2027-01-04" })])[0]?.days).toBe("4 January 2027");
  });

  it("a child who leaves is said with the stop they no longer use, never the bus they go to", () => {
    const [group] = movesInWords([move({ what: "leaves", stop: null, at: null, was_stop: "Sector 21 market" })]);
    expect(group).toMatchObject({ what: "leaves", days: "From 4 January 2027", children: [{ lines: ["To school: no longer at Sector 21 market"] }] });
  });

  it("a child who gets another stop on the same bus is said with both", () => {
    const [group] = movesInWords([move({ what: "moves", stop: "Shiv temple", at: "07:15:00", was_stop: "Sector 21 market" })]);
    expect(group).toMatchObject({ what: "moves", children: [{ lines: ["To school: Shiv temple at 7:15 am instead of Sector 21 market"] }] });
  });

  it("children who join from the same day stand together, apart from another day, other last days and those who leave, in the database's order", () => {
    const groups = movesInWords([
      move({}),
      move({ what: "leaves", stop: null, at: null, was_stop: "Shiv temple", student_id: "kabir", child: "Kabir Test" }),
      move({ student_id: "diya", child: "Diya Test" }),
      move({ student_id: "meera", child: "Meera Test", until: "2027-01-08" }),
      move({ on_day: "2027-01-09", student_id: "rohan", child: "Rohan Test" }),
    ]);
    expect(groups.map((g) => [g.what, g.days, g.children.map((c) => c.name)])).toEqual([
      ["joins", "From 4 January 2027", ["Aarav Test", "Diya Test"]],
      ["leaves", "From 4 January 2027", ["Kabir Test"]],
      ["joins", "4 January 2027 to 8 January 2027", ["Meera Test"]],
      ["joins", "From 9 January 2027", ["Rohan Test"]],
    ]);
  });
});
