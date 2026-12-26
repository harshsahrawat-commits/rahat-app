import { describe, expect, it } from "vitest";
import { lastRollWithTime, PTM_WORDS, ptmSlot, sectionSlots, wholeRoll } from "./ptm-times";

// Harsh, 5 December 2026 (audit F-286): on a parent-teacher meeting day "the
// parents are expected to show at particular time gaps", for example roll
// numbers 1 to 15 in the first hour, the next roll numbers in the second, set
// by each school in its onboarding week.
const NINE_BY_FIFTEEN = { from: "09:00", per_slot: 15, minutes: 60 };

describe("parent-teacher meeting times by roll number", () => {
  it("with times from 9 am, 15 roll numbers an hour, roll numbers 1 to 15 of 8-B come from 9 am to 10 am and 16 to 30 from 10 am to 11 am", () => {
    expect(ptmSlot("1", NINE_BY_FIFTEEN)).toEqual({ from: "09:00", to: "10:00", firstRoll: 1, lastRoll: 15 });
    expect(ptmSlot("15", NINE_BY_FIFTEEN)).toEqual({ from: "09:00", to: "10:00", firstRoll: 1, lastRoll: 15 });
    expect(ptmSlot("16", NINE_BY_FIFTEEN)).toEqual({ from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 });
    expect(ptmSlot("30", NINE_BY_FIFTEEN)).toEqual({ from: "10:00", to: "11:00", firstRoll: 16, lastRoll: 30 });
    expect(ptmSlot("31", NINE_BY_FIFTEEN)).toEqual({ from: "11:00", to: "12:00", firstRoll: 31, lastRoll: 45 });
  });

  it("works with slots shorter than an hour and a start on the half hour: 10 roll numbers each 45 minutes from 9:30 am", () => {
    const times = { from: "09:30", per_slot: 10, minutes: 45 };
    expect(ptmSlot("11", times)).toEqual({ from: "10:15", to: "11:00", firstRoll: 11, lastRoll: 20 });
    expect(ptmSlot("21", times)).toEqual({ from: "11:00", to: "11:45", firstRoll: 21, lastRoll: 30 });
  });

  it("gives no time to a child with no roll number, or one that is not a whole number such as 12A, 0 or 4.5", () => {
    for (const roll of [null, "", "  ", "12A", "A12", "0", "4.5", "-3", "1 2"]) {
      expect(ptmSlot(roll, NINE_BY_FIFTEEN), JSON.stringify(roll)).toBeNull();
    }
  });

  it("reads a roll number typed with spaces or a leading zero as the same number", () => {
    expect(wholeRoll(" 7 ")).toBe(7);
    expect(wholeRoll("07")).toBe(7);
    expect(ptmSlot("016", NINE_BY_FIFTEEN)?.from).toBe("10:00");
  });

  it("gives no time when the slot would end after midnight", () => {
    const late = { from: "22:00", per_slot: 15, minutes: 60 };
    expect(ptmSlot("15", late)).toEqual({ from: "22:00", to: "23:00", firstRoll: 1, lastRoll: 15 });
    expect(ptmSlot("16", late)).toBeNull();
  });

  it("says up to which roll number the times reach before midnight, so Settings can tell the admin: 210 from 9 am at 15 an hour, 15 from 10 pm, none from 11:30 pm", () => {
    expect(lastRollWithTime(NINE_BY_FIFTEEN)).toBe(210);
    expect(ptmSlot("210", NINE_BY_FIFTEEN)).toEqual({ from: "22:00", to: "23:00", firstRoll: 196, lastRoll: 210 });
    expect(ptmSlot("211", NINE_BY_FIFTEEN)).toBeNull();
    expect(lastRollWithTime({ from: "22:00", per_slot: 15, minutes: 60 })).toBe(15);
    expect(lastRollWithTime({ from: "23:30", per_slot: 15, minutes: 60 })).toBe(0);
    expect(ptmSlot("1", { from: "23:30", per_slot: 15, minutes: 60 })).toBeNull();
  });

  it("lists Mrs Sharma's 8-B by time, each time with its children in roll-number order, and the children with no time at the end", () => {
    const children = [
      { studentId: "s-aarav", name: "Aarav Sharma", rollNo: "16" },
      { studentId: "s-riya", name: "Riya Gupta", rollNo: "2" },
      { studentId: "s-kabir", name: "Kabir Rao", rollNo: "1" },
      { studentId: "s-new", name: "Isha Verma", rollNo: null },
      { studentId: "s-odd", name: "Dev Mehta", rollNo: "12A" },
    ];
    const list = sectionSlots(children, NINE_BY_FIFTEEN);
    expect(list.slots.map((s) => [s.slot.from, s.children.map((c) => c.name)])).toEqual([
      ["09:00", ["Kabir Rao", "Riya Gupta"]],
      ["10:00", ["Aarav Sharma"]],
    ]);
    expect(list.noTime.map((c) => c.name)).toEqual(["Dev Mehta", "Isha Verma"]);
  });

  it("words a family's line as the child's name, the time and the roll numbers, and tells a family with no time to ask the Class teacher", () => {
    expect(PTM_WORDS.familyLine("Aarav Sharma", ptmSlot("16", NINE_BY_FIFTEEN))).toBe("Aarav Sharma: 10 am to 11 am (roll numbers 16 to 30)");
    expect(PTM_WORDS.familyLine("Isha Verma", null)).toBe("Isha Verma: no time by roll number. Ask the Class teacher.");
    expect(PTM_WORDS.slot(ptmSlot("1", { from: "09:30", per_slot: 1, minutes: 10 })!)).toBe("9:30 am to 9:40 am (roll number 1)");
  });
});
