import { describe, expect, it } from "vitest";
import { HOMEWORK_COPY } from "@/app/[school]/homework/copy";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { dueDayProblem, dueDays, firstDueDay, startingDueDay } from "./due-days";

const CLASS_4 = "c4";
const CLASS_5 = "c5";

function closedDay(id: string, name: string, on: string, classes: string[] | null): CalendarDay {
  return {
    id,
    kind: "closed",
    name,
    startsOn: on,
    endsOn: on,
    wholeSchool: classes === null,
    classLevelIds: classes ?? [],
    marksDueOn: null,
    createdAt: "2026-04-01T00:00:00Z",
  };
}

/** Year 2026-27, second and fourth Saturdays off, Makar Sankranti for all, a trip day for Class 4 alone. */
const year: DatedCalendar = {
  startsOn: "2026-04-01",
  endsOn: "2027-03-31",
  calendar: {
    saturdays: "second_fourth_off",
    classSaturdays: new Map(),
    days: [closedDay("d1", "Makar Sankranti", "2027-01-14", null), closedDay("d2", "Class 4 trip", "2027-01-13", [CLASS_4])],
  },
};
const MONDAY = "2027-01-04";

describe("The due day of homework", () => {
  const class4 = dueDays(year, CLASS_4, MONDAY);

  it("Mrs Rao can pick Thursday 7 January for 4-A", () => {
    expect(dueDayProblem(class4, "2027-01-07")).toBeNull();
  });

  it("Mrs Rao cannot pick Sunday 10 January", () => {
    expect(dueDayProblem(class4, "2027-01-10")).toEqual({ why: "closed", name: "Sunday" });
  });

  it("nor the second Saturday, a holiday, or the day the calendar closes for Class 4 alone; Class 5 can have that last one", () => {
    expect(dueDayProblem(class4, "2027-01-09")).toEqual({ why: "closed", name: "Second Saturday" });
    expect(dueDayProblem(class4, "2027-01-14")).toEqual({ why: "closed", name: "Makar Sankranti" });
    expect(dueDayProblem(class4, "2027-01-13")).toEqual({ why: "closed", name: "Class 4 trip" });
    expect(dueDayProblem(dueDays(year, CLASS_5, MONDAY), "2027-01-13")).toBeNull();
  });

  it("nor today, a day gone by, or a day after the year ends", () => {
    expect(dueDayProblem(class4, MONDAY)).toEqual({ why: "early" });
    expect(dueDayProblem(class4, "2026-12-30")).toEqual({ why: "early" });
    // The year's last day itself, Wednesday 31 March, will do.
    expect(dueDayProblem(class4, "2027-03-31")).toBeNull();
    expect(dueDayProblem(class4, "2027-04-01")).toEqual({ why: "after_year", last: "2027-03-31" });
  });

  it("nor a day before a year still ahead, whose first day she is told", () => {
    const nextYear = dueDays({ ...year, startsOn: "2027-04-01", endsOn: "2028-03-31" }, CLASS_4, "2027-03-08");
    expect(dueDayProblem(nextYear, "2027-03-20")).toEqual({ why: "before_year", first: "2027-04-01" });
    expect(HOMEWORK_COPY.dueDay({ why: "before_year", first: "2027-04-01" }, "2027-03-20", "Hindi, 4-A")).toBe(
      "Pick a day from Thursday 1 April, the first day of the year for Hindi, 4-A.",
    );
    expect(dueDayProblem(nextYear, "2027-04-01")).toBeNull();
    // On the eve of the year its first day is tomorrow, so "a day after today" is the plain way to say it.
    expect(dueDayProblem(dueDays({ ...year, startsOn: "2027-04-01", endsOn: "2028-03-31" }, CLASS_4, "2027-03-31"), "2027-03-31")).toEqual({ why: "early" });
  });

  it("a group with no Section follows the whole school's days", () => {
    const group = dueDays(year, null, MONDAY);
    expect(dueDayProblem(group, "2027-01-13")).toBeNull();
    expect(dueDayProblem(group, "2027-01-14")).toEqual({ why: "closed", name: "Makar Sankranti" });
  });

  it("the form starts at the first day open for every class chosen", () => {
    expect(firstDueDay([class4])).toBe("2027-01-05");
    // Friday 8 January: the next days are the second Saturday and Sunday.
    expect(firstDueDay([dueDays(year, CLASS_4, "2027-01-08")])).toBe("2027-01-11");
    // Tuesday 12 January: Class 5 is open on the 13th, Class 4 is not, and the 14th is a holiday.
    expect(firstDueDay([dueDays(year, CLASS_4, "2027-01-12"), dueDays(year, CLASS_5, "2027-01-12")])).toBe("2027-01-15");
    expect(firstDueDay([dueDays(year, CLASS_4, "2027-03-31")])).toBeNull();
    expect(firstDueDay([])).toBeNull();
  });

  it("Class 10's long exam break does not move the day for 4-A: with 4-A ticked, or nothing ticked yet, the form starts tomorrow", () => {
    // Mrs Rao teaches 4-A and 10-A, and the calendar closes Class 10 from 2 February to 31 March.
    const break10: CalendarDay = { ...closedDay("d3", "Board exams", "2027-02-02", ["c10"]), endsOn: "2027-03-31" };
    const withBreak: DatedCalendar = { ...year, calendar: { ...year.calendar, days: [...year.calendar.days, break10] } };
    const four = dueDays(withBreak, CLASS_4, "2027-02-01");
    const ten = dueDays(withBreak, "c10", "2027-02-01");
    expect(startingDueDay([four], [four, ten])).toBe("2027-02-02");
    expect(startingDueDay([], [four, ten])).toBe("2027-02-02");
    // With both ticked no day is open for both, so she picks it herself.
    expect(startingDueDay([four, ten], [four, ten])).toBeNull();
    expect(startingDueDay([], [])).toBeNull();
  });

  it("nor does a class of next year she was already given in March: 4-A's homework still starts tomorrow", () => {
    const four = dueDays(year, CLASS_4, "2027-03-08");
    const next = dueDays({ ...year, startsOn: "2027-04-01", endsOn: "2028-03-31" }, CLASS_5, "2027-03-08");
    expect(startingDueDay([], [next, four])).toBe("2027-03-09");
    expect(startingDueDay([next], [next, four])).toBe("2027-04-01");
  });
});
