import { describe, expect, it } from "vitest";
import {
  absenceDayOf,
  absenceInformation,
  absenceWaiting,
  childToday,
  markTime,
  registerHref,
  todayWords,
  type ChildMark,
} from "./child-attendance";
import { bellCount, whenWords } from "./items";

// Thursday 29 October 2026.
const TODAY = "2026-10-29";
const RIYA = { id: "stu-1", fullName: "Riya Sharma" };

const mark = (day: string, status: string, markedAt: string | null = `${day}T03:40:00Z`): ChildMark => ({
  day,
  status,
  classLabel: "4-A",
  markedAt,
});

describe("the time a mark was made", () => {
  it("reads it in India's time", () => {
    expect(markTime("2026-10-29T03:40:00Z")).toBe("9:10 am");
    expect(markTime("2026-10-29T09:05:00Z")).toBe("2:35 pm");
  });

  it("has none for a mark Rahat itself wrote, or a time it cannot read", () => {
    expect(markTime(null)).toBeNull();
    expect(markTime("not a time")).toBeNull();
  });
});

describe("absent today: Urgent in Waiting for you", () => {
  it("is one Urgent item, in the bell, with the time and the Section, cleared by its own Clear and never with Clear all (Harsh, 22 December 2026, in place of 'I know')", () => {
    const items = absenceWaiting(RIYA, [mark(TODAY, "absent"), mark("2026-10-28", "present")], TODAY);
    expect(items).toEqual([
      {
        key: "absent:stu-1:2026-10-29",
        what: "Riya Sharma was marked absent today.",
        detail: "Marked at 9:10 am in 4-A's register.",
        dueOn: null,
        arrivedOn: TODAY,
        arrived: null,
        urgent: true,
        href: "/parent/children/stu-1#register",
        action: "Clear",
        clears: true,
      },
    ]);
    expect(bellCount(items, TODAY)).toBe(1);
    // "Urgent" on the card, never "Due today".
    expect(whenWords(items[0]!, TODAY)).toBeNull();
  });

  it("says where it was marked when Rahat itself wrote the mark", () => {
    expect(absenceWaiting(RIYA, [mark(TODAY, "absent", null)], TODAY)[0]?.detail).toBe("Marked in 4-A's register.");
  });

  it("is nothing for present, leave, no mark, or an absence on another day", () => {
    for (const status of ["present", "approved_leave", "medical_leave"]) {
      expect(absenceWaiting(RIYA, [mark(TODAY, status)], TODAY)).toEqual([]);
    }
    expect(absenceWaiting(RIYA, [], TODAY)).toEqual([]);
    expect(absenceWaiting(RIYA, [mark("2026-10-28", "absent")], TODAY)).toEqual([]);
  });
});

describe("an absence before today: For your information for 30 days", () => {
  it("lists each absence before today in the 30 days, new from when it was marked", () => {
    const items = absenceInformation(
      RIYA,
      [mark(TODAY, "absent"), mark("2026-10-28", "absent", "2026-10-30T05:00:00Z"), mark("2026-10-27", "present")],
      TODAY,
    );
    expect(items).toEqual([
      {
        key: "absent-on:stu-1:2026-10-28",
        what: "Riya Sharma was absent on 28 Oct 2026",
        detail: "Marked at 10:30 am in 4-A's register.",
        arrivedAt: "2026-10-30T05:00:00Z",
        href: "/parent/children/stu-1#register",
        action: "Attendance register",
      },
    ]);
  });

  it("keeps day 30 and drops day 31", () => {
    const days = absenceInformation(RIYA, [mark("2026-09-30", "absent"), mark("2026-09-29", "absent")], TODAY).map(
      (i) => i.key,
    );
    expect(days).toEqual(["absent-on:stu-1:2026-09-30"]);
  });

  it("dates a mark Rahat itself wrote from the start of its day in India", () => {
    expect(absenceInformation(RIYA, [mark("2026-10-28", "absent", null)], TODAY)[0]?.arrivedAt).toBe(
      "2026-10-27T18:30:00.000Z",
    );
  });

  it("does not list leave", () => {
    expect(absenceInformation(RIYA, [mark("2026-10-28", "medical_leave"), mark("2026-10-27", "approved_leave")], TODAY)).toEqual(
      [],
    );
  });
});

describe("today's line on the child's page", () => {
  it("says present, with the time and the Section", () => {
    const today = childToday([mark(TODAY, "present")], TODAY);
    expect(today).toEqual({ kind: "marked", status: "present", time: "9:10 am", classLabel: "4-A" });
    expect(todayWords(today!)).toBe("Today: Present, marked at 9:10 am in 4-A's register");
  });

  it("says leave and absence in words too", () => {
    expect(todayWords(childToday([mark(TODAY, "medical_leave")], TODAY)!)).toBe(
      "Today: On medical leave, marked at 9:10 am in 4-A's register",
    );
    expect(todayWords(childToday([mark(TODAY, "absent", null)], TODAY)!)).toBe("Today: Absent, marked in 4-A's register");
  });

  it("says when today is not marked yet", () => {
    const today = childToday([mark("2026-10-28", "present")], TODAY);
    expect(today).toEqual({ kind: "not_marked" });
    expect(todayWords(today!)).toBe("Today's attendance isn't marked yet");
  });

  it("has no line on a Sunday, which has no register", () => {
    expect(childToday([], "2026-11-01")).toBeNull();
    expect(childToday([], "2026-11-01", { open: false, why: "no_calendar" })).toBeNull();
    expect(childToday([], "2026-11-01", { open: false, why: "sunday" })).toBeNull();
  });

  it("says the school is closed on a holiday or a Saturday off, by the school's calendar", () => {
    const diwali = {
      id: "d1",
      kind: "closed" as const,
      name: "Diwali break",
      startsOn: "2026-11-06",
      endsOn: "2026-11-10",
      wholeSchool: true,
      classLevelIds: [],
      marksDueOn: null,
      createdAt: "2026-10-01T00:00:00Z",
    };
    const holiday = childToday([], "2026-11-09", { open: false, why: "day", day: diwali });
    expect(holiday).toEqual({ kind: "closed", why: "Diwali break" });
    expect(todayWords(holiday!)).toBe("Today: school is closed (Diwali break)");
    expect(todayWords(childToday([], "2026-11-14", { open: false, why: "saturday_off", saturday: 2 })!)).toBe(
      "Today: school is closed (Second Saturday)",
    );
  });

  it("shows a mark made on a closed day, as the class came in, and counts an open Saturday as a school day", () => {
    expect(childToday([mark("2026-11-14", "present")], "2026-11-14", { open: false, why: "saturday_off", saturday: 2 })).toMatchObject({
      kind: "marked",
      status: "present",
    });
    expect(childToday([], "2026-11-21", { open: true, why: "week" })).toEqual({ kind: "not_marked" });
  });
});

describe("where an item opens", () => {
  it("is the child's page, at the register, with the id encoded", () => {
    expect(registerHref("a/b")).toBe("/parent/children/a%2Fb#register");
  });
});

describe("the day an absence item is about", () => {
  it("reads it from either absence item's key, and nothing from any other", () => {
    expect(absenceDayOf(absenceWaiting(RIYA, [mark(TODAY, "absent")], TODAY)[0]!.key)).toBe(TODAY);
    expect(absenceDayOf(absenceInformation(RIYA, [mark("2026-10-28", "absent")], TODAY)[0]!.key)).toBe("2026-10-28");
    expect(absenceDayOf("request:r1:done")).toBeNull();
    expect(absenceDayOf("absent:child")).toBeNull();
  });
});
