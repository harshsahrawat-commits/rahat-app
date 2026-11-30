import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/calendar/days";
import { dueClosedNote, type ClosedDay } from "./due-closed";

const words = (day: string, why: string, next: string | null) => `${day} | ${why} | ${next}`;
const UNTIL = "2027-12-31";
const school = (day: string, why: string): ClosedDay => ({ day, why, classes: {} });
const closed: ClosedDay[] = [school("2026-11-27", "Diwali break"), school("2026-11-28", "Diwali break"), school("2026-11-29", "Sunday")];

describe("a notice's deadline on a closed day", () => {
  it("says nothing for an open day", () => {
    expect(dueClosedNote("2026-11-26", closed, null, UNTIL, words)).toBeNull();
    expect(dueClosedNote("2026-12-05", closed, null, UNTIL, words)).toBeNull();
  });

  it("says nothing when no deadline is set, even with closed days to read", () => {
    expect(dueClosedNote("", closed, null, UNTIL, words)).toBeNull();
  });

  it("names the closed day, why, and the next open day after the whole run of closed days", () => {
    expect(dueClosedNote("2026-11-27", closed, null, UNTIL, words)).toBe("Friday, 27 November 2026 | Diwali break | Monday, 30 November 2026");
  });

  it("still names the day when no open day is found within the look-ahead", () => {
    const long: ClosedDay[] = [];
    for (let d = "2026-12-01", i = 0; i < 80; d = addDays(d, 1), i += 1) long.push(school(d, "x"));
    expect(dueClosedNote("2026-12-01", long, null, UNTIL, words)).toBe("Tuesday, 1 December 2026 | x | null");
  });

  it("does not name a next open day past the last day the calendar was read for", () => {
    expect(dueClosedNote("2026-11-29", closed, null, "2026-11-29", words)).toBe("Sunday, 29 November 2026 | Sunday | null");
  });

  it("for a notice to Classes, says nothing while one of them is open, and names the day once all of them are closed", () => {
    const mixed: ClosedDay[] = [{ day: "2026-11-27", why: null, classes: { "class-8": "Class 8 trip", "class-9": "Class 9 trip" } }];
    const partly: ClosedDay[] = [{ day: "2026-11-27", why: null, classes: { "class-8": "Class 8 trip" } }];
    expect(dueClosedNote("2026-11-27", partly, ["class-8", "class-9"], UNTIL, words)).toBeNull();
    expect(dueClosedNote("2026-11-27", mixed, ["class-8", "class-9"], UNTIL, words)).toBe("Friday, 27 November 2026 | Class 8 trip | Saturday, 28 November 2026");
    // The whole school's own week is not asked for a notice to Classes.
    expect(dueClosedNote("2026-11-27", mixed, null, UNTIL, words)).toBeNull();
  });
});
