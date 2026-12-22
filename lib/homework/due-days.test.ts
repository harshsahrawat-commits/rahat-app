import { describe, expect, it } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { dueDayProblem, dueDays, firstDueDay } from "./due-days";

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
    expect(dueDayProblem(class4, "2027-04-01")).toEqual({ why: "after_year", last: "2027-03-31" });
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
});
