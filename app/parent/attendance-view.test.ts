import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/dates";
import type { AttendanceDay } from "@/lib/parent/attendance";
import {
  attendanceView,
  monthsShownFirst,
  registerMonths,
  statusLabel,
  type RegisterCell,
} from "./attendance-view";

function day(date: string, status: AttendanceDay["status"] = "present"): AttendanceDay {
  return { day: date, status };
}

function cells(weeks: Array<Array<RegisterCell | null>>): RegisterCell[] {
  return weeks.flat().filter((cell): cell is RegisterCell => cell !== null);
}

describe("attendanceView", () => {
  it("is the empty state when nothing has been marked", () => {
    expect(attendanceView([])).toEqual({ kind: "none" });
  });

  it("counts marked and present days the way the staff rollup does", () => {
    const view = attendanceView([
      day("2026-09-01"),
      day("2026-09-02", "absent"),
      day("2026-09-03", "medical_leave"),
      day("2026-09-04"),
    ]);

    expect(view).toMatchObject({ kind: "register", marked: 4, present: 2 });
  });

  it("lists only the kinds of day away that actually happened", () => {
    const view = attendanceView([
      day("2026-09-01"),
      day("2026-09-02", "absent"),
      day("2026-09-03", "absent"),
      day("2026-09-04", "medical_leave"),
    ]);

    expect(view.kind === "register" && view.away).toEqual([
      { label: "Absent", count: 2 },
      { label: "Medical leave", count: 1 },
    ]);
  });

  it("has nothing away for a child who was in school every day", () => {
    const view = attendanceView([day("2026-09-01"), day("2026-09-02")]);
    expect(view.kind === "register" && view.away).toEqual([]);
    expect(view.kind === "register" && view.recentAbsences).toEqual([]);
  });

  it("gives the five most recent days away, newest first, in words", () => {
    const view = attendanceView([
      day("2026-08-03", "absent"),
      day("2026-08-04", "absent"),
      day("2026-08-05", "approved_leave"),
      day("2026-08-06", "absent"),
      day("2026-08-07", "absent"),
      day("2026-09-01", "medical_leave"),
    ]);

    expect(view.kind === "register" && view.recentAbsences).toEqual([
      { date: "2026-09-01", day: formatDate("2026-09-01"), reason: "Medical leave" },
      { date: "2026-08-07", day: formatDate("2026-08-07"), reason: "Absent" },
      { date: "2026-08-06", day: formatDate("2026-08-06"), reason: "Absent" },
      { date: "2026-08-05", day: formatDate("2026-08-05"), reason: "Approved leave" },
      { date: "2026-08-04", day: formatDate("2026-08-04"), reason: "Absent" },
    ]);
  });
});

describe("registerMonths", () => {
  it("draws one calendar per month that has a marked day, newest first", () => {
    const months = registerMonths([
      day("2026-07-15"),
      day("2026-09-01"),
      day("2026-09-02"),
    ]);

    expect(months.map((m) => m.key)).toEqual(["2026-09", "2026-07"]);
    expect(months.map((m) => m.label)).toEqual(["September 2026", "July 2026"]);
  });

  it("starts each week on Monday and pads the days outside the month", () => {
    // 1 September 2026 is a Tuesday.
    const [september] = registerMonths([day("2026-09-01")]);

    expect(september!.weeks[0]!.map((cell) => cell?.dayOfMonth ?? null)).toEqual([
      null, 1, 2, 3, 4, 5, 6,
    ]);
    expect(september!.weeks.every((week) => week.length === 7)).toBe(true);
    expect(cells(september!.weeks)).toHaveLength(30);
  });

  it("puts a month that begins on a Sunday in the last column", () => {
    // 1 November 2026 is a Sunday.
    const [november] = registerMonths([day("2026-11-02")]);
    expect(november!.weeks[0]!.map((cell) => cell?.dayOfMonth ?? null)).toEqual([
      null, null, null, null, null, null, 1,
    ]);
  });

  it("handles February in a leap year", () => {
    const [february] = registerMonths([day("2028-02-29")]);
    expect(cells(february!.weeks)).toHaveLength(29);
  });

  it("marks the days it was told about and leaves the rest unmarked", () => {
    const [september] = registerMonths([
      day("2026-09-01"),
      day("2026-09-02", "absent"),
    ]);
    const byDate = new Map(cells(september!.weeks).map((cell) => [cell.date, cell]));

    expect(byDate.get("2026-09-01")!.status).toBe("present");
    expect(byDate.get("2026-09-02")!.status).toBe("absent");
    expect(byDate.get("2026-09-06")!.status).toBeNull();
    expect(september).toMatchObject({ present: 1, marked: 2 });
  });

  it("says every cell in words, so the register does not rely on sight", () => {
    const [september] = registerMonths([day("2026-09-02", "approved_leave")]);
    const byDate = new Map(cells(september!.weeks).map((cell) => [cell.date, cell]));

    // The date is the shared formatter's, whose month abbreviation varies by
    // runtime ("Sep" / "Sept"), so it is asked for rather than spelled out.
    expect(byDate.get("2026-09-02")!.spoken).toBe(
      `${formatDate("2026-09-02")}: Approved leave`,
    );
    expect(byDate.get("2026-09-03")!.spoken).toBe(
      `${formatDate("2026-09-03")}: Not marked`,
    );
  });
});

describe("monthsShownFirst", () => {
  it("opens whole rows only, so no month is stranded on a row of its own", () => {
    expect(monthsShownFirst(4)).toBe(4); // a wide monitor: one full row
    expect(monthsShownFirst(3)).toBe(3); // a laptop: one full row
    expect(monthsShownFirst(2)).toBe(4); // a tablet: two rows of two
  });

  it("keeps a phone to three, where each month is a screen of scrolling", () => {
    expect(monthsShownFirst(1)).toBe(3);
  });
});

describe("statusLabel", () => {
  it("names a present day as being in school, which is what a parent asked", () => {
    expect(statusLabel("present")).toBe("In school");
    expect(statusLabel(null)).toBe("Not marked");
  });
});
