import { describe, expect, it } from "vitest";
import { childDay, childPlaces, familyCalendar, placeOn, type ParentCalendarRow, type ParentPtmRow } from "./parent";

const SESSION = { session_starts: "2026-04-01", session_ends: "2027-03-31" };
const row = (over: Partial<ParentCalendarRow>): ParentCalendarRow => ({
  place_from: "2026-04-01",
  place_to: null,
  ...SESSION,
  kind: "place",
  name: null,
  starts_on: null,
  ends_on: null,
  saturdays: null,
  day_id: null,
  whole_school: null,
  created_at: null,
  ...over,
});
const day = (id: string, kind: string, name: string, from: string, to: string, wholeSchool: boolean, createdAt = "2026-10-01T00:00:00Z", over: Partial<ParentCalendarRow> = {}) =>
  row({ kind, name, starts_on: from, ends_on: to, day_id: id, whole_school: wholeSchool, created_at: createdAt, ...over });

describe("a child's calendar from the parent's read", () => {
  it("keeps the old rule, Sundays off, while the session has no calendar", () => {
    const places = childPlaces([row({})]);
    expect(places).toHaveLength(1);
    expect(places[0]!.calendar.saturdays).toBeNull();
    expect(childDay(places, "2026-11-01")).toEqual({ open: false, why: "no_calendar" });
    expect(childDay(places, "2026-11-14")).toEqual({ open: true, why: "no_calendar" });
  });

  it("follows the week of the child's Class and the days that break it", () => {
    const places = childPlaces([
      row({}),
      row({ kind: "week", saturdays: "second_fourth_off" }),
      day("d1", "closed", "Diwali break", "2026-11-06", "2026-11-10", true),
      day("d2", "exam", "Half-Yearly examinations", "2026-09-14", "2026-09-25", true),
    ]);
    expect(childDay(places, "2026-11-09")).toMatchObject({ open: false, why: "day", day: { name: "Diwali break" } });
    // Saturday 14 November 2026 is the second Saturday.
    expect(childDay(places, "2026-11-14")).toEqual({ open: false, why: "saturday_off", saturday: 2 });
    expect(childDay(places, "2026-11-21")).toEqual({ open: true, why: "week" });
    // An exam week never closes the school.
    expect(childDay(places, "2026-09-15")).toEqual({ open: true, why: "week" });
  });

  it("narrows as staff pages do: a day for the child's Class before one for the whole school, then the later added", () => {
    const places = childPlaces([
      row({}),
      row({ kind: "week", saturdays: "second_fourth_off" }),
      // A working Saturday for the whole school, and that Saturday off for the child's Class only.
      day("open", "open", "Working Saturday", "2026-11-14", "2026-11-14", true, "2026-10-20T00:00:00Z"),
      day("own", "closed", "Pre-primary holiday", "2026-11-14", "2026-11-14", false, "2026-10-01T00:00:00Z"),
      // Two whole-school rules of the same length: the later added wins.
      day("first", "open", "Working day", "2026-11-28", "2026-11-28", true, "2026-10-01T00:00:00Z"),
      day("later", "closed", "Heavy rain", "2026-11-28", "2026-11-28", true, "2026-11-27T10:00:00Z"),
    ]);
    expect(childDay(places, "2026-11-14")).toMatchObject({ open: false, why: "day", day: { id: "own" } });
    expect(childDay(places, "2026-11-28")).toMatchObject({ open: false, why: "day", day: { id: "later" } });
  });

  it("answers by the place the child has on the day, and nothing outside every place", () => {
    const moved = { place_from: "2026-04-01", place_to: "2026-10-31" };
    const now = { place_from: "2026-11-01", place_to: null };
    const places = childPlaces([
      row(moved),
      row({ ...moved, kind: "week", saturdays: "all" }),
      row(now),
      row({ ...now, kind: "week", saturdays: "none" }),
    ]);
    expect(places.map((p) => [p.from, p.to])).toEqual([
      ["2026-04-01", "2026-10-31"],
      ["2026-11-01", "2027-03-31"],
    ]);
    // Saturdays 24 October and 7 November 2026.
    expect(childDay(places, "2026-10-24")).toEqual({ open: true, why: "week" });
    expect(childDay(places, "2026-11-07")).toEqual({ open: false, why: "saturday_off", saturday: 1 });
    expect(placeOn(places, "2027-04-02")).toBeNull();
    expect(childDay(places, "2027-04-02")).toBeNull();
  });
});

describe("the family's School calendar", () => {
  const TODAY = "2026-10-29";

  it("lists each day once, naming the children it is for, in the order the days start", () => {
    const shared = day("diwali", "closed", "Diwali break", "2026-11-06", "2026-11-10", true);
    const cal = familyCalendar(
      [
        { id: "arjun", fullName: "Arjun Sharma" },
        { id: "riya", fullName: "Riya Sharma" },
      ],
      new Map([
        ["arjun", [row({}), row({ kind: "week", saturdays: "all" }), shared, day("ptm", "ptm", "PTM", "2026-11-02", "2026-11-02", false)]],
        ["riya", [row({}), shared]],
      ]),
      TODAY,
    );
    expect(cal.today).toBe(TODAY);
    expect(cal.children).toEqual([
      { studentId: "arjun", fullName: "Arjun Sharma", saturdays: "all" },
      { studentId: "riya", fullName: "Riya Sharma", saturdays: null },
    ]);
    expect(cal.days).toEqual([
      { id: "ptm", kind: "ptm", name: "PTM", startsOn: "2026-11-02", endsOn: "2026-11-02", studentIds: ["arjun"] },
      { id: "diwali", kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", studentIds: ["arjun", "riya"] },
    ]);
  });

  it("keeps each place's days to the days the place lasts, leaves out a session that has ended, and takes the next place's Saturdays before it starts", () => {
    const old = { place_from: "2025-04-01", place_to: null, session_starts: "2025-04-01", session_ends: "2026-03-31" };
    const next = { place_from: "2027-04-01", place_to: null, session_starts: "2027-04-01", session_ends: "2028-03-31" };
    const joined = { place_from: "2026-11-01", place_to: null };
    const cal = familyCalendar(
      [{ id: "riya", fullName: "Riya Sharma" }],
      new Map([
        [
          "riya",
          [
            row(old),
            day("old", "closed", "Diwali break", "2025-10-20", "2025-10-24", true, undefined, old),
            row(joined),
            row({ ...joined, kind: "week", saturdays: "all" }),
            day("before", "closed", "Dussehra", "2026-10-20", "2026-10-21", true, undefined, joined),
            day("after", "event", "Annual Sports Day", "2026-12-02", "2026-12-02", true, undefined, joined),
            row(next),
            row({ ...next, kind: "week", saturdays: "none" }),
            day("summer", "closed", "Summer vacation", "2027-05-15", "2027-06-30", true, undefined, next),
          ],
        ],
      ]),
      "2026-10-29",
    );
    expect(cal.days.map((d) => d.id)).toEqual(["after", "summer"]);
    // Riya has no place today: the Saturdays of the place she starts on 1 November.
    expect(cal.children[0]!.saturdays).toBe("all");
  });

  it("names each child's own time on a parent-teacher meeting day when the school gives times by roll number: Aarav Sharma (roll number 16) from 10 am, Riya Sharma (roll number 2) from 9 am", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const ptm = (roll: string | null): ParentPtmRow => ({ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: roll, ptm_times: times });
    const meeting = day("ptm", "ptm", "Parent-teacher meeting", "2026-11-14", "2026-11-14", true);
    const children = [
      { id: "aarav", fullName: "Aarav Sharma" },
      { id: "riya", fullName: "Riya Sharma" },
    ];
    const rows = new Map([
      ["aarav", [row({}), meeting]],
      ["riya", [row({}), meeting]],
    ]);
    const cal = familyCalendar(children, rows, TODAY, new Map([["aarav", [ptm("16")]], ["riya", [ptm("2")]]]));
    expect(cal.days[0]!.ptmTimes).toEqual([
      { studentId: "aarav", slot: { from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 } },
      { studentId: "riya", slot: { from: "09:00", to: "10:00", firstRoll: 1, lastRoll: 15 } },
    ]);
    // A child with no roll number gets a time of none: the page says to ask the Class teacher.
    expect(familyCalendar(children, rows, TODAY, new Map([["aarav", [ptm(null)]]])).days[0]!.ptmTimes).toEqual([{ studentId: "aarav", slot: null }]);
    // A school that gives no times: the meeting day reads as it did, with no times at all.
    expect(familyCalendar(children, rows, TODAY).days[0]).toEqual({ id: "ptm", kind: "ptm", name: "Parent-teacher meeting", startsOn: "2026-11-14", endsOn: "2026-11-14", studentIds: ["aarav", "riya"] });
  });

  it("gives no time to a holiday such as the Diwali break, only to the PTM, when the school gives times by roll number", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const rows = new Map([
      [
        "aarav",
        [
          row({}),
          day("diwali", "closed", "Diwali break", "2026-11-09", "2026-11-11", true),
          day("event", "event", "Sports day", "2026-11-12", "2026-11-12", true),
          day("ptm", "ptm", "Parent-teacher meeting", "2026-11-14", "2026-11-14", true),
        ],
      ],
    ]);
    const cal = familyCalendar([{ id: "aarav", fullName: "Aarav Sharma" }], rows, TODAY, new Map([["aarav", [{ place_from: "2026-04-01", place_to: null, session_starts: "2026-04-01", roll_no: "16", ptm_times: times }]]]));
    expect(cal.days.map((d) => [d.name, d.ptmTimes])).toEqual([
      ["Diwali break", undefined],
      ["Sports day", undefined],
      ["Parent-teacher meeting", [{ studentId: "aarav", slot: { from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 } }]],
    ]);
  });

  it("counts the roll number of the Section the child is in on the meeting day: Riya, roll number 3 in 3-A until 31 October and 20 in 3-B from 1 November, comes from 10 am on 14 November", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const first = { place_from: "2026-04-01", place_to: "2026-10-31" };
    const moved = { place_from: "2026-11-01", place_to: null };
    const meeting = (over: Partial<ParentCalendarRow>) => day("ptm", "ptm", "Parent-teacher meeting", "2026-11-14", "2026-11-14", true, undefined, over);
    const cal = familyCalendar(
      [{ id: "riya", fullName: "Riya Sharma" }],
      new Map([["riya", [row(first), meeting(first), row(moved), meeting(moved)]]]),
      TODAY,
      new Map([
        [
          "riya",
          [
            { ...first, session_starts: "2026-04-01", roll_no: "3", ptm_times: times },
            { ...moved, session_starts: "2026-04-01", roll_no: "20", ptm_times: times },
          ],
        ],
      ]),
    );
    expect(cal.days[0]!.ptmTimes).toEqual([{ studentId: "riya", slot: { from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 } }]);
  });
});
