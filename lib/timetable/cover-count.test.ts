import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import { coversByStaff, coversTaught } from "./cover-count";
import type { DayGroup, DayLesson } from "./cover-day";

// Which covers count (#868). Ms Rao covers Mr Mehta's Maths in 4-A on
// Wednesday 18 November 2026 and Friday 20 November; the school later makes
// Friday a holiday.

const lesson = (id: string, weekday: number, groupId: string): DayLesson => ({
  id,
  periodId: "p4",
  weekday,
  groupId,
  staffId: "mehta",
  roomId: null,
  validFrom: "2026-04-01",
  validTo: null,
});
const LESSONS = new Map([
  ["maths-wed", lesson("maths-wed", 3, "maths4a")],
  ["maths-fri", lesson("maths-fri", 5, "maths4a")],
  ["sanskrit-fri", lesson("sanskrit-fri", 5, "sanskrit")],
]);
const GROUPS = new Map<string, DayGroup>([
  ["maths4a", { id: "maths4a", subjectId: "maths", sectionIds: ["4a"], closedOn: null }],
  // An option group drawn from 3-A and 4-A.
  ["sanskrit", { id: "sanskrit", subjectId: "sanskrit", sectionIds: ["3a", "4a"], closedOn: null }],
]);
const CLASS_OF = new Map([
  ["3a", "c3"],
  ["4a", "c4"],
]);
const COVERS = [
  { id: "c1", lessonId: "maths-wed", onDate: "2026-11-18", staffId: "rao" },
  { id: "c2", lessonId: "maths-fri", onDate: "2026-11-20", staffId: "rao" },
  { id: "c3", lessonId: "sanskrit-fri", onDate: "2026-11-20", staffId: "sharma" },
];

function closedFriday(wholeSchool: boolean, classLevelIds: string[]): DatedCalendar {
  return {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "all",
      classSaturdays: new Map(),
      days: [{ id: "h", kind: "closed", name: "Rain day", startsOn: "2026-11-20", endsOn: "2026-11-20", wholeSchool, classLevelIds, marksDueOn: null, createdAt: "2026-11-18T05:00:00Z" }],
    },
  };
}

describe("coversTaught", () => {
  it("counts every cover while the school is open on its day", () => {
    expect(coversTaught(COVERS, LESSONS, GROUPS, CLASS_OF, []).map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
  });

  it("leaves out a cover on a day the school made a holiday after it was confirmed", () => {
    expect(coversTaught(COVERS, LESSONS, GROUPS, CLASS_OF, [closedFriday(true, [])]).map((c) => c.id)).toEqual(["c1"]);
  });

  it("keeps a cover while another of its group's Sections is at school that day", () => {
    // Closed for Class 4 only: 4-A's Maths is not taught, but the Sanskrit group still meets for 3-A.
    expect(coversTaught(COVERS, LESSONS, GROUPS, CLASS_OF, [closedFriday(false, ["c4"])]).map((c) => c.id)).toEqual(["c1", "c3"]);
    // Closed for Class 3 only: both of Friday's lessons are taught.
    expect(coversTaught(COVERS, LESSONS, GROUPS, CLASS_OF, [closedFriday(false, ["c3"])]).map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
  });

  it("keeps a cover whose lesson could not be read, since only a lesson known not to be taught leaves the count", () => {
    const odd = [{ id: "c9", lessonId: "unknown", onDate: "2026-11-20", staffId: "rao" }];
    expect(coversTaught(odd, LESSONS, GROUPS, CLASS_OF, [closedFriday(true, [])])).toEqual(odd);
  });
});

describe("coversByStaff", () => {
  it("counts each person's covers", () => {
    expect(coversByStaff(COVERS)).toEqual(
      new Map([
        ["rao", 2],
        ["sharma", 1],
      ]),
    );
    expect(coversByStaff([])).toEqual(new Map());
  });
});
