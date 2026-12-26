import { describe, expect, it } from "vitest";
import { journeysOf, movesInWords, tripAt, type ChildOnBus, type MoveRow, type StopOnBus } from "./your-bus";

// Your bus, the one page a driver and a marshal have (docs/transport.md):
// check 7 of the plan, "Kavita (marshal of Bus 4) signs in and sees Bus 4
// today: its stops in order and the 48 children at them."

const stop = (id: string, name: string, toSchool: string | null, toHome: string | null, route = "Rohini Sector 21"): StopOnBus => ({
  route_id: `r-${route}`,
  route,
  stop_id: id,
  stop: name,
  to_school: toSchool,
  to_home: toHome,
});
const MARKET = stop("market", "Sector 21 market", "07:05:00", "14:40:00");
const TEMPLE = stop("temple", "Shiv temple", "07:15:00", "14:30:00");
const GATE = stop("gate", "Gate 3", null, "14:20:00");
const child = (student: string, name: string, at: string, trip: string, section: string | null = "6-B"): ChildOnBus => ({ student_id: student, child: name, section, stop_id: at, trip });

describe("the stops of a driver's or marshal's own bus", () => {
  it("Kavita (marshal of Bus 4) sees the stops in the order the bus reaches them, each way, with the children at each", () => {
    const journeys = journeysOf(
      [MARKET, TEMPLE, GATE],
      [child("aarav", "Aarav Test", "market", "to_school"), child("diya", "Diya Test", "temple", "to_school", "1-A"), child("aarav", "Aarav Test", "gate", "to_home")],
    );
    expect(journeys.to_school).toEqual([
      {
        id: "r-Rohini Sector 21",
        name: "Rohini Sector 21",
        children: 2,
        stops: [
          { id: "market", name: "Sector 21 market", at: "07:05", children: [{ id: "aarav", name: "Aarav Test", section: "6-B", isNew: false }] },
          { id: "temple", name: "Shiv temple", at: "07:15", children: [{ id: "diya", name: "Diya Test", section: "1-A", isNew: false }] },
        ],
      },
    ]);
    // The way home runs the other way round, and Gate 3 is used on it alone.
    expect(journeys.to_home.map((r) => [r.children, r.stops.map((s) => [s.name, s.children.length])])).toEqual([
      [1, [["Gate 3", 1], ["Shiv temple", 0], ["Sector 21 market", 0]]],
    ]);
  });

  it("a bus that runs two routes, one after the other, shows them apart, the earlier first", () => {
    const late = stop("lake", "Lake view", "06:30:00", "15:30:00", "Pitampura");
    const journeys = journeysOf([MARKET, late], []);
    expect(journeys.to_school.map((r) => r.name)).toEqual(["Pitampura", "Rohini Sector 21"]);
    expect(journeys.to_home.map((r) => r.name)).toEqual(["Rohini Sector 21", "Pitampura"]);
  });

  it("a journey the bus does not make today has no route on it", () => {
    expect(journeysOf([GATE], []).to_school).toEqual([]);
  });
});

describe("the mark New beside a child", () => {
  const marked = (moved: { student_id: string; trip: string }[]) => {
    const both = (student: string, name: string) => ["to_school", "to_home"].map((trip) => child(student, name, "market", trip));
    const journeys = journeysOf([MARKET, TEMPLE], [...both("aarav", "Aarav Test"), ...both("diya", "Diya Test")], moved);
    const on = (trip: "to_school" | "to_home") => journeys[trip].flatMap((r) => r.stops.flatMap((s) => s.children.filter((c) => c.isNew).map((c) => c.name)));
    return { to_school: on("to_school"), to_home: on("to_home") };
  };

  it("Diya, new on the way home alone, is marked on the way home alone", () => {
    expect(marked([{ student_id: "diya", trip: "to_home" }])).toEqual({ to_school: [], to_home: ["Diya Test"] });
  });

  it("nobody is marked on a route where every child is new, such as a school's first week or a route another bus ran until now", () => {
    expect(marked([{ student_id: "diya", trip: "to_school" }, { student_id: "aarav", trip: "to_school" }, { student_id: "diya", trip: "to_home" }])).toEqual({ to_school: [], to_home: ["Diya Test"] });
  });
});

describe("which journey Your bus opens on", () => {
  const journeys = journeysOf([MARKET, TEMPLE], []);
  it("the way to school until an hour after its last stop, then the way home", () => {
    expect(tripAt(journeys, "05:30")).toBe("to_school");
    expect(tripAt(journeys, "08:15")).toBe("to_school");
    expect(tripAt(journeys, "08:16")).toBe("to_home");
    expect(tripAt(journeys, "21:00")).toBe("to_home");
  });
  it("the only journey the bus makes, whatever the time", () => {
    expect(tripAt(journeysOf([GATE], []), "06:00")).toBe("to_home");
    expect(tripAt(journeysOf([stop("s", "S", "07:00:00", null)], []), "18:00")).toBe("to_school");
    expect(tripAt(journeysOf([], []), "18:00")).toBe("to_school");
  });
});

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
