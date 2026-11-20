// Mrs Sharma's own week on My calendar (docs/timetable.md, "A teacher's own
// week"). Monday 16 to Wednesday 18 November 2026: she teaches English to 3-A
// in Period 1 on Mondays and Tuesdays, and Mr Mehta teaches Maths to 4-A.

import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import type { DayAbsence, DayLesson } from "./cover-day";
import { teachingSlots, type TeachingInput } from "./my-lessons";

const P = [
  { id: "p1", name: "Period 1", startsAt: "08:00", endsAt: "08:40" },
  { id: "p2", name: "Period 2", startsAt: "08:40", endsAt: "09:20" },
];

function lesson(id: string, staffId: string, groupId: string, periodId: string, weekday: number, over: Partial<DayLesson> = {}): DayLesson & { sessionId: string } {
  return { id, staffId, groupId, periodId, weekday, roomId: null, validFrom: "2026-04-01", validTo: null, sessionId: "s26", ...over };
}
function away(over: Partial<DayAbsence> = {}): DayAbsence {
  return { id: "a1", staffId: "sharma", startsOn: "2026-11-17", endsOn: "2026-11-17", periodIds: null, reason: null, source: "self", reportedBy: "sharma", createdAt: "2026-11-17T01:30:00Z", withdrawnAt: null, ...over };
}

function input(over: Partial<TeachingInput> = {}): TeachingInput {
  return {
    staffId: "sharma",
    from: "2026-11-16",
    to: "2026-11-18",
    sessions: [{ id: "s26", startsOn: "2026-04-01", endsOn: "2027-03-31", periods: P }],
    lessons: [
      lesson("eng-mon", "sharma", "eng3a", "p1", 1, { roomId: "r12" }),
      lesson("eng-tue", "sharma", "eng3a", "p1", 2, { roomId: "r12" }),
      lesson("maths-wed", "mehta", "maths4a", "p2", 3),
    ],
    groups: new Map([
      ["eng3a", { id: "eng3a", subjectId: "english", sectionIds: ["3a"], closedOn: null }],
      ["maths4a", { id: "maths4a", subjectId: "maths", sectionIds: ["4a"], closedOn: null }],
    ]),
    classOf: new Map([
      ["3a", "c3"],
      ["4a", "c4"],
    ]),
    calendars: [],
    covers: [],
    absences: [],
    lessonWords: { eng3a: "English, 3-A", maths4a: "Maths, 4-A" },
    rooms: { r12: "Room 12" },
    names: { sharma: "Mrs Sharma", mehta: "Mr Mehta", rao: "Ms Rao" },
    leftOn: {},
    ...over,
  };
}

describe("teachingSlots", () => {
  it("lists her own lessons on their weekdays, with the period, times and room", () => {
    const slots = teachingSlots(input());
    expect(slots.map((s) => [s.day, s.what, s.period, s.startsAt, s.endsAt, s.room, s.role])).toEqual([
      ["2026-11-16", "English, 3-A", "Period 1", "08:00", "08:40", "Room 12", "teach"],
      ["2026-11-17", "English, 3-A", "Period 1", "08:00", "08:40", "Room 12", "teach"],
    ]);
    expect(slots.every((s) => !s.away && s.coveredBy === null)).toBe(true);
  });

  it("marks a lesson she is away for, and names who covers it once someone does", () => {
    const uncovered = teachingSlots(input({ absences: [away()] }));
    expect(uncovered.find((s) => s.day === "2026-11-17")).toMatchObject({ away: true, coveredBy: null });
    expect(uncovered.find((s) => s.day === "2026-11-16")).toMatchObject({ away: false });

    const covered = teachingSlots(input({ absences: [away()], covers: [{ id: "c1", lessonId: "eng-tue", onDate: "2026-11-17", kind: "substitute", staffId: "rao" }] }));
    expect(covered.find((s) => s.day === "2026-11-17")).toMatchObject({ away: true, coveredBy: { name: "Ms Rao", kind: "substitute" } });

    // A cover by someone whose last day has passed is no cover, as on the Cover page; on their last day it still is.
    const raoCover = { id: "c1", lessonId: "eng-tue", onDate: "2026-11-17", kind: "substitute" as const, staffId: "rao" };
    const gone = teachingSlots(input({ absences: [away()], covers: [raoCover], leftOn: { rao: "2026-11-16" } }));
    expect(gone.find((s) => s.day === "2026-11-17")).toMatchObject({ away: true, coveredBy: null });
    const lastDay = teachingSlots(input({ absences: [away()], covers: [raoCover], leftOn: { rao: "2026-11-17" } }));
    expect(lastDay.find((s) => s.day === "2026-11-17")).toMatchObject({ coveredBy: { name: "Ms Rao", kind: "substitute" } });
  });

  it("keeps her away for a period that began before she said she was back, not for one after", () => {
    const back = away({ withdrawnAt: "2026-11-17T08:20:00.000000" });
    const two = [lesson("eng-tue", "sharma", "eng3a", "p1", 2), lesson("eng-tue-2", "sharma", "eng3a", "p2", 2)];
    const slots = teachingSlots(input({ from: "2026-11-17", to: "2026-11-17", lessons: two, absences: [back] }));
    expect(slots.map((s) => [s.period, s.away])).toEqual([
      ["Period 1", true],
      ["Period 2", false],
    ]);
  });

  it("puts a lesson she covers on its day, with whose it is and how", () => {
    const slots = teachingSlots(input({ covers: [{ id: "c2", lessonId: "maths-wed", onDate: "2026-11-18", kind: "supervision", staffId: "sharma" }] }));
    expect(slots.find((s) => s.day === "2026-11-18")).toMatchObject({
      key: "cover:c2",
      role: "cover",
      what: "Maths, 4-A",
      period: "Period 2",
      coverKind: "supervision",
      teacher: "Mr Mehta",
    });
  });

  it("leaves out a day the calendar closes her Section's Class, a closed group, and a day outside every session", () => {
    const holiday: DatedCalendar = {
      startsOn: "2026-04-01",
      endsOn: "2027-03-31",
      calendar: {
        saturdays: "all",
        classSaturdays: new Map(),
        days: [{ id: "h", kind: "closed", name: "Founders' Day", startsOn: "2026-11-16", endsOn: "2026-11-16", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" }],
      },
    };
    expect(teachingSlots(input({ calendars: [holiday] })).map((s) => s.day)).toEqual(["2026-11-17"]);

    const closedGroup = new Map([["eng3a", { id: "eng3a", subjectId: "english", sectionIds: ["3a"], closedOn: "2026-11-17" }]]);
    expect(teachingSlots(input({ groups: closedGroup })).map((s) => s.day)).toEqual(["2026-11-16"]);

    expect(teachingSlots(input({ sessions: [{ id: "s26", startsOn: "2026-04-01", endsOn: "2026-11-16", periods: P }] })).map((s) => s.day)).toEqual(["2026-11-16"]);
  });

  it("leaves out a cover on a day the calendar closed after it was confirmed", () => {
    const cover = { id: "c4", lessonId: "maths-wed", onDate: "2026-11-18", kind: "substitute" as const, staffId: "sharma" };
    const holiday = (wholeSchool: boolean, classLevelIds: string[]): DatedCalendar => ({
      startsOn: "2026-04-01",
      endsOn: "2027-03-31",
      calendar: {
        saturdays: "all",
        classSaturdays: new Map(),
        days: [{ id: "h", kind: "closed", name: "Rain day", startsOn: "2026-11-18", endsOn: "2026-11-18", wholeSchool, classLevelIds, marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" }],
      },
    });
    expect(teachingSlots(input({ covers: [cover], calendars: [holiday(true, [])] })).filter((s) => s.role === "cover")).toEqual([]);
    // Closed for Class 4 only: the cover of 4-A's lesson goes; closed for Class 3 only, it stays.
    expect(teachingSlots(input({ covers: [cover], calendars: [holiday(false, ["c4"])] })).filter((s) => s.role === "cover")).toEqual([]);
    expect(teachingSlots(input({ covers: [cover], calendars: [holiday(false, ["c3"])] })).filter((s) => s.role === "cover")).toHaveLength(1);
  });

  it("never lists one of her own lessons as a cover, nor another's lesson she does not cover", () => {
    const odd = teachingSlots(input({ covers: [{ id: "c3", lessonId: "eng-mon", onDate: "2026-11-16", kind: "substitute", staffId: "sharma" }] }));
    expect(odd.filter((s) => s.role === "cover")).toEqual([]);
    expect(teachingSlots(input()).some((s) => s.lessonId === "maths-wed")).toBe(false);
  });
});
