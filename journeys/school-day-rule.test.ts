// The rules that make today a school day for the user journeys
// (journeys/school-day-rule.ts), and the guard that keeps them on the local
// test stack.
import { describe, expect, it } from "vitest";
import type { CalendarDay, SessionCalendar } from "../lib/calendar/days";
import { closedClasses, isLocalDatabase, needsWeek } from "./school-day-rule";

const CLASS_IV = "class-iv";
const CLASS_VIII = "class-viii";
const BOTH = [CLASS_IV, CLASS_VIII];

function day(kind: CalendarDay["kind"], startsOn: string, endsOn: string, classLevelIds: string[] = [], createdAt = "2026-12-01T00:00:00.000000Z"): CalendarDay {
  return { id: `${kind}-${startsOn}-${createdAt}`, kind, name: kind, startsOn, endsOn, wholeSchool: classLevelIds.length === 0, classLevelIds, marksDueOn: null, createdAt };
}

function calendar(saturdays: SessionCalendar["saturdays"], days: CalendarDay[] = []): SessionCalendar {
  return { saturdays, classSaturdays: new Map(), days };
}

describe("the journeys make today a school day for the test school", () => {
  it("on a run on Sunday 13 December 2026 with no calendar yet, both Classes are closed and the school's week comes first", () => {
    expect(closedClasses(null, "2026-12-13", BOTH)).toEqual(BOTH);
    expect(needsWeek(null)).toBe(true);
  });

  it("on Sunday 13 December 2026 a working day for the whole school opens both Classes", () => {
    const open = calendar("all", [day("open", "2026-12-13", "2026-12-13", [], "2026-12-13T01:00:00.000000Z")]);
    expect(closedClasses(open, "2026-12-13", BOTH)).toEqual([]);
  });

  it("on Saturday 12 December 2026, the second Saturday, a school that takes it off is closed", () => {
    expect(closedClasses(calendar("second_fourth_off"), "2026-12-12", BOTH)).toEqual(BOTH);
  });

  it("a holiday for Class IV alone on Friday 11 December 2026 closes Class IV only, even after a whole-school working day", () => {
    const cal = calendar("all", [
      day("closed", "2026-12-11", "2026-12-11", [CLASS_IV]),
      day("open", "2026-12-11", "2026-12-11", [], "2026-12-11T01:00:00.000000Z"),
    ]);
    expect(closedClasses(cal, "2026-12-11", BOTH)).toEqual([CLASS_IV]);
  });

  it("on an ordinary Wednesday, 9 December 2026, nothing is closed and nothing needs adding", () => {
    expect(closedClasses(null, "2026-12-09", BOTH)).toEqual([]);
    expect(closedClasses(calendar("all"), "2026-12-09", BOTH)).toEqual([]);
  });
});

describe("the journeys write only to the local test stack", () => {
  it("accepts the local stack's database at 127.0.0.1 or localhost", () => {
    expect(isLocalDatabase("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBe(true);
    expect(isLocalDatabase("postgres://postgres:postgres@localhost:54322/postgres")).toBe(true);
  });

  it("refuses a hosted database, a look-alike name and an address that is not a database", () => {
    expect(isLocalDatabase("postgresql://postgres:secret@db.example.supabase.co:5432/postgres")).toBe(false);
    expect(isLocalDatabase("postgresql://postgres:secret@127.0.0.1.example.com:5432/postgres")).toBe(false);
    expect(isLocalDatabase("http://127.0.0.1:54322/")).toBe(false);
    expect(isLocalDatabase("not an address")).toBe(false);
  });
});
