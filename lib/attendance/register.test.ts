import { describe, expect, it } from "vitest";
import { DEFAULT_KINDS } from "@/lib/permissions/catalogue";
import {
  addDays,
  changeableDays,
  compareRoll,
  countDay,
  dayLabel,
  firstSeenAt,
  isAttendanceStatus,
  isChangeable,
  longDay,
  namesList,
  takesAttendance,
  todayByServerClock,
  todayInIndia,
} from "./register";

/**
 * The register's rules (the owner's decisions of 1 October 2026): any
 * teacher takes attendance, and since 27 November 2026 the principal too
 * (a principal may teach), never the office, counsellor or admin; today and the six days before can be changed, nothing older and
 * nothing still to come. Since #64 who takes it is the "take attendance"
 * tick and the abilities the admin gives, which the database answers.
 */

describe("who takes attendance", () => {
  it("is whoever holds the tick: the Teacher and Principal kinds' by default, or someone given it", () => {
    for (const kind of DEFAULT_KINDS) {
      expect(takesAttendance({ codes: kind.codes }), kind.key).toBe(kind.key === "teacher" || kind.key === "principal");
    }
    expect(takesAttendance({ codes: ["fees.manage", "attendance.mark"] })).toBe(true);
    expect(takesAttendance({ codes: [] })).toBe(false);
  });
});

describe("the four marks", () => {
  it("knows Rahat's four and nothing else", () => {
    for (const s of ["present", "absent", "approved_leave", "medical_leave"]) expect(isAttendanceStatus(s)).toBe(true);
    for (const s of ["half_day", "late", "Present", ""]) expect(isAttendanceStatus(s)).toBe(false);
  });
});

describe("today and the six days before it", () => {
  it("reads today in India, not on the server's clock", () => {
    // 20:00 UTC on 30 September is already 1 October in India.
    expect(todayInIndia(new Date("2026-09-30T20:00:00Z"))).toBe("2026-10-01");
    expect(todayInIndia(new Date("2026-09-30T18:00:00Z"))).toBe("2026-09-30");
  });

  it("works out today by the server's clock on a device whose clock is wrong, and still moves past midnight", () => {
    // Drawn at 9 am in India on 21 November; the laptop thinks it is 23 November.
    const drawnAt = Date.parse("2026-11-21T03:30:00Z");
    const seenAt = Date.parse("2026-11-23T03:30:05Z");
    expect(todayByServerClock(drawnAt, seenAt, seenAt + 60_000)).toBe("2026-11-21");
    // Left open for 16 hours: past midnight in India, so the next day.
    expect(todayByServerClock(drawnAt, seenAt, seenAt + 16 * 3_600_000)).toBe("2026-11-22");
    // A device clock set back while the page is open never moves today before the day it was drawn.
    expect(todayByServerClock(drawnAt, seenAt, seenAt - 86_400_000)).toBe("2026-11-21");
  });

  it("keeps the moment a drawing of a page first arrived when Back brings the same drawing back the next morning", () => {
    // Drawn at 7 pm in India on Thursday 19 November; Back pressed at 8 am on Friday shows the same drawing again.
    const drawnAt = Date.parse("2026-11-19T13:30:00Z");
    const evening = Date.parse("2026-11-19T13:30:02Z");
    const morning = Date.parse("2026-11-20T02:30:00Z");
    expect(firstSeenAt(drawnAt, evening)).toBe(evening);
    const seenAt = firstSeenAt(drawnAt, morning);
    expect(seenAt).toBe(evening);
    expect(todayByServerClock(drawnAt, seenAt, morning)).toBe("2026-11-20");
    // A new drawing, as a reload or a save gives, starts its own count.
    expect(firstSeenAt(drawnAt + 1, morning)).toBe(morning);
  });

  it("moves across months and years", () => {
    expect(addDays("2026-10-01", -1)).toBe("2026-09-30");
    expect(addDays("2027-01-03", -6)).toBe("2026-12-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("can change today and the six days before, nothing older and nothing to come", () => {
    const today = "2026-10-08";
    expect(isChangeable("2026-10-08", today)).toBe(true);
    expect(isChangeable("2026-10-02", today)).toBe(true);
    expect(isChangeable("2026-10-01", today)).toBe(false);
    expect(isChangeable("2026-10-09", today)).toBe(false);
    expect(isChangeable("8 Oct", today)).toBe(false);
  });

  it("lists those days newest first, inside the session only", () => {
    const session = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
    expect(changeableDays("2026-10-08", session)).toEqual([
      "2026-10-08",
      "2026-10-07",
      "2026-10-06",
      "2026-10-05",
      "2026-10-04",
      "2026-10-03",
      "2026-10-02",
    ]);
    expect(changeableDays("2026-04-03", session)).toEqual(["2026-04-03", "2026-04-02", "2026-04-01"]);
    expect(changeableDays("2027-04-02", session)).toEqual(["2027-03-31", "2027-03-30", "2027-03-29", "2027-03-28", "2027-03-27"]);
    expect(changeableDays("2026-03-20", session)).toEqual([]);
  });

  it("names the days the way a teacher says them", () => {
    expect(dayLabel("2026-10-08", "2026-10-08")).toBe("Today");
    expect(dayLabel("2026-10-07", "2026-10-08")).toBe("Yesterday");
    expect(dayLabel("2026-10-05", "2026-10-08")).toMatch(/^Mon,? 5 Oct/);
    expect(longDay("2026-10-01")).toMatch(/Thursday,? 1 October 2026/);
  });
});

describe("the day's totals", () => {
  it("counts each mark once, leave together, and who is still to be marked", () => {
    expect(countDay(["present", "present", "absent", "approved_leave", "medical_leave", null])).toEqual({
      present: 2,
      absent: 1,
      onLeave: 2,
      notMarked: 1,
      total: 6,
    });
    expect(countDay([])).toEqual({ present: 0, absent: 0, onLeave: 0, notMarked: 0, total: 0 });
  });
});

describe("the order a register is called in", () => {
  it("is by roll number read as a number, then name; no roll number comes last", () => {
    const children = [
      { rollNo: "10", name: "Kabir" },
      { rollNo: null, name: "Aarav" },
      { rollNo: "2", name: "Diya" },
      { rollNo: "1", name: "Meera" },
      { rollNo: null, name: "Zoya" },
      { rollNo: "2", name: "Anaya" },
    ];
    expect([...children].sort(compareRoll).map((c) => c.name)).toEqual(["Meera", "Anaya", "Diya", "Kabir", "Aarav", "Zoya"]);
  });
});

describe("who took the day", () => {
  it("names one, two or several people in plain words", () => {
    expect(namesList([])).toBe("");
    expect(namesList(["Neeta"])).toBe("Neeta");
    expect(namesList(["Neeta", "Ritu"])).toBe("Neeta and Ritu");
    expect(namesList(["Neeta", "Ritu", "Asha"])).toBe("Neeta, Ritu and Asha");
  });
});
