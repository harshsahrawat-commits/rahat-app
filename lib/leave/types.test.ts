import { describe, expect, it } from "vitest";
import { checkLeaveType, leaveTypeFromRow, parseDays, sickDayOrder, sickDayPlaces, takesSickDays, type LeaveType } from "./types";

const row = {
  id: "t1",
  built_in_key: "casual",
  name: "Casual leave",
  paid: true,
  allowance: "year",
  days: 12,
  counts: "school_days",
  emergency_order: 1,
  sort_order: 10,
  retired_at: null,
};

const type = (id: string, over: Partial<LeaveType> = {}): LeaveType => ({
  id,
  builtInKey: null,
  name: id,
  paid: true,
  allowance: "year",
  days: 10,
  counts: "school_days",
  emergencyOrder: null,
  sortOrder: 10,
  retired: false,
  ...over,
});

describe("parseDays", () => {
  it("takes whole and half days from 0 to 366, empty as nothing, and nothing else", () => {
    expect(parseDays("12")).toBe(12);
    expect(parseDays(" 7.5 ")).toBe(7.5);
    expect(parseDays("0")).toBe(0);
    expect(parseDays("366")).toBe(366);
    expect(parseDays("")).toBeNull();
    expect(parseDays(undefined)).toBeNull();
    for (const bad of ["367", "7.25", "7.3", "-1", "12 days", "1e2", "twelve"]) expect(parseDays(bad), bad).toBe("wrong");
  });
});

describe("checkLeaveType", () => {
  const good = { name: "  Earned   leave ", paid: true, allowance: "year", days: "15", counts: "school_days" };

  it("tidies the name and keeps the days of a kind that has them", () => {
    expect(checkLeaveType(good)).toEqual({
      ok: true,
      name: "Earned leave",
      paid: true,
      allowance: "year",
      days: 15,
      counts: "school_days",
    });
  });

  it("drops the days of a kind that counts against nothing", () => {
    expect(checkLeaveType({ ...good, allowance: "none", days: "4" })).toMatchObject({ ok: true, allowance: "none", days: null });
  });

  it("refuses a missing or long name, missing or wrong days, and anything not offered", () => {
    expect(checkLeaveType({ ...good, name: "  " })).toEqual({ ok: false, reason: "name_missing" });
    expect(checkLeaveType({ ...good, name: "x".repeat(41) })).toEqual({ ok: false, reason: "name_too_long" });
    expect(checkLeaveType({ ...good, days: "" })).toEqual({ ok: false, reason: "days_missing" });
    expect(checkLeaveType({ ...good, allowance: "each_time", days: "400" })).toEqual({ ok: false, reason: "days_wrong" });
    expect(checkLeaveType({ ...good, allowance: "month" })).toEqual({ ok: false, reason: "not_an_option" });
    expect(checkLeaveType({ ...good, counts: "weekdays" })).toEqual({ ok: false, reason: "not_an_option" });
    expect(checkLeaveType({ ...good, paid: "yes" as unknown as boolean })).toEqual({ ok: false, reason: "not_an_option" });
    expect(checkLeaveType(undefined)).toEqual({ ok: false, reason: "name_missing" });
  });
});

describe("leaveTypeFromRow", () => {
  it("reads a row, and refuses one with a value the screens do not know", () => {
    expect(leaveTypeFromRow(row)).toEqual({
      id: "t1",
      builtInKey: "casual",
      name: "Casual leave",
      paid: true,
      allowance: "year",
      days: 12,
      counts: "school_days",
      emergencyOrder: 1,
      sortOrder: 10,
      retired: false,
    });
    expect(leaveTypeFromRow({ ...row, allowance: "month" })).toBeNull();
    expect(leaveTypeFromRow({ ...row, retired_at: "2026-11-17T00:00:00Z" })?.retired).toBe(true);
  });
});

describe("sickDayOrder", () => {
  const casual = type("casual", { sortOrder: 10 });
  const medical = type("medical", { sortOrder: 20 });
  const earned = type("earned", { sortOrder: 25 });
  const maternity = type("maternity", { allowance: "each_time", sortOrder: 30 });
  const unpaid = type("unpaid", { paid: false, allowance: "none", days: null, sortOrder: 60 });
  const retired = type("old", { retired: true, sortOrder: 70 });
  const all = [casual, medical, earned, maternity, unpaid, retired];

  it("puts the chosen kinds in the order chosen, leaving out the rest", () => {
    expect(sickDayOrder(all, { medical: 1, casual: 2, earned: null })).toEqual(["medical", "casual"]);
    expect(sickDayOrder(all, { casual: 1, medical: 3 })).toEqual(["casual", "medical"]);
    expect(sickDayOrder(all, {})).toEqual([]);
  });

  it("keeps the school's order for two at the same place", () => {
    expect(sickDayOrder(all, { earned: 1, casual: 1 })).toEqual(["casual", "earned"]);
  });

  it("never takes a sick day from unpaid, per-time or retired leave", () => {
    expect(sickDayOrder(all, { maternity: 1, unpaid: 2, old: 3, casual: 4 })).toEqual(["casual"]);
    expect(takesSickDays(maternity)).toBe(false);
  });

  it("refuses a kind that is not the school's", () => {
    expect(sickDayOrder(all, { someone_elses: 1 })).toBeNull();
  });
});

describe("sickDayPlaces", () => {
  it("counts the places 1, 2, 3 in the order a sick day takes them, whatever numbers are stored", () => {
    // Medical left the order and Earned kept its 3: Earned is second, not third.
    const places = sickDayPlaces([
      type("casual", { emergencyOrder: 1 }),
      type("medical", { emergencyOrder: null }),
      type("earned", { emergencyOrder: 3, sortOrder: 25 }),
    ]);
    expect([...places]).toEqual([
      ["casual", 1],
      ["earned", 2],
    ]);
  });

  it("leaves out a kind that no longer takes a sick day", () => {
    const places = sickDayPlaces([
      type("casual", { emergencyOrder: 2 }),
      type("old", { emergencyOrder: 1, retired: true }),
      type("maternity", { emergencyOrder: 3, allowance: "each_time" }),
    ]);
    expect([...places]).toEqual([["casual", 1]]);
  });
});
