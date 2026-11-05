import { describe, expect, it } from "vitest";
import { clockInIndia, clockWords, inIndia, insideQuiet, nextRun, quietEndAfter, readClock, runWords, weekdaysOf, whenWords } from "./schedule";

const QUIET = { from: "21:00", to: "06:00" };
const OPEN = { closed: () => false, quiet: QUIET };
/** Sundays, and the second Saturday of November 2026 (the 14th), and Diwali week (9 to 13 November). */
const NOVEMBER = {
  quiet: QUIET,
  closed: (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0 || d === "2026-11-14" || (d >= "2026-11-09" && d <= "2026-11-13"),
};
const iso = (d: Date | null) => d?.toISOString() ?? null;

describe("a time of day as a person types it", () => {
  it("reads am and pm, 24-hour times, dots and noon", () => {
    expect(readClock("3 pm")).toBe("15:00");
    expect(readClock("3:30 PM")).toBe("15:30");
    expect(readClock("3.30pm")).toBe("15:30");
    expect(readClock("7 am")).toBe("07:00");
    expect(readClock("12 am")).toBe("00:00");
    expect(readClock("12 pm")).toBe("12:00");
    expect(readClock("15:00")).toBe("15:00");
    expect(readClock("07:05")).toBe("07:05");
    expect(readClock(" noon ")).toBe("12:00");
    expect(readClock("8 a.m.")).toBe("08:00");
  });

  it("is not a bare number, a time past 23:59 or 13 pm", () => {
    expect(readClock("15")).toBeNull();
    expect(readClock("25:00")).toBeNull();
    expect(readClock("13 pm")).toBeNull();
    expect(readClock("3:75 pm")).toBeNull();
    expect(readClock("tomorrow")).toBeNull();
  });

  it("is written back the way Rahat writes a time", () => {
    expect(clockWords("15:00")).toBe("3 pm");
    expect(clockWords("07:30")).toBe("7:30 am");
    expect(clockWords("12:00")).toBe("12 pm");
    expect(clockWords("00:15")).toBe("12:15 am");
  });
});

describe("quiet hours", () => {
  it("hold the night when they run past midnight, and a stretch of the day when they do not", () => {
    expect(insideQuiet("22:00", QUIET)).toBe(true);
    expect(insideQuiet("05:59", QUIET)).toBe(true);
    expect(insideQuiet("06:00", QUIET)).toBe(false);
    expect(insideQuiet("20:59", QUIET)).toBe(false);
    expect(insideQuiet("13:30", { from: "13:00", to: "14:00" })).toBe(true);
    expect(insideQuiet("14:00", { from: "13:00", to: "14:00" })).toBe(false);
    expect(insideQuiet("22:00", null)).toBe(false);
  });

  it("end the next morning from the evening, the same morning after midnight, and are nothing outside them", () => {
    expect(iso(quietEndAfter(inIndia("2026-11-06", "22:00"), QUIET))).toBe(inIndia("2026-11-07", "06:00").toISOString());
    expect(iso(quietEndAfter(inIndia("2026-11-07", "02:30"), QUIET))).toBe(inIndia("2026-11-07", "06:00").toISOString());
    expect(iso(quietEndAfter(inIndia("2026-11-06", "13:30"), { from: "13:00", to: "14:00" }))).toBe(inIndia("2026-11-06", "14:00").toISOString());
    expect(quietEndAfter(inIndia("2026-11-06", "06:00"), QUIET)).toBeNull();
    expect(quietEndAfter(inIndia("2026-11-06", "22:00"), null)).toBeNull();
  });
});

describe("the next run", () => {
  it("is the next of the task's days at its time, in Indian time", () => {
    // Thursday 5 November 2026, 10 am in India.
    const now = inIndia("2026-11-05", "10:00");
    expect(iso(nextRun(now, { weekdays: [5], onDate: null, at: "15:00" }, OPEN))).toBe("2026-11-06T09:30:00.000Z");
    // Later the same day.
    expect(iso(nextRun(now, { weekdays: [4], onDate: null, at: "15:00" }, OPEN))).toBe("2026-11-05T09:30:00.000Z");
    // Its time today has passed, so next week.
    expect(iso(nextRun(now, { weekdays: [4], onDate: null, at: "09:00" }, OPEN))).toBe("2026-11-12T03:30:00.000Z");
  });

  it("skips the days the whole school is closed", () => {
    // Friday 6 November, after 3 pm: the next Friday, the 13th, is in the Diwali break, so the 20th.
    const now = inIndia("2026-11-06", "16:00");
    expect(iso(nextRun(now, { weekdays: [5], onDate: null, at: "15:00" }, NOVEMBER))).toBe("2026-11-20T09:30:00.000Z");
    // Every Saturday: the 7th, then not the 14th (second Saturday off).
    expect(iso(nextRun(inIndia("2026-11-07", "12:00"), { weekdays: [6], onDate: null, at: "09:00" }, NOVEMBER))).toBe("2026-11-21T03:30:00.000Z");
  });

  it("runs once on its date, never on a date that has passed or the school is closed", () => {
    const now = inIndia("2026-11-05", "10:00");
    expect(iso(nextRun(now, { weekdays: [], onDate: "2026-11-06", at: "07:30" }, NOVEMBER))).toBe("2026-11-06T02:00:00.000Z");
    expect(nextRun(now, { weekdays: [], onDate: "2026-11-05", at: "09:00" }, NOVEMBER)).toBeNull();
    expect(nextRun(now, { weekdays: [], onDate: "2026-11-10", at: "09:00" }, NOVEMBER)).toBeNull();
  });

  it("moves a time inside the quiet hours to their end", () => {
    const now = inIndia("2026-11-05", "10:00");
    // 10 pm Thursday, inside 9 pm to 6 am: Friday 6 am.
    expect(iso(nextRun(now, { weekdays: [4], onDate: null, at: "22:00" }, OPEN))).toBe("2026-11-06T00:30:00.000Z");
    // 5 am Friday: 6 am the same morning.
    expect(iso(nextRun(now, { weekdays: [5], onDate: null, at: "05:00" }, OPEN))).toBe("2026-11-06T00:30:00.000Z");
    // After Thursday's 10 pm has come, Thursday is done: the next is a week on, not Friday 6 am.
    expect(iso(nextRun(inIndia("2026-11-05", "23:00"), { weekdays: [4], onDate: null, at: "22:00" }, OPEN))).toBe("2026-11-13T00:30:00.000Z");
  });

  it("is none when no day of the task's comes within a year, or the time is not one", () => {
    const now = inIndia("2026-11-05", "10:00");
    expect(nextRun(now, { weekdays: [5], onDate: null, at: "15:00" }, { quiet: null, closed: () => true })).toBeNull();
    expect(nextRun(now, { weekdays: [], onDate: null, at: "15:00" }, OPEN)).toBeNull();
    expect(nextRun(now, { weekdays: [5], onDate: null, at: "3 pm" }, OPEN)).toBeNull();
  });
});

describe("a task's time in words", () => {
  it("names the days, a working week, or the one date", () => {
    expect(whenWords({ weekdays: [5], onDate: null, at: "15:00" })).toBe("Every Friday at 3 pm");
    expect(whenWords({ weekdays: [1, 3, 5], onDate: null, at: "07:30" })).toBe("Every Monday, Wednesday and Friday at 7:30 am");
    expect(whenWords({ weekdays: [1, 2, 3, 4, 5], onDate: null, at: "08:00" })).toBe("Every weekday, Monday to Friday, at 8 am");
    expect(whenWords({ weekdays: [6, 5, 4, 3, 2, 1], onDate: null, at: "08:00" })).toBe("Every day, Monday to Saturday, at 8 am");
    expect(whenWords({ weekdays: [], onDate: "2026-11-09", at: "07:30" })).toBe("On Monday, 9 November 2026 at 7:30 am");
  });

  it("takes the days from the card's ticks, and writes a run's moment", () => {
    expect(weekdaysOf({ mon: true, tue: false, wed: true, thu: false, fri: true, sat: false })).toEqual([1, 3, 5]);
    expect(clockInIndia(new Date("2026-11-06T09:30:00Z"))).toBe("15:00");
    expect(runWords(new Date("2026-11-06T09:30:00Z"))).toBe("Friday, 6 November 2026 at 3 pm");
  });
});
