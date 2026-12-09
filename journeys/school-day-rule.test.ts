// The rules that make today a school day for the user journeys
// (journeys/school-day-rule.ts), and the guard that keeps them on the local
// test stack.
import { describe, expect, it } from "vitest";
import { isLocalDatabase, isSunday, workingDayNeeded } from "./school-day-rule";

describe("the journeys make today a school day for the test school", () => {
  it("on a run on Sunday 13 December 2026, adds the school's week and a working day for that Sunday", () => {
    expect(isSunday("2026-12-13")).toBe(true);
    expect(workingDayNeeded("2026-12-13", false, false)).toEqual({ addWeek: true, addWorkingDay: true });
  });

  it("on a Sunday when the school already has its week, adds only the working day", () => {
    expect(workingDayNeeded("2026-12-13", false, true)).toEqual({ addWeek: false, addWorkingDay: true });
  });

  it("on a holiday on Friday 11 December 2026, adds a working day for that Friday", () => {
    expect(workingDayNeeded("2026-12-11", true, true)).toEqual({ addWeek: false, addWorkingDay: true });
  });

  it("on an ordinary Wednesday, 9 December 2026, changes nothing", () => {
    expect(isSunday("2026-12-09")).toBe(false);
    expect(workingDayNeeded("2026-12-09", false, false)).toEqual({ addWeek: false, addWorkingDay: false });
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
