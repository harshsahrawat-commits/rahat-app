import { describe, expect, it } from "vitest";
import { changesInWords, idsNamed, type ChangeNames, type ChangeRow } from "./changes";

// The log of every change in words (docs/transport.md, check 13). The rows are
// as the database writes them: supabase/rls.integration.test.ts ("check 13:
// the log keeps every change ...") reads the same shapes from a real one.

const KHAN = "khan";
const AT = "2026-12-22T10:42:10.123456+00:00"; // 4:12 pm in India

const names: ChangeNames = {
  buses: new Map([["bus4", "Bus 4"], ["bus9", "Bus 9"]]),
  routes: new Map([["rohini", "Rohini Sector 21"]]),
  stops: new Map([["market", "Sector 21 market, Rohini Sector 21"], ["metro", "Rohini West metro, Rohini Sector 21"]]),
  staff: new Map([[KHAN, "Mr Khan"], ["ramesh", "Ramesh"], ["suresh", "Suresh"]]),
  children: new Map([["aarav", "Aarav Sharma (6-B)"]]),
};

const row = (what: string, rest: Partial<ChangeRow>): ChangeRow => ({
  id: what,
  changed_at: AT,
  changed_by: KHAN,
  what,
  bus_id: null,
  route_id: null,
  stop_id: null,
  student_id: null,
  valid_from: null,
  valid_to: null,
  reason: null,
  was: {},
  becomes: {},
  ...rest,
});
const one = (what: string, rest: Partial<ChangeRow>) => {
  const line: Partial<ReturnType<typeof changesInWords>[number]["lines"][number]> = { ...changesInWords([row(what, rest)], names)[0]!.lines[0]! };
  delete line.id;
  return line;
};
const WORKSHOP = { valid_from: "2027-01-11", valid_to: "2027-01-15" };
const DAYS = "11 January 2027 to 15 January 2027";

describe("the log of every change (check 13)", () => {
  it("says who made a change, when in India's time, and why", () => {
    const [step] = changesInWords([row("route_bus", { route_id: "rohini", reason: "Bus 4 is in the workshop", ...WORKSHOP })], names);
    expect([step!.by, step!.day, step!.time, step!.reason]).toEqual(["Mr Khan", "2026-12-22", "16:12", "Bus 4 is in the workshop"]);
  });

  it("Bus 9 runs Rohini Sector 21 from 11 to 15 January in place of Bus 4", () => {
    const span = { from: "2027-01-11", to: "2027-01-15" };
    expect(one("route_bus", { route_id: "rohini", ...WORKSHOP, was: { bus: [{ bus_id: "bus4", ...span }] }, becomes: { bus: [{ bus_id: "bus9", ...span }] } })).toEqual({
      what: "Bus for the route",
      thing: "Rohini Sector 21",
      days: DAYS,
      was: ["Bus 4"],
      becomes: ["Bus 9"],
    });
  });

  it("what stood before is said with its days when it was not the same on all of them", () => {
    const line = one("route_bus", {
      route_id: "rohini",
      ...WORKSHOP,
      was: { bus: [{ bus_id: "bus4", from: "2027-01-11", to: "2027-01-12" }, { bus_id: "bus9", from: "2027-01-14", to: "2027-01-15" }] },
      becomes: { bus: [] },
    });
    expect(line.was).toEqual(["Bus 4 from 11 January 2027 to 12 January 2027; No bus on 13 January 2027; Bus 9 from 14 January 2027 to 15 January 2027"]);
    expect(line.becomes).toEqual(["No bus"]);
  });

  it("the stop Sector 21 market is at 6:55 in place of 7:05, and the drop is not mentioned because it did not change", () => {
    const span = { from: "2027-01-11", to: "2027-01-15" };
    expect(one("stop_times", { route_id: "rohini", stop_id: "market", ...WORKSHOP, was: { to_school: [{ at: "07:05:00", ...span }] }, becomes: { to_school: [{ at: "06:55:00", ...span }] } })).toEqual({
      what: "Stop times",
      thing: "Sector 21 market, Rohini Sector 21",
      days: DAYS,
      was: ["Pick-up: 7:05 am"],
      becomes: ["Pick-up: 6:55 am"],
    });
  });

  it("Suresh drives Bus 4 from 11 January in place of Ramesh, and nobody after a turn that goes", () => {
    const from = "2027-01-11";
    const line = one("crew", { bus_id: "bus4", valid_from: from, was: { driver: [{ staff_id: "ramesh", from, to: null }] }, becomes: { driver: [{ staff_id: "suresh", from, to: null }] } });
    expect(line).toEqual({ what: "Driver", thing: "Bus 4", days: "From 11 January 2027", was: ["Ramesh"], becomes: ["Suresh"] });
    expect(one("crew", { bus_id: "bus4", valid_from: from, was: { marshal: [{ staff_id: "ramesh", from, to: null }] }, becomes: { marshal: [] } })).toMatchObject({ what: "Marshal", becomes: ["Nobody"] });
  });

  it("Aarav gets a stop to school and home, and is taken off the bus home", () => {
    const from = "2027-01-11";
    const there = [{ stop_id: "market", from, to: null }];
    expect(one("child_placed", { route_id: "rohini", stop_id: "market", student_id: "aarav", valid_from: from, was: { to_school: [], to_home: [] }, becomes: { to_school: there, to_home: there } })).toEqual({
      what: "Child's stop",
      thing: "Aarav Sharma (6-B)",
      days: "From 11 January 2027",
      was: ["To school: No bus", "To home: No bus"],
      becomes: ["To school: Sector 21 market, Rohini Sector 21", "To home: Sector 21 market, Rohini Sector 21"],
    });
    expect(one("child_taken_off", { student_id: "aarav", valid_from: from, valid_to: from, was: { to_home: [{ stop_id: "market", from, to: from }] }, becomes: { to_home: [] } })).toEqual({
      what: "Child taken off",
      thing: "Aarav Sharma (6-B)",
      days: "11 January 2027",
      was: ["To home: Sector 21 market, Rohini Sector 21"],
      becomes: ["To home: No bus"],
    });
  });

  it("a bus is added with everything about it, changed with only what is different, and removed with what it was", () => {
    const bus4 = { name: "Bus 4", number_plate: "DL 1PC 4821", seats: 48 };
    expect(one("bus_added", { bus_id: "bus4", becomes: bus4 })).toEqual({ what: "Bus added", thing: "Bus 4", days: null, was: [], becomes: ["Bus 4", "DL 1PC 4821", "48 seats"] });
    expect(one("bus_added", { bus_id: "bus9", becomes: { name: "Bus 9", number_plate: null, seats: 40 } }).becomes).toEqual(["Bus 9", "40 seats"]);
    expect(one("bus_changed", { bus_id: "bus4", was: bus4, becomes: { ...bus4, seats: 50 } })).toMatchObject({ was: ["48 seats"], becomes: ["50 seats"] });
    expect(one("bus_changed", { bus_id: "bus4", was: bus4, becomes: { ...bus4, number_plate: null } })).toMatchObject({ was: ["DL 1PC 4821"], becomes: ["No number plate"] });
    expect(one("bus_removed", { bus_id: "bus4", was: bus4 })).toMatchObject({ what: "Bus removed", was: ["Bus 4", "DL 1PC 4821", "48 seats"], becomes: [] });
  });

  it("a route or a stop is added with its bus or its times, renamed with both names, and removed with the one it had", () => {
    const from = "2027-01-04";
    const days = { valid_from: from };
    expect(one("route_added", { route_id: "rohini", ...days, becomes: { name: "Rohini Sector 21", bus: [{ bus_id: "bus4", from, to: null }] } })).toMatchObject({ what: "Route added", was: [], becomes: ["Bus 4"] });
    expect(one("stop_added", { route_id: "rohini", stop_id: "market", ...days, becomes: { name: "Sector 21 market", to_school: [{ at: "07:05:00", from, to: null }], to_home: [] } })).toMatchObject({
      was: [],
      becomes: ["Pick-up: 7:05 am", "Drop: Not used"],
    });
    expect(one("route_changed", { route_id: "rohini", was: { name: "Rohini" }, becomes: { name: "Rohini Sector 21" } })).toMatchObject({ what: "Route renamed", was: ["Rohini"], becomes: ["Rohini Sector 21"] });
    expect(one("stop_removed", { stop_id: "market", was: { name: "Sector 21 market" } })).toMatchObject({ what: "Stop removed", was: ["Sector 21 market"], becomes: [] });
  });

  it("a plan of many moves saved in one step is read together, with who, when and why once", () => {
    const steps = changesInWords(
      [row("route_bus", { route_id: "rohini", reason: "New term" }), row("stop_times", { stop_id: "market", reason: "New term" }), row("bus_added", { bus_id: "bus9", changed_at: "2026-12-21T04:00:00+00:00" })],
      names,
    );
    expect(steps.map((s) => s.lines.length)).toEqual([2, 1]);
  });

  it("a person who is no longer on the staff list, or a name that cannot be read, is not guessed", () => {
    expect(changesInWords([row("bus_added", { bus_id: "bus9", changed_by: null })], names)[0]!.by).toBeNull();
    expect(one("bus_changed", { bus_id: "gone" }).thing).toBe("No longer listed");
  });

  it("every name a line holds is asked for once, those inside it too", () => {
    const from = "2027-01-11";
    const ids = idsNamed([
      row("route_bus", { route_id: "rohini", was: { bus: [{ bus_id: "bus4", from, to: null }] }, becomes: { bus: [{ bus_id: "bus9", from, to: null }] } }),
      row("crew", { bus_id: "bus4", becomes: { driver: [{ staff_id: "suresh", from, to: null }] } }),
      row("child_placed", { student_id: "aarav", stop_id: "market", was: { to_home: [{ stop_id: "metro", from, to: null }] } }),
    ]);
    expect({ ...ids, buses: ids.buses.sort(), stops: ids.stops.sort() }).toEqual({ buses: ["bus4", "bus9"], routes: ["rohini"], stops: ["market", "metro"], staff: [KHAN, "suresh"], children: ["aarav"] });
  });
});
