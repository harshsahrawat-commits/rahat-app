import { describe, expect, it } from "vitest";
import type { FamilyCalendar } from "@/lib/calendar/parent";
import { familyComingUp, familyMonths, saturdayLines, weekLines } from "./calendar-view";

const TODAY = "2026-10-29";
const one: FamilyCalendar = {
  today: TODAY,
  children: [{ studentId: "riya", fullName: "Riya Sharma", saturdays: "second_fourth_off" }],
  days: [
    { id: "exam", kind: "exam", name: "Half-Yearly examinations", startsOn: "2026-09-14", endsOn: "2026-09-25", studentIds: ["riya"] },
    { id: "diwali", kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", studentIds: ["riya"] },
    { id: "ptm", kind: "ptm", name: "PTM", startsOn: "2026-11-21", endsOn: "2026-11-21", studentIds: ["riya"] },
    { id: "sports", kind: "event", name: "Annual Sports Day", startsOn: "2026-12-02", endsOn: "2026-12-02", studentIds: ["riya"] },
  ],
};

describe("the parent's School calendar in words", () => {
  it("lists what is coming in the next 30 days, with each day's kind and dates", () => {
    expect(familyComingUp(one)).toEqual([
      { id: "diwali", name: "Diwali break", facts: ["Holiday or break", "6 November to 10 November 2026"], past: false },
      { id: "ptm", name: "PTM", facts: ["PTM", "21 November 2026"], past: false },
    ]);
  });

  it("puts every day under the month it starts in, marking the ones gone by", () => {
    const months = familyMonths(one);
    expect(months.map((m) => [m.label, m.days.map((d) => d.id)])).toEqual([
      ["September 2026", ["exam"]],
      ["November 2026", ["diwali", "ptm"]],
      ["December 2026", ["sports"]],
    ]);
    expect(months[0]!.days[0]!.past).toBe(true);
  });

  it("names the children a day is for when the family has several", () => {
    const two: FamilyCalendar = {
      ...one,
      children: [...one.children, { studentId: "arjun", fullName: "Arjun Sharma", saturdays: "second_fourth_off" }],
      days: [
        { id: "leave", kind: "closed", name: "Study leave", startsOn: "2026-11-02", endsOn: "2026-11-03", studentIds: ["arjun"] },
        { id: "diwali", kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", studentIds: ["arjun", "riya"] },
      ],
    };
    // In the family's order, whatever order the day names them in.
    expect(familyComingUp(two).map((d) => d.facts[2])).toEqual(["For Arjun Sharma", "For Riya Sharma and Arjun Sharma"]);
  });

  it("gives each child's time on a parent-teacher meeting day when the school gives times by roll number, and tells a family with no time to ask the Class teacher", () => {
    const two: FamilyCalendar = {
      ...one,
      children: [...one.children, { studentId: "aarav", fullName: "Aarav Sharma", saturdays: "second_fourth_off" }],
      days: [
        {
          id: "ptm",
          kind: "ptm",
          name: "Parent-teacher meeting",
          startsOn: "2026-11-21",
          endsOn: "2026-11-21",
          studentIds: ["riya", "aarav"],
          ptmTimes: [
            { studentId: "riya", slot: { from: "09:00", to: "10:00", firstRoll: 1, lastRoll: 15 } },
            { studentId: "aarav", slot: null },
          ],
        },
      ],
    };
    expect(familyComingUp(two)[0]!.facts).toEqual([
      "PTM",
      "21 November 2026",
      "For Riya Sharma and Aarav Sharma",
      "Riya Sharma: 9 am to 10 am (roll numbers 1 to 15)",
      "Aarav Sharma: no time by roll number. Ask the Class teacher.",
    ]);
  });

  it("says the Saturdays once when the children share them, for each child when not, and when a school has no calendar yet", () => {
    expect(saturdayLines(one)).toEqual(["Saturdays: second and fourth Saturdays off."]);
    expect(
      saturdayLines({
        ...one,
        children: [
          { studentId: "riya", fullName: "Riya Sharma", saturdays: "none" },
          { studentId: "arjun", fullName: "Arjun Sharma", saturdays: "all" },
          { studentId: "isha", fullName: "Isha Sharma", saturdays: null },
        ],
      }),
    ).toEqual([
      "Riya Sharma: no Saturdays",
      "Arjun Sharma: every Saturday",
      "Isha Sharma's school hasn't set up its calendar yet. Until it does, every day but Sunday is a school day.",
    ]);
  });
});

describe("The parent's School calendar side panel before and after the school starts its calendar", () => {
  it("tells Aarav's parent only that his school hasn't set up its calendar, without a second week line", () => {
    expect(weekLines({ ...one, children: [{ studentId: "aarav", fullName: "Aarav Test", saturdays: null }] })).toEqual([
      "Aarav Test's school hasn't set up its calendar yet. Until it does, every day but Sunday is a school day.",
    ]);
  });

  it("gives Riya's parent the school week and then her Saturdays once her school has started its calendar", () => {
    expect(weekLines(one)).toEqual([
      "Monday to Friday are school days, Sunday is not.",
      "Saturdays: second and fourth Saturdays off.",
    ]);
  });
});
