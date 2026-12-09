// A Section's attendance register for one month (month-register.ts): which months a Section
// offers, which days are columns, and what each child's row says. The checks come from Harsh's
// answer of 5 December 2026 (audit F-169): "any month's attendance register, so the office can
// hand 4-A's November register to an inspector", one row for each child, one column for each
// school day with that day's mark, and each child's totals.

import { describe, expect, it } from "vitest";
import { monthInSession, monthRegister, monthsOffered, monthWords, parseMonth, type RegisterChild } from "./month-register";

// November 2026 begins on a Sunday: Monday 2 November is its first school day.
const NOVEMBER = parseMonth("2026-11")!;

/** The school's calendar for 4-A: closed on Sundays, and on Monday 16 November (a holiday the school added). */
const open = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0 && day !== "2026-11-16";

const child = (studentId: string, name: string, rollNo: string | null, stretches: RegisterChild["stretches"] = [{ from: "2026-04-01", to: null }]): RegisterChild => ({
  studentId,
  name,
  rollNo,
  stretches,
});

const input = (over: Partial<Parameters<typeof monthRegister>[0]> = {}): Parameters<typeof monthRegister>[0] => ({
  month: NOVEMBER,
  today: "2026-12-09",
  isSchoolDay: open,
  children: [child("aarav", "Aarav Sharma", "1")],
  marks: [],
  ...over,
});

describe("the month a register is asked for", () => {
  it("November 2026 runs from the 1st to the 30th", () => {
    expect(parseMonth("2026-11")).toEqual({ key: "2026-11", from: "2026-11-01", to: "2026-11-30" });
  });

  it("February 2028 runs to the 29th, a leap year", () => {
    expect(parseMonth("2028-02")).toEqual({ key: "2028-02", from: "2028-02-01", to: "2028-02-29" });
  });

  it("is said as the month and the year", () => {
    expect(monthWords("2026-11")).toBe("November 2026");
    expect(monthWords("2027-03")).toBe("March 2027");
  });

  it("something that is not a month of a year is refused", () => {
    for (const value of ["2026-13", "2026-00", "2026-1", "November 2026", "2026-11-05", "", null, undefined, 202611]) {
      expect(parseMonth(value)).toBeNull();
    }
  });
});

describe("the months a Section's register can be downloaded for", () => {
  const session = { startsOn: "2026-04-01", endsOn: "2027-03-31" };

  it("on 9 December 2026, the school year's months from April to December, the newest first", () => {
    const keys = monthsOffered(session, "2026-12-09").map((m) => m.key);
    expect(keys[0]).toBe("2026-12");
    expect(keys.at(-1)).toBe("2026-04");
    expect(keys).toHaveLength(9);
  });

  it("March 2027 is not offered before it has begun", () => {
    expect(monthsOffered(session, "2026-12-09").map((m) => m.key)).not.toContain("2027-03");
  });

  it("before the school year begins there is nothing to download", () => {
    expect(monthsOffered(session, "2026-03-20")).toEqual([]);
  });

  it("a school year that is over offers every month it ran", () => {
    const keys = monthsOffered({ startsOn: "2025-04-01", endsOn: "2026-03-31" }, "2026-12-09").map((m) => m.key);
    expect(keys).toHaveLength(12);
    expect(keys[0]).toBe("2026-03");
  });
});

describe("a month and the school year it falls in", () => {
  const session = { startsOn: "2026-04-15", endsOn: "2027-03-31" };

  it("April 2026 begins on the school year's first day, the 15th", () => {
    expect(monthInSession(parseMonth("2026-04")!, session)).toEqual({ key: "2026-04", from: "2026-04-15", to: "2026-04-30" });
  });

  it("a month inside the school year is whole", () => {
    expect(monthInSession(NOVEMBER, session)).toEqual(NOVEMBER);
  });

  it("a month before or after the school year is refused", () => {
    expect(monthInSession(parseMonth("2026-03")!, session)).toBeNull();
    expect(monthInSession(parseMonth("2027-04")!, session)).toBeNull();
  });
});

describe("the days that are columns of a month's register", () => {
  it("November 2026 has one column for each school day: 30 days less 5 Sundays and the holiday on Monday 16 November", () => {
    const days = monthRegister(input()).days;
    expect(days).toHaveLength(24);
    expect(days[0]).toBe("2026-11-02");
    expect(days).not.toContain("2026-11-01");
    expect(days).not.toContain("2026-11-16");
    expect(days.at(-1)).toBe("2026-11-30");
  });

  it("the month in progress stops at today: on Tuesday 10 November, the 2nd to the 10th less Sunday the 8th", () => {
    const days = monthRegister(input({ today: "2026-11-10" })).days;
    expect(days).toEqual(["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-09", "2026-11-10"]);
  });

  it("a day the calendar closes but someone marked is still a column, so no mark is lost", () => {
    const days = monthRegister(input({ marks: [{ studentId: "aarav", day: "2026-11-16", status: "present" }] })).days;
    expect(days).toContain("2026-11-16");
    expect(days).toHaveLength(25);
  });

  it("a month that has not begun has no columns", () => {
    expect(monthRegister(input({ today: "2026-10-20" })).days).toEqual([]);
  });
});

describe("each child's row of the register", () => {
  const week = [
    { studentId: "aarav", day: "2026-11-02", status: "present" },
    { studentId: "aarav", day: "2026-11-03", status: "absent" },
    { studentId: "aarav", day: "2026-11-04", status: "medical_leave" },
    { studentId: "aarav", day: "2026-11-05", status: "approved_leave" },
  ];

  it("Aarav's week shows present, absent, medical leave and leave, and Friday, which nobody marked, as not marked", () => {
    const [row] = monthRegister(input({ today: "2026-11-06", marks: week })).rows;
    expect(row!.cells).toEqual(["present", "absent", "medical_leave", "approved_leave", "not_marked"]);
  });

  it("Aarav's totals count each kind apart: 1 present, 1 absent, 1 leave and 1 medical leave", () => {
    const [row] = monthRegister(input({ today: "2026-11-06", marks: week })).rows;
    expect(row!.totals).toEqual({ present: 1, absent: 1, leave: 1, medicalLeave: 1 });
  });

  it("a child who joined 4-A on Wednesday 4 November has no place on the 2nd and 3rd, and is not marked from the 4th", () => {
    const kabir = child("kabir", "Kabir Rao", "2", [{ from: "2026-11-04", to: null }]);
    const row = monthRegister(input({ today: "2026-11-06", children: [kabir] })).rows[0]!;
    expect(row.cells).toEqual(["not_here", "not_here", "not_marked", "not_marked", "not_marked"]);
  });

  it("a child whose last day in 4-A was Wednesday 4 November has no place after it", () => {
    const meera = child("meera", "Meera Das", "3", [{ from: "2026-04-01", to: "2026-11-04" }]);
    const row = monthRegister(input({ today: "2026-11-06", children: [meera] })).rows[0]!;
    expect(row.cells).toEqual(["not_marked", "not_marked", "not_marked", "not_here", "not_here"]);
  });

  it("a mark on a day outside the child's place is still shown, since the register holds it", () => {
    const kabir = child("kabir", "Kabir Rao", "2", [{ from: "2026-11-04", to: null }]);
    const row = monthRegister(input({ today: "2026-11-05", children: [kabir], marks: [{ studentId: "kabir", day: "2026-11-03", status: "present" }] })).rows[0]!;
    expect(row.cells[1]).toBe("present");
    expect(row.totals.present).toBe(1);
  });

  it("a child who left and came back keeps both stretches", () => {
    const back = child("zoya", "Zoya Khan", "4", [
      { from: "2026-04-01", to: "2026-11-03" },
      { from: "2026-11-05", to: null },
    ]);
    const row = monthRegister(input({ today: "2026-11-06", children: [back] })).rows[0]!;
    expect(row.cells).toEqual(["not_marked", "not_marked", "not_here", "not_marked", "not_marked"]);
  });

  it("a mark with a status Rahat does not know, a mark of a child not in the list and a mark after today are left out", () => {
    const row = monthRegister(
      input({
        today: "2026-11-04",
        marks: [
          { studentId: "aarav", day: "2026-11-02", status: "late" },
          { studentId: "somebody-else", day: "2026-11-03", status: "present" },
          { studentId: "aarav", day: "2026-11-05", status: "present" },
        ],
      }),
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0]!.cells).toEqual(["not_marked", "not_marked", "not_marked"]);
    expect(row.rows[0]!.totals).toEqual({ present: 0, absent: 0, leave: 0, medicalLeave: 0 });
  });

  it("the rows follow the roll numbers as numbers (2 before 10), then a child with no roll number yet", () => {
    const rows = monthRegister(
      input({
        children: [child("c", "Chitra", null), child("b", "Bhavya", "10"), child("a", "Anaya", "2")],
      }),
    ).rows;
    expect(rows.map((r) => r.name)).toEqual(["Anaya", "Bhavya", "Chitra"]);
  });

  it("a child is one row even when two stretches in 4-A are read for them", () => {
    const rows = monthRegister(input({ children: [child("aarav", "Aarav Sharma", "1", [{ from: "2026-04-01", to: "2026-11-03" }, { from: "2026-11-05", to: null }])] })).rows;
    expect(rows).toHaveLength(1);
  });
});
