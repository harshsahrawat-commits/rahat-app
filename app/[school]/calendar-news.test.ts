import { describe, expect, it, vi } from "vitest";

/**
 * The school calendar's days in "What's happening in school": from a week
 * before each until its last day, with its kind and Classes in words.
 */

vi.mock("./admin/school-words", () => ({ schoolWords: vi.fn() }));
vi.mock("./calendar-reads", () => ({ schoolCalendars: vi.fn() }));

import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { DEFAULT_TERMS } from "@/lib/terms";
import { calendarCopy } from "./admin/calendar/copy";
import { calendarNewsItems } from "./calendar-news";

const CLASSES = [
  { id: "c6", name: "Class VI" },
  { id: "c7", name: "Class VII" },
  { id: "c8", name: "Class VIII" },
  { id: "c10", name: "Class X" },
];

function day(over: Partial<CalendarDay>): CalendarDay {
  return {
    id: "d1",
    kind: "closed",
    name: "Diwali break",
    startsOn: "2026-11-06",
    endsOn: "2026-11-10",
    wholeSchool: true,
    classLevelIds: [],
    marksDueOn: null,
    createdAt: "2026-06-01T10:00:00Z",
    ...over,
  };
}

const year = (days: CalendarDay[]): DatedCalendar[] => [
  { startsOn: "2026-04-01", endsOn: "2027-03-31", calendar: { saturdays: "all", classSaturdays: new Map(), days } },
];
const news = (days: CalendarDay[], today: string) => calendarNewsItems(year(days), CLASSES, today, calendarCopy(DEFAULT_TERMS));

describe("the calendar in What's happening in school", () => {
  it("shows a day from a week before its first day until its last", () => {
    expect(news([day({})], "2026-10-29")).toHaveLength(0);
    expect(news([day({})], "2026-10-30")).toHaveLength(1);
    expect(news([day({})], "2026-11-10")).toHaveLength(1);
    expect(news([day({})], "2026-11-11")).toHaveLength(0);
  });

  it("says what the day is, its dates, its kind and who it is for", () => {
    const [item] = news([day({})], "2026-11-01");
    expect(item).toEqual({
      key: "calendar:d1",
      what: "Diwali break, 6 November to 10 November 2026",
      detail: "Holiday or break · Whole school",
      arrivedAt: "2026-10-29T18:30:00.000Z",
      href: null,
    });
    const [exam] = news(
      [day({ id: "hy", kind: "exam", name: "Half-Yearly", startsOn: "2026-09-21", endsOn: "2026-09-21", wholeSchool: false, classLevelIds: ["c10", "c6", "c7"] })],
      "2026-09-15",
    );
    expect(exam).toMatchObject({ what: "Half-Yearly, 21 September 2026", detail: "Exam week · Class VI to Class VII and Class X" });
  });

  it("arrives when it was added, when that is after it began to show", () => {
    const [item] = news([day({ createdAt: "2026-11-02T06:00:00Z" })], "2026-11-03");
    expect(item!.arrivedAt).toBe("2026-11-02T06:00:00Z");
  });
});
