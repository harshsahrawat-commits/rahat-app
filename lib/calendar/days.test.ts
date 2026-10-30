import { describe, expect, it } from "vitest";
import {
  addDays,
  countSchoolDays,
  daysBetween,
  examMarksDue,
  nextSchoolDay,
  saturdayOfMonth,
  saturdayOpen,
  schoolDay,
  schoolDayIn,
  schoolDaysBefore,
  sessionMonths,
  type CalendarDay,
  type DatedCalendar,
  type SessionCalendar,
} from "./days";

const NURSERY = "nursery";
const CLASS_X = "class-x";

function day(over: Partial<CalendarDay>): CalendarDay {
  return {
    id: "d",
    kind: "closed",
    name: "Diwali break",
    startsOn: "2026-11-06",
    endsOn: "2026-11-10",
    wholeSchool: true,
    classLevelIds: [],
    marksDueOn: null,
    createdAt: "2026-10-30T10:00:00Z",
    ...over,
  };
}

function calendar(over: Partial<SessionCalendar> = {}): SessionCalendar {
  return { saturdays: "second_fourth_off", classSaturdays: new Map(), days: [], ...over };
}

describe("dates", () => {
  it("adds days across months and years and counts the days between", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-11-06", "2026-11-10")).toBe(4);
    expect(daysBetween("2026-11-06", "2026-11-06")).toBe(0);
  });

  it("knows which Saturday of the month a date is", () => {
    expect(saturdayOfMonth("2026-11-07")).toBe(1);
    expect(saturdayOfMonth("2026-11-14")).toBe(2);
    expect(saturdayOfMonth("2026-11-21")).toBe(3);
    expect(saturdayOfMonth("2026-11-28")).toBe(4);
    expect(saturdayOfMonth("2026-08-29")).toBe(5);
  });

  it("opens the right Saturdays under each week", () => {
    expect([1, 2, 3, 4, 5].map((n) => saturdayOpen("all", n))).toEqual([true, true, true, true, true]);
    expect([1, 2, 3, 4, 5].map((n) => saturdayOpen("none", n))).toEqual([false, false, false, false, false]);
    expect([1, 2, 3, 4, 5].map((n) => saturdayOpen("second_fourth_off", n))).toEqual([true, false, true, false, true]);
    expect([1, 2, 3, 4, 5].map((n) => saturdayOpen("first_third_off", n))).toEqual([false, true, false, true, true]);
  });

  it("lists a session's months, cut to its dates", () => {
    expect(sessionMonths("2026-04-01", "2026-06-15")).toEqual([
      { key: "2026-04", from: "2026-04-01", to: "2026-04-30" },
      { key: "2026-05", from: "2026-05-01", to: "2026-05-31" },
      { key: "2026-06", from: "2026-06-01", to: "2026-06-15" },
    ]);
    expect(sessionMonths("2026-04-01", "2027-03-31")).toHaveLength(12);
    expect(sessionMonths("2027-02-10", "2027-02-20")).toEqual([{ key: "2027-02", from: "2027-02-10", to: "2027-02-20" }]);
  });
});

describe("schoolDay", () => {
  it("keeps the old rule while the session has no calendar: Sundays off, Saturdays count", () => {
    expect(schoolDay(null, "2026-11-01", null)).toEqual({ open: false, why: "no_calendar" });
    expect(schoolDay(null, "2026-11-14", null)).toEqual({ open: true, why: "no_calendar" });
    // Days added before the week was chosen change nothing yet.
    const notStarted = calendar({ saturdays: null, days: [day({})] });
    expect(schoolDay(notStarted, "2026-11-06", null).open).toBe(true);
  });

  it("follows the week: Monday to Friday open, Sunday closed, Saturdays by the school's choice", () => {
    const cal = calendar();
    expect(schoolDay(cal, "2026-11-02", null)).toEqual({ open: true, why: "week" });
    expect(schoolDay(cal, "2026-11-01", null)).toEqual({ open: false, why: "sunday" });
    expect(schoolDay(cal, "2026-11-07", null)).toEqual({ open: true, why: "week" });
    expect(schoolDay(cal, "2026-11-14", null)).toEqual({ open: false, why: "saturday_off", saturday: 2 });
    expect(schoolDay(cal, "2026-11-28", null)).toEqual({ open: false, why: "saturday_off", saturday: 4 });
  });

  it("gives a Class its own Saturdays, and the school's to the others and to the school as a whole", () => {
    const cal = calendar({ classSaturdays: new Map([[NURSERY, "none"]]) });
    expect(schoolDay(cal, "2026-11-07", NURSERY).open).toBe(false);
    expect(schoolDay(cal, "2026-11-07", CLASS_X).open).toBe(true);
    expect(schoolDay(cal, "2026-11-07", null).open).toBe(true);
  });

  it("closes the school on a holiday, for the Classes it is for", () => {
    const studyLeave = day({ id: "leave", name: "Study leave", startsOn: "2027-02-01", endsOn: "2027-02-14", wholeSchool: false, classLevelIds: [CLASS_X] });
    const cal = calendar({ days: [day({}), studyLeave] });
    const diwali = schoolDay(cal, "2026-11-09", NURSERY);
    expect(diwali.open).toBe(false);
    expect(diwali.why === "day" && diwali.day.name).toBe("Diwali break");
    expect(schoolDay(cal, "2027-02-03", CLASS_X).open).toBe(false);
    expect(schoolDay(cal, "2027-02-03", NURSERY).open).toBe(true);
    // The school as a whole is open on a day closed only for some Classes.
    expect(schoolDay(cal, "2027-02-03", null).open).toBe(true);
  });

  it("opens the school on a working day that is usually off", () => {
    const cal = calendar({ days: [day({ id: "w", kind: "open", name: "Working Saturday", startsOn: "2026-11-14", endsOn: "2026-11-14" })] });
    expect(schoolDay(cal, "2026-11-14", null)).toMatchObject({ open: true, why: "day" });
  });

  it("never closes the school for an exam week, a PTM or an event", () => {
    const cal = calendar({
      days: [
        day({ kind: "exam", name: "Half-Yearly", startsOn: "2026-09-14", endsOn: "2026-09-25" }),
        day({ kind: "ptm", name: "PTM", startsOn: "2026-10-01", endsOn: "2026-10-01" }),
        day({ kind: "event", name: "Sports Day", startsOn: "2026-12-02", endsOn: "2026-12-02" }),
      ],
    });
    expect(schoolDay(cal, "2026-09-15", null)).toEqual({ open: true, why: "week" });
    expect(schoolDay(cal, "2026-10-01", null)).toEqual({ open: true, why: "week" });
    expect(schoolDay(cal, "2026-12-02", null)).toEqual({ open: true, why: "week" });
  });

  it("lets the narrowest rule win: chosen Classes, then the shorter, then the later added", () => {
    const winter = day({ id: "winter", name: "Winter break", startsOn: "2026-12-25", endsOn: "2027-01-05" });
    const boardClasses = day({ id: "x", kind: "open", name: "Board revision", startsOn: "2027-01-02", endsOn: "2027-01-05", wholeSchool: false, classLevelIds: [CLASS_X] });
    const workingSaturday = day({ id: "ws", kind: "open", name: "Working Saturday", startsOn: "2026-11-14", endsOn: "2026-11-14", createdAt: "2026-10-01T00:00:00Z" });
    const rain = day({ id: "rain", name: "Heavy rain", startsOn: "2026-11-14", endsOn: "2026-11-14", createdAt: "2026-11-13T00:00:00Z" });
    const longOpen = day({ id: "long", kind: "open", name: "Extra classes", startsOn: "2026-12-26", endsOn: "2026-12-31" });
    const cal = calendar({ days: [winter, boardClasses, workingSaturday, rain, longOpen] });

    expect(schoolDay(cal, "2027-01-04", CLASS_X)).toMatchObject({ open: true, day: { id: "x" } });
    expect(schoolDay(cal, "2027-01-04", NURSERY)).toMatchObject({ open: false, day: { id: "winter" } });
    expect(schoolDay(cal, "2026-12-28", NURSERY)).toMatchObject({ open: true, day: { id: "long" } });
    expect(schoolDay(cal, "2026-11-14", null)).toMatchObject({ open: false, day: { id: "rain" } });
    // The order the days arrive in does not matter.
    const reversed = calendar({ days: [...cal.days].reverse() });
    expect(schoolDay(reversed, "2026-11-14", null)).toMatchObject({ day: { id: "rain" } });
  });
});

describe("countSchoolDays", () => {
  it("counts a week, a month and the old rule", () => {
    const cal = calendar();
    // Mon 2 to Sun 8 November 2026: five weekdays and the first Saturday.
    expect(countSchoolDays(cal, "2026-11-02", "2026-11-08", null)).toBe(6);
    // November 2026: 21 weekdays, Saturdays 7 and 21 open, 14 and 28 off.
    expect(countSchoolDays(cal, "2026-11-01", "2026-11-30", null)).toBe(23);
    expect(countSchoolDays(calendar({ days: [day({})] }), "2026-11-01", "2026-11-30", null)).toBe(19);
    // No calendar: every day but the five Sundays.
    expect(countSchoolDays(null, "2026-11-01", "2026-11-30", null)).toBe(25);
  });
});

describe("across sessions", () => {
  const SESSION = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
  // Second and fourth Saturdays off; Diwali break Fri 6 to Tue 10 November 2026.
  const year: DatedCalendar[] = [{ ...SESSION, calendar: calendar({ days: [day({})] }) }];

  it("reads the calendar of the session a date is in, and the old rule outside every session", () => {
    expect(schoolDayIn(year, "2026-11-09", null).open).toBe(false);
    expect(schoolDayIn(year, "2026-11-14", null)).toEqual({ open: false, why: "saturday_off", saturday: 2 });
    expect(schoolDayIn(year, "2027-04-10", null)).toEqual({ open: true, why: "no_calendar" });
    expect(schoolDayIn([], "2026-11-15", null)).toEqual({ open: false, why: "no_calendar" });
  });

  it("finds the next school day", () => {
    expect(nextSchoolDay(year, "2026-11-12", null)).toBe("2026-11-12");
    expect(nextSchoolDay(year, "2026-11-06", null)).toBe("2026-11-11");
    expect(nextSchoolDay(year, "2026-11-14", null)).toBe("2026-11-16");
    const shut: DatedCalendar[] = [
      { startsOn: "2026-04-01", endsOn: "2028-03-31", calendar: calendar({ days: [day({ startsOn: "2026-04-01", endsOn: "2028-03-31" })] }) },
    ];
    expect(nextSchoolDay(shut, "2026-11-12", null)).toBe("2026-11-12");
  });

  it("counts back school days, the date itself not counted", () => {
    // Thursday 19 November: Wednesday, then Tuesday.
    expect(schoolDaysBefore(year, "2026-11-19", 2, null)).toBe("2026-11-17");
    // Monday 16 November: past Sunday and the second Saturday to Friday and Thursday.
    expect(schoolDaysBefore(year, "2026-11-16", 2, null)).toBe("2026-11-12");
    // Wednesday 11 November: past the whole Diwali break.
    expect(schoolDaysBefore(year, "2026-11-11", 2, null)).toBe("2026-11-04");
    expect(schoolDaysBefore(year, "2026-11-11", 0, null)).toBe("2026-11-11");
  });

  it("gives an exam week's date for marks: the Classes' own week before the whole school's", () => {
    const halfYearly = day({ id: "hy", kind: "exam", name: "Half-Yearly", startsOn: "2026-09-14", endsOn: "2026-09-25", marksDueOn: "2026-10-10" });
    const nursery = day({
      id: "nur",
      kind: "exam",
      name: "Nursery assessment",
      startsOn: "2026-09-21",
      endsOn: "2026-09-23",
      wholeSchool: false,
      classLevelIds: [NURSERY],
      marksDueOn: "2026-10-05",
    });
    const undated = day({ id: "ut", kind: "exam", name: "Unit test", startsOn: "2026-08-03", endsOn: "2026-08-07" });
    const exams: DatedCalendar[] = [{ ...SESSION, calendar: calendar({ days: [halfYearly, nursery, undated] }) }];
    expect(examMarksDue(exams, "2026-09-16", [CLASS_X])).toBe("2026-10-10");
    expect(examMarksDue(exams, "2026-09-22", [NURSERY])).toBe("2026-10-05");
    expect(examMarksDue(exams, "2026-09-22", [CLASS_X])).toBe("2026-10-10");
    expect(examMarksDue(exams, "2026-08-05", [CLASS_X])).toBeNull();
    expect(examMarksDue(exams, "2026-10-01", [CLASS_X])).toBeNull();
  });
});
