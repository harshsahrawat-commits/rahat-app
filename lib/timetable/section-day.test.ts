import { describe, expect, it } from "vitest";
import type { DayGroup, DayLesson } from "./cover-day";
import { sectionDay, type SectionDayInput } from "./section-day";

// "Who is substituting in 3-A's Period 2?" from the Rahat bar (docs/timetable.md,
// "From the Rahat bar"): 3-A's Wednesday, 18 November 2026.

const PERIODS = [
  { id: "p1", name: "Period 1", startsAt: "08:00", endsAt: "08:40" },
  { id: "p2", name: "Period 2", startsAt: "08:40", endsAt: "09:20" },
  { id: "p3", name: "Period 3", startsAt: "09:20", endsAt: "10:00" },
];

const group = (id: string, sectionIds: string[], closedOn: string | null = null): DayGroup => ({ id, subjectId: `sub-${id}`, sectionIds, closedOn });
const lesson = (id: string, periodId: string, groupId: string, staffId: string, over: Partial<DayLesson> = {}): DayLesson => ({
  id,
  periodId,
  weekday: 3,
  groupId,
  staffId,
  roomId: null,
  validFrom: "2026-04-01",
  validTo: null,
  ...over,
});

const input = (over: Partial<SectionDayInput> = {}): SectionDayInput => ({
  day: "2026-11-18",
  sectionId: "3a",
  periods: PERIODS,
  groups: [group("eng-3a", ["3a"]), group("maths-3a", ["3a"]), group("hin-3", ["3a", "3b"]), group("san-3", ["3a", "3b"]), group("eng-3b", ["3b"])],
  lessons: [
    lesson("l-maths", "p1", "maths-3a", "rao", { roomId: "r12" }),
    lesson("l-eng", "p2", "eng-3a", "sharma"),
    lesson("l-san", "p3", "san-3", "iyer"),
    lesson("l-hin", "p3", "hin-3", "verma"),
    lesson("l-3b", "p2", "eng-3b", "khan"),
    lesson("l-thursday", "p1", "eng-3a", "sharma", { weekday: 4 }),
    lesson("l-ended", "p1", "eng-3a", "sharma", { validTo: "2026-11-01" }),
  ],
  closed: new Set(),
  covers: [{ id: "c1", lessonId: "l-eng", kind: "substitute", staffId: "tarun" }],
  labels: { "eng-3a": "English, 3-A", "maths-3a": "Mathematics, 3-A", "hin-3": "Hindi, 3-A, 3-B", "san-3": "Sanskrit, 3-A, 3-B", "eng-3b": "English, 3-B" },
  rooms: { r12: "Room 12" },
  names: new Map([
    ["rao", "Ms Rao"],
    ["sharma", "Mrs Sharma"],
    ["iyer", "Mr Iyer"],
    ["verma", "Ms Verma"],
    ["khan", "Mr Khan"],
    ["tarun", "Tarun Mehta"],
  ]),
  leftOn: new Map(),
  ...over,
});

describe("one Section's day", () => {
  it("lists the Section's own lessons that day in the bell times' order, both option groups of one period, each with its teacher, room and cover", () => {
    expect(sectionDay(input())).toEqual([
      { period: "Period 1", startsAt: "08:00", endsAt: "08:40", what: "Mathematics, 3-A", teacher: "Ms Rao", room: "Room 12", cover: null },
      { period: "Period 2", startsAt: "08:40", endsAt: "09:20", what: "English, 3-A", teacher: "Mrs Sharma", room: null, cover: { name: "Tarun Mehta", kind: "substitute" } },
      { period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "Hindi, 3-A, 3-B", teacher: "Ms Verma", room: null, cover: null },
      { period: "Period 3", startsAt: "09:20", endsAt: "10:00", what: "Sanskrit, 3-A, 3-B", teacher: "Mr Iyer", room: null, cover: null },
    ]);
  });

  it("lists nothing on a day the calendar closes the Section, and nothing from a group that has closed", () => {
    expect(sectionDay(input({ closed: new Set(["3a"]) }))).toEqual([]);
    const closedMaths = input({ groups: [group("maths-3a", ["3a"], "2026-11-10"), group("eng-3a", ["3a"])] });
    expect(sectionDay(closedMaths).map((l) => l.what)).toEqual(["English, 3-A"]);
  });

  it("names someone whose name could not be read as a former member of staff, and leaves out a lesson whose period is gone", () => {
    const left = sectionDay(input({ names: new Map([["tarun", "Tarun Mehta"]]), lessons: [lesson("l-eng", "p2", "eng-3a", "sharma"), lesson("l-gone", "p9", "eng-3a", "sharma")] }));
    expect(left).toEqual([{ period: "Period 2", startsAt: "08:40", endsAt: "09:20", what: "English, 3-A", teacher: "A former member of staff", room: null, cover: { name: "Tarun Mehta", kind: "substitute" } }]);
    const supervised = sectionDay(input({ covers: [{ id: "c2", lessonId: "l-maths", kind: "supervision", staffId: "gone" }] }));
    expect(supervised[0]!.cover).toEqual({ name: "A former member of staff", kind: "supervision" });
  });

  it("counts no cover by someone whose last day has passed, as the Cover page does, and keeps one on their last day", () => {
    const left = (on: string) => sectionDay(input({ leftOn: new Map([["tarun", on]]) })).find((l) => l.period === "Period 2")!.cover;
    expect(left("2026-11-17")).toBeNull();
    expect(left("2026-11-18")).toEqual({ name: "Tarun Mehta", kind: "substitute" });
  });
});
