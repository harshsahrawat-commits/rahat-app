import { describe, expect, it } from "vitest";
import { firstDayAhead, hasJoined } from "./joined";

// Whether a member of staff has started at the school on a day (#1580, Harsh, 22 December 2026). The database
// asks the same in staff_has_joined(); supabase/rls.integration.test.ts compares the screens that use this with it.
describe("whether a member of staff has started at the school", () => {
  const kumar = { role: "teacher", joined_on: "2027-01-05" };

  it("Mr Kumar, whose first day is 5 January, has not started on 4 January and has on the 5th", () => {
    expect(hasJoined(kumar, "2027-01-04")).toBe(false);
    expect(hasJoined(kumar, "2027-01-05")).toBe(true);
    expect(firstDayAhead(kumar, "2027-01-04")).toBe("2027-01-05");
    expect(firstDayAhead(kumar, "2027-01-05")).toBeNull();
  });

  it("someone whose joining day is not set has started, as every existing account has", () => {
    expect(hasJoined({ role: "office", joined_on: null }, "2026-12-26")).toBe(true);
  });

  it("the admin account has started from the day it is set up, whatever its joining day says", () => {
    expect(hasJoined({ role: "admin", joined_on: "2027-01-05" }, "2026-12-26")).toBe(true);
    expect(firstDayAhead({ role: "admin", joined_on: "2027-01-05" }, "2026-12-26")).toBeNull();
  });
});
