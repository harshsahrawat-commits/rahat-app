import { describe, expect, it } from "vitest";
import { MONTHS_LISTED, monthCounts, monthEnd, monthOf, onStaffIn, payDayProblem, payDays, previousMonth, salaryMonths, salaryRows, type MonthSlipRow, type StaffRow } from "./salaries";

/**
 * Salaries' rules (docs/pay.md, pull request 3): the months listed, who was
 * on the staff in a month (the database's own rule, pay_on_staff() and
 * pay_month_counts()), each person's version in force, the counts, and the
 * pay days Tick paid offers (as mark_pay() takes them).
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("the months Salaries lists", () => {
  it("names a day's month, the month before and a month's last day", () => {
    expect(monthOf("2026-11-16")).toBe("2026-11-01");
    expect(previousMonth("2026-11-01")).toBe("2026-10-01");
    expect(previousMonth("2026-01-01")).toBe("2025-12-01");
    expect(monthEnd("2026-02-01")).toBe("2026-02-28");
    expect(monthEnd("2028-02-01")).toBe("2028-02-29");
    expect(monthEnd("2026-12-01")).toBe("2026-12-31");
  });

  it("lists this month and the one before, then every month with a save, newest first, never one after this month", () => {
    expect(salaryMonths([], "2026-11-01")).toEqual(["2026-11-01", "2026-10-01"]);
    expect(salaryMonths(["2026-08-01", "2026-10-01", "2026-12-01", "2026-08-01"], "2026-11-01")).toEqual(["2026-11-01", "2026-10-01", "2026-08-01"]);
  });

  it("lists at most the newest two years of them", () => {
    const saved = Array.from({ length: 40 }, (_, i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`);
    const listed = salaryMonths(saved, "2026-11-01");
    expect(listed).toHaveLength(MONTHS_LISTED);
    expect(listed[0]).toBe("2026-11-01");
    // This month and the one before, then the 22 newest saves: April 2026 back to July 2024.
    expect(listed.at(-1)).toBe("2024-07-01");
  });
});

describe("who was on the staff in a month", () => {
  it("is anyone who joined by its last day and left on or after its first, as pay_on_staff() asks", () => {
    expect(onStaffIn({ joined_on: null, left_on: null }, "2026-10-01")).toBe(true);
    expect(onStaffIn({ joined_on: "2026-10-31", left_on: null }, "2026-10-01")).toBe(true);
    expect(onStaffIn({ joined_on: "2026-11-01", left_on: null }, "2026-10-01")).toBe(false);
    expect(onStaffIn({ joined_on: null, left_on: "2026-10-01" }, "2026-10-01")).toBe(true);
    expect(onStaffIn({ joined_on: null, left_on: "2026-09-30" }, "2026-10-01")).toBe(false);
  });
});

describe("a month's list", () => {
  const staff: StaffRow[] = [
    { id: id(1), full_name: "Sunita Verma", joined_on: "2024-01-15", left_on: null },
    { id: id(2), full_name: "arun Mehta", joined_on: null, left_on: null },
    { id: id(3), full_name: " ", joined_on: null, left_on: null },
    { id: id(4), full_name: "Left Early", joined_on: null, left_on: "2026-09-30" },
    { id: id(5), full_name: "Joins Later", joined_on: "2026-11-01", left_on: null },
  ];
  const slips: MonthSlipRow[] = [
    { id: id(11), staff_id: id(1), version: 1, paid_on: null, net: "42000.00", adds_up: true, sheet_code: "E-014" },
    { id: id(12), staff_id: id(1), version: 2, paid_on: "2026-11-01", net: "42000.00", adds_up: true, sheet_code: "E-014" },
    { id: id(13), staff_id: id(2), version: 1, paid_on: null, net: 30000, adds_up: false, sheet_code: null },
    // Someone not counted on the staff that month is not listed, as the counts and the ticks ask.
    { id: id(14), staff_id: id(4), version: 1, paid_on: "2026-11-01", net: 1, adds_up: true, sheet_code: null },
  ];

  it("lists everyone on the staff that month by name, with the payslip in force, and those with no name last", () => {
    const rows = salaryRows(staff, slips, "2026-10-01");
    expect(rows.map((r) => r.staffId)).toEqual([id(2), id(1), id(3)]);
    expect(rows[0]).toEqual({ staffId: id(2), name: "arun Mehta", slipId: id(13), paidOn: null, net: 30000, addsUp: false, code: null });
    expect(rows[1]).toEqual({ staffId: id(1), name: "Sunita Verma", slipId: id(12), paidOn: "2026-11-01", net: 42000, addsUp: true, code: "E-014" });
    expect(rows[2]).toEqual({ staffId: id(3), name: null, slipId: null, paidOn: null, net: null, addsUp: true, code: null });
  });

  it("counts them as pay_month_counts() does: on the staff, recorded, paid", () => {
    expect(monthCounts(salaryRows(staff, slips, "2026-10-01"))).toEqual({ onStaff: 3, recorded: 2, paid: 1 });
    expect(monthCounts([])).toEqual({ onStaff: 0, recorded: 0, paid: 0 });
  });
});

describe("the pay days Tick paid offers", () => {
  it("starts on the 1st of the next month, never after today, from 31 days before the month", () => {
    expect(payDays("2026-10-01", "2026-11-16")).toEqual({ min: "2026-08-31", max: "2026-11-16", start: "2026-11-01" });
    // This month: its pay day has not come, so today.
    expect(payDays("2026-11-01", "2026-11-16")).toEqual({ min: "2026-10-01", max: "2026-11-16", start: "2026-11-16" });
    // December's pay day is in the next year.
    expect(payDays("2025-12-01", "2026-11-16").start).toBe("2026-01-01");
  });

  it("goes no further than 400 days after the month, as mark_pay() takes it", () => {
    expect(payDays("2024-01-01", "2026-11-16")).toEqual({ min: "2023-12-01", max: "2025-02-04", start: "2024-02-01" });
  });
});

describe("a day paid for a month, as mark_pay() and record_pay_sheet() refuse it", () => {
  it("is not after today, nor more than 31 days before the month, nor more than 400 days after it", () => {
    expect(payDayProblem("2026-11-01", "2026-10-01", "2026-11-16")).toBeNull();
    expect(payDayProblem("2026-11-17", "2026-10-01", "2026-11-16")).toBe("later");
    expect(payDayProblem("2026-08-31", "2026-10-01", "2026-11-16")).toBeNull();
    expect(payDayProblem("2026-08-30", "2026-10-01", "2026-11-16")).toBe("far");
    expect(payDayProblem("2025-02-05", "2024-01-01", "2026-11-16")).toBe("far");
  });
});
