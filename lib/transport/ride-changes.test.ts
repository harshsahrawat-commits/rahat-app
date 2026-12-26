import { describe, expect, it } from "vitest";
import { asStaff, changesTogether, rideChangeLines, toRideChanges, type RideChangeRow } from "./ride-changes";

const AT = "2027-01-08T04:30:00.123456+00:00";
/** Aarav (6-B) on Bus 4, as bus_rides_changed() answers a change; each test says what is different. */
const row = (over: Partial<RideChangeRow> = {}): RideChangeRow => ({
  student_id: "aarav",
  changed_at: AT,
  reason: null,
  trip: "to_school",
  valid_from: "2027-01-11",
  valid_to: "2027-01-15",
  was_bus: "Bus 4",
  was_stop: "Sector 21 market",
  was_at: "07:05:00",
  bus: "Bus 4",
  stop: "Sector 21 market",
  at: "06:55:00",
  ...over,
});
const linesOf = (...rows: RideChangeRow[]) => toRideChanges(rows).flatMap(rideChangeLines);

describe("a change to a child's bus in words: the days, and the bus, the stop and the time before and after", () => {
  it("the stop's time is earlier for the days the road is dug up (check 11: Monday 11 to Friday 15 January, 6:55 in place of 7:05)", () => {
    expect(linesOf(row())).toEqual(["To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am"]);
  });

  it("a move to another bus for good says the whole of the old ride (check 2: Bus 7 from 1 February)", () => {
    const moved = { valid_from: "2027-02-01", valid_to: null, bus: "Bus 7", stop: "TV Tower" };
    expect(linesOf(row({ ...moved, at: "07:20:00" }), row({ ...moved, trip: "to_home", was_at: "14:35:00", at: "14:20:00" }))).toEqual([
      "To school, from 1 February 2027: Bus 7, TV Tower at 7:20 am instead of Bus 4, Sector 21 market at 7:05 am",
      "To home, from 1 February 2027: Bus 7, TV Tower at 2:20 pm instead of Bus 4, Sector 21 market at 2:35 pm",
    ]);
  });

  it("only what is different is said of the ride before: another bus at the same stop, or another stop on the same bus", () => {
    expect(linesOf(row({ bus: "Bus 9", at: "07:05:00" }))).toEqual(["To school, 11 January 2027 to 15 January 2027: Bus 9, Sector 21 market at 7:05 am instead of Bus 4"]);
    expect(linesOf(row({ bus: "Bus 9" }))).toEqual(["To school, 11 January 2027 to 15 January 2027: Bus 9, Sector 21 market at 6:55 am instead of Bus 4 at 7:05 am"]);
    expect(linesOf(row({ stop: "Rohini West metro", at: "07:15:00" }))).toEqual([
      "To school, 11 January 2027 to 15 January 2027: Bus 4, Rohini West metro at 7:15 am instead of Sector 21 market at 7:05 am",
    ]);
  });

  it("a child put on the bus had none before, and one taken off has none after", () => {
    expect(linesOf(row({ was_bus: null, was_stop: null, was_at: null, at: "07:05:00", valid_from: "2027-01-04", valid_to: null }))).toEqual([
      "To school, from 4 January 2027: Bus 4, Sector 21 market at 7:05 am, no bus before",
    ]);
    expect(linesOf(row({ bus: null, stop: null, at: null, valid_from: "2027-01-11", valid_to: "2027-01-11" }))).toEqual([
      "To school, 11 January 2027: no bus instead of Bus 4, Sector 21 market at 7:05 am",
    ]);
  });

  it("a bus replaced by another of the same name says no difference it cannot name", () => {
    expect(linesOf(row({ at: "07:05:00" }))).toEqual(["To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 7:05 am"]);
  });
});

describe("what one save changed for one child is one change, however many days and journeys it touches", () => {
  it("keeps a child's rows of one save together, apart from another child's and another save's", () => {
    const changes = toRideChanges([
      row({ reason: "The road is dug up" }),
      row({ reason: "The road is dug up", trip: "to_home" }),
      row({ student_id: "diya", reason: "The road is dug up" }),
      row({ changed_at: "2027-01-07T04:30:00+00:00" }),
    ]);
    expect(changes.map((c) => [c.studentId, c.changedAt, c.reason, c.days.length])).toEqual([
      ["aarav", AT, "The road is dug up", 2],
      ["diya", AT, "The road is dug up", 1],
      ["aarav", "2027-01-07T04:30:00+00:00", null, 1],
    ]);
  });

  it("leaves out a journey this app does not know rather than show it wrong", () => {
    expect(toRideChanges([row({ trip: "to_museum" })])).toEqual([]);
  });
});

describe("the day's list says a change shared by many children once, with the children under it", () => {
  it("the earlier stop time of Aarav and Diya is one line, and Kabir's move to Bus 7 another, newest first", () => {
    const road = "The road to Sector 21 is dug up";
    const together = changesTogether(
      toRideChanges([
        row({ student_id: "kabir", changed_at: "2027-01-08T06:00:00+00:00", bus: "Bus 7", stop: "TV Tower", at: "07:20:00", valid_to: null }),
        row({ reason: road }),
        row({ student_id: "diya", reason: road }),
      ]),
    );
    expect(together).toEqual([
      { lines: ["To school, from 11 January 2027: Bus 7, TV Tower at 7:20 am instead of Bus 4, Sector 21 market at 7:05 am"], reason: null, children: ["kabir"] },
      { lines: ["To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am"], reason: road, children: ["aarav", "diya"] },
    ]);
  });

  it("the same change for another reason stands on its own, and a child is named once", () => {
    const together = changesTogether(toRideChanges([row(), row({ changed_at: "2027-01-08T03:00:00+00:00" }), row({ student_id: "diya", reason: "Fog" })]));
    expect(together.map((t) => [t.reason, t.children])).toEqual([
      [null, ["aarav"]],
      ["Fog", ["diya"]],
    ]);
  });
});

describe("the school's staff read the children they look after, never their own child as a parent", () => {
  const rows = [row(), row({ student_id: "riya" })];
  it("the principal, the admin and Mr Khan (Transport in-charge) read every child's change", () => {
    expect(asStaff(rows, { wholeSchool: true, inMyClass: [] })).toEqual(rows);
  });

  it("Mrs Sharma (teacher; Class teacher of 6-B) reads Aarav's (6-B), and Riya's (4-A), her own daughter, only in the family's app", () => {
    expect(asStaff(rows, { wholeSchool: false, inMyClass: ["aarav"] })).toEqual([rows[0]]);
  });
});
