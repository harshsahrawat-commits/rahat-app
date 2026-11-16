import { describe, expect, it } from "vitest";
import { bySlot, changeDay, dayBefore, filledSlots, isWeekday, showsSaturday, slotKey, standingFrom, teachersOn } from "./week";

const lesson = (id: string, period: string, weekday: number, validTo: string | null = null) => ({
  id,
  period_id: period,
  weekday,
  teaching_group_id: "g",
  staff_id: "s",
  room_id: null,
  valid_from: "2026-04-01",
  valid_to: validTo,
});

describe("the week of lessons", () => {
  it("takes a change from today while the session runs, from its first day before it starts, and never after it ends", () => {
    const session = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
    expect(changeDay("2026-11-15", session)).toBe("2026-11-15");
    expect(changeDay("2026-03-10", session)).toBe("2026-04-01");
    expect(changeDay("2027-03-31", session)).toBe("2027-03-31");
    expect(changeDay("2027-04-01", session)).toBeNull();
    expect(dayBefore("2026-11-01")).toBe("2026-10-31");
  });

  it("keeps the lessons that stand on the day or after it, and leaves ended ones as history", () => {
    const rows = [lesson("a", "p1", 1), lesson("b", "p1", 2, "2026-11-14"), lesson("c", "p1", 3, "2026-11-15")];
    expect(standingFrom(rows, "2026-11-15").map((l) => l.id)).toEqual(["a", "c"]);
  });

  it("puts each lesson in its box and counts the boxes filled, two groups sharing one box counting once", () => {
    const rows = [lesson("a", "p1", 1), lesson("b", "p1", 1), lesson("c", "p2", 1)];
    const slots = bySlot(rows);
    expect(slots.get(slotKey("p1", 1))?.map((l) => l.id)).toEqual(["a", "b"]);
    expect(slots.get(slotKey("p2", 2))).toBeUndefined();
    expect(filledSlots(rows)).toBe(2);
  });

  it("shows Saturday unless the calendar closes every one and no lesson is set on one", () => {
    expect(showsSaturday(null, [])).toBe(true);
    expect(showsSaturday("second_fourth_off", [])).toBe(true);
    expect(showsSaturday("none", [])).toBe(false);
    expect(showsSaturday("none", [lesson("a", "p1", 6)])).toBe(true);
  });

  it("names a group's teachers on a day from Who teaches what, through their last day", () => {
    const assignments = [
      { staff_id: "t1", teaching_group_id: "g", valid_from: "2026-04-01", valid_to: "2026-11-15" },
      { staff_id: "t2", teaching_group_id: "g", valid_from: "2026-11-16", valid_to: null },
      { staff_id: "t3", teaching_group_id: "other", valid_from: "2026-04-01", valid_to: null },
    ];
    expect(teachersOn(assignments, "g", "2026-11-15")).toEqual(["t1"]);
    expect(teachersOn(assignments, "g", "2026-11-16")).toEqual(["t2"]);
  });

  it("knows a weekday", () => {
    expect([0, 1, 6, 7, 2.5, "1"].map(isWeekday)).toEqual([false, true, true, false, false, false]);
  });
});
