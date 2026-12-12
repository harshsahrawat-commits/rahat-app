import { describe, expect, it } from "vitest";
import { dayFrom, findHeadings, markDated, nameKey, readUploadedWeek, weighAgainstWeek, type UploadLists } from "./upload";

const lists: UploadLists = {
  periods: [
    { id: "assembly", name: "Assembly" },
    { id: "p1", name: "Period 1" },
    { id: "p2", name: "Period 2" },
    { id: "lunch", name: "Lunch" },
  ],
  sections: [
    { id: "4a", label: "4-A", className: "Class 4", name: "A" },
    { id: "4b", label: "4-B", className: "Class 4", name: "B" },
    { id: "nur", label: "Nursery", className: "Nursery", name: null },
  ],
  groups: [
    { id: "maths-4a", label: "Mathematics", sectionIds: ["4a"], teacherIds: ["khan"] },
    { id: "maths-4b", label: "Mathematics", sectionIds: ["4b"], teacherIds: ["khan"] },
    { id: "hindi-4", label: "Hindi group", sectionIds: ["4a", "4b"], teacherIds: [] },
    { id: "play-nur", label: "Play", sectionIds: ["nur"], teacherIds: ["rao"] },
  ],
  teachers: [
    { id: "rao", name: "Mrs. Meena Rao", email: "meena@school.test" },
    { id: "das1", name: "Amit Das", email: "amit.das@school.test" },
    { id: "das2", name: "Amit Das", email: "amit.d@school.test" },
    { id: "khan", name: "Sara Khan", email: null },
  ],
  rooms: [
    { id: "r12", name: "Room 12" },
    { id: "lab", name: "Science lab" },
  ],
  lessons: [{ teaching_group_id: "maths-4b", period_id: "p2", weekday: 2, staff_id: "khan", room_id: null }],
  staffNames: new Map([
    ["rao", "Mrs. Meena Rao"],
    ["khan", "Sara Khan"],
    ["gone", "Ravi Verma"],
  ]),
};

const HEAD = ["Day", "Period", "Section", "Subject", "Teacher", "Room"];

describe("nameKey and dayFrom", () => {
  it("matches names whatever their case, spaces, dots and dashes", () => {
    expect(nameKey("4 a")).toBe(nameKey("4-A"));
    expect(nameKey("Mrs. Meena  Rao")).toBe(nameKey("mrs meena rao"));
  });

  it("reads a weekday from its name, short name or number, and nothing on Sunday", () => {
    expect(["Monday", "mon", "Mon.", "1"].map(dayFrom)).toEqual([1, 1, 1, 1]);
    expect(["Thurs", "Saturday", "6"].map(dayFrom)).toEqual([4, 6, 6]);
    expect(["Sunday", "7", "Funday", ""].map(dayFrom)).toEqual([null, null, null, null]);
  });
});

describe("findHeadings", () => {
  it("finds the headings below a title, in any order, with the room optional", () => {
    const found = findHeadings([["Sunrise School, timetable"], [], ["Teacher (name or email)", "subject", "DAY", "Class", "Period"]]);
    expect(found).toEqual({ at: 2, columns: { teacher: 0, subject: 1, day: 2, section: 3, period: 4, room: null }, classColumn: null });
  });

  it("reads a Class column beside a Section column together", () => {
    expect(findHeadings([["Day", "Period", "Class", "Section", "Subject", "Teacher"]])).toEqual({
      at: 0,
      columns: { day: 0, period: 1, section: 3, subject: 4, teacher: 5, room: null },
      classColumn: 2,
    });
  });

  it("takes the school's own word for a Section", () => {
    expect(findHeadings([["Day", "Period", "Division", "Subject", "Teacher"]], "Division")?.columns.section).toBe(2);
    expect(findHeadings([["Day", "Period", "Division", "Subject", "Teacher"]])).toBeNull();
  });
});

describe("readUploadedWeek", () => {
  it("matches each row to the school's periods, Sections, subjects, teachers and rooms", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Monday", "Period 1", "4-A", "Mathematics", "Mrs Meena Rao", "Room 12"],
        ["tue", "2", "Class 4 B", "hindi group", "meena@school.test", ""],
        ["Wed", "P1", "Nursery", "Play", "AMIT.DAS@school.test", ""],
      ],
      lists,
    );
    const rows = [
      { row: 2, groupId: "maths-4a", periodId: "p1", weekday: 1, staffId: "rao", roomId: "r12" },
      { row: 3, groupId: "hindi-4", periodId: "p2", weekday: 2, staffId: "rao", roomId: null },
      { row: 4, groupId: "play-nur", periodId: "p1", weekday: 3, staffId: "das1", roomId: null },
    ];
    // The week's one lesson (Sara Khan's Mathematics for 4-B) is not in this file, so it comes off (audit F-157).
    expect(read).toEqual({ ok: true, alreadySet: 0, ending: 1, problems: [], sheet: rows, lessons: rows });
  });

  it("reads a subject and a teacher copied from the template's Lists sheet", () => {
    const read = readUploadedWeek(
      [HEAD, ["Monday", "Period 1", "4-B", "Hindi group (4-A, 4-B)", "Amit Das (amit.d@school.test)", ""]],
      lists,
    );
    expect(read).toMatchObject({ ok: true, problems: [], lessons: [{ groupId: "hindi-4", staffId: "das2" }] });
  });

  it("matches a Section written across a Class column and a Section column", () => {
    const read = readUploadedWeek(
      [
        ["Day", "Period", "Class", "Section", "Subject", "Teacher"],
        ["Monday", "Period 1", "4", "A", "Mathematics", "Sara Khan"],
        ["Monday", "Period 2", "Class 4", "4-B", "Mathematics", "Sara Khan"],
        ["Monday", "Period 1", "Nursery", "", "Play", "Mrs Meena Rao"],
      ],
      lists,
    );
    expect(read).toMatchObject({ ok: true, problems: [] });
    expect(read.ok && read.lessons.map((l) => l.groupId)).toEqual(["maths-4a", "maths-4b", "play-nur"]);
  });

  it("takes a lesson of a group drawn from several Sections once, though each Section's rows list it", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Monday", "Period 2", "4-A", "Hindi group", "Mrs Meena Rao", "Room 12"],
        ["Monday", "Period 2", "4-B", "Hindi group", "Mrs Meena Rao", "Room 12"],
        ["Monday", "Period 2", "4-A", "Hindi group", "Mrs Meena Rao", "Room 12"],
      ],
      lists,
    );
    expect(read.ok && read.lessons.map((l) => l.row)).toEqual([2]);
    expect(read.ok && read.problems).toEqual([{ row: 4, kind: "twice", other: 2 }]);
  });

  it("tells two subjects of one Section by the same name apart by the row's teacher, and names the row it cannot", () => {
    const halves: UploadLists = {
      ...lists,
      groups: [
        ...lists.groups,
        { id: "sanskrit-4a-1", label: "Sanskrit", sectionIds: ["4a"], teacherIds: ["rao"] },
        { id: "sanskrit-4a-2", label: "Sanskrit", sectionIds: ["4a"], teacherIds: ["khan"] },
      ],
    };
    const read = readUploadedWeek(
      [
        HEAD,
        ["Monday", "Period 1", "4-A", "Sanskrit", "Sara Khan", ""],
        ["Monday", "Period 2", "4-A", "Sanskrit", "Mrs Meena Rao", ""],
        ["Tuesday", "Period 1", "4-A", "Sanskrit", "Amit Das (amit.d@school.test)", ""],
      ],
      halves,
    );
    expect(read.ok && read.lessons.map((l) => l.groupId)).toEqual(["sanskrit-4a-2", "sanskrit-4a-1"]);
    expect(read.ok && read.problems).toEqual([{ row: 4, kind: "sameSubject", words: "Sanskrit", section: "4-A" }]);
  });

  // Harsh's pick for audit F-157 (5 December 2026): a new upload replaces the year's timetable. Before it, a row
  // that disagreed with the week (another teacher in the box, another room) was refused; now it takes the box.
  it("Mrs Rao's corrected file takes the box from the week's lessons: another teacher or room replaces them, and the week's lessons the file no longer has come off", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Tuesday", "Period 2", "4-B", "Mathematics", "Mrs Meena Rao", ""],
        ["Tuesday", "Period 2", "4-B", "Mathematics", "Sara Khan", "Science lab"],
      ],
      { ...lists, lessons: [...lists.lessons, { teaching_group_id: "maths-4b", period_id: "p2", weekday: 2, staff_id: "gone", room_id: "lab" }] },
    );
    expect(read.ok && read.problems).toEqual([]);
    expect(read.ok && read.lessons.map((l) => l.row)).toEqual([2, 3]);
    expect(read.ok && read.alreadySet).toBe(0);
    expect(read.ok && read.ending).toBe(2);
  });

  it("an exam day's dated change in the week is left as it is: neither counted as coming off nor as already set", () => {
    const exam = { teaching_group_id: "maths-4b", period_id: "p2", weekday: 2, staff_id: "khan", room_id: null, dated: true };
    const read = readUploadedWeek([HEAD, ["Tuesday", "Period 2", "4-B", "Mathematics", "Mrs Meena Rao", ""]], { ...lists, lessons: [exam] });
    expect(read).toMatchObject({ ok: true, alreadySet: 0, ending: 0, problems: [] });
    expect(read.ok && read.lessons.map((l) => l.row)).toEqual([2]);
  });

  it("names every row it could not match, with the words and the reason", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Sunday", "Period 1", "4-A", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 9", "4-A", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "5-A", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "Nursery", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "4-A", "Mathematics", "Ravi Kumar", ""],
        ["Monday", "Period 1", "4-A", "Mathematics", "Amit Das", ""],
        ["Monday", "Period 1", "4-A", "Mathematics", "Sara Khan", "Lab 3"],
        ["Monday", "", "4-A", "Mathematics", "Sara Khan", ""],
      ],
      lists,
    );
    expect(read.ok && read.problems).toEqual([
      { row: 2, kind: "unknown", column: "day", words: "Sunday" },
      { row: 3, kind: "unknown", column: "period", words: "Period 9" },
      { row: 4, kind: "unknown", column: "section", words: "5-A" },
      { row: 5, kind: "unknown", column: "subject", words: "Mathematics", section: "Nursery" },
      { row: 6, kind: "unknown", column: "teacher", words: "Ravi Kumar" },
      { row: 7, kind: "sameName", words: "Amit Das" },
      { row: 8, kind: "unknown", column: "room", words: "Lab 3" },
      { row: 9, kind: "missing", column: "period" },
    ]);
    expect(read.ok && read.lessons).toEqual([]);
  });

  it("counts a lesson already in the week instead of adding it, and stops a row given twice", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Tuesday", "Period 2", "4-B", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "4-A", "Mathematics", "Sara Khan", ""],
        ["Mon", "P1", "4A", "Mathematics", "Sara Khan", "Room 12"],
      ],
      lists,
    );
    expect(read).toMatchObject({ ok: true, alreadySet: 1, problems: [{ row: 4, kind: "twice", other: 3 }] });
    expect(read.ok && read.lessons.map((l) => l.row)).toEqual([3]);
  });

  it("stops one teacher in two rows of the same period, and keeps a group's two teachers together", () => {
    const read = readUploadedWeek(
      [
        HEAD,
        ["Monday", "Period 1", "4-A", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "4-B", "Mathematics", "Sara Khan", ""],
        ["Monday", "Period 1", "4-A", "Mathematics", "Mrs Meena Rao", ""],
      ],
      lists,
    );
    expect(read.ok && read.problems).toEqual([{ row: 3, kind: "teacherTwice", other: 2 }]);
    expect(read.ok && read.lessons.map((l) => l.row)).toEqual([2, 4]);
  });

  it("refuses a sheet with no headings, no rows or more rows than any week", () => {
    expect(readUploadedWeek([["Monday", "Period 1", "4-A"]], lists)).toEqual({ ok: false, problem: "noHeader" });
    expect(readUploadedWeek([HEAD, ["", "", ""]], lists)).toEqual({ ok: false, problem: "empty" });
    const many = Array.from({ length: 3001 }, () => ["Monday", "Period 1", "4-A", "Mathematics", "Sara Khan", ""]);
    expect(readUploadedWeek([HEAD, ...many], lists)).toEqual({ ok: false, problem: "tooMany" });
  });
});

describe("which of the week's lessons a new upload leaves as dated changes (audit F-157)", () => {
  const lesson = (staff: string, from: string, to: string | null) => ({
    teaching_group_id: "g3a",
    period_id: "p2",
    weekday: 2,
    staff_id: staff,
    room_id: null,
    valid_from: from,
    valid_to: to,
  });

  const NOBODY_LEAVING = new Map<string, string | null>();
  const RAO_LEAVING = new Map<string, string | null>([["rao", "2026-12-31"]]);
  const SESSION_END = "2027-03-31";

  it("keeps Mr Iyer's lessons for Mrs Sharma's long leave, already under way, as a dated change, and her own lesson after it as part of the week", () => {
    // Mrs Sharma (teacher; Maths, 3-A) is on leave 1 to 31 December; Mr Iyer (teacher) takes her Period 2 for it.
    const marked = markDated(
      [lesson("sharma", "2026-04-01", "2026-11-30"), lesson("iyer", "2026-12-01", "2026-12-31"), lesson("sharma", "2027-01-01", null)],
      "2026-12-10",
      NOBODY_LEAVING,
      SESSION_END,
    );
    expect(marked.map((l) => [l.staff_id, l.dated])).toEqual([
      ["iyer", true],
      ["sharma", false],
    ]);
  });

  it("takes a lesson paused around an exam day and starting again after it for the week's own lesson, not a dated change", () => {
    const marked = markDated(
      [lesson("sharma", "2026-04-01", "2026-12-14"), lesson("dev", "2026-12-15", "2026-12-15"), lesson("sharma", "2026-12-16", null)],
      "2026-12-10",
      NOBODY_LEAVING,
      SESSION_END,
    );
    expect(marked.map((l) => l.dated)).toEqual([false, true, false]);
  });

  it("keeps Mr Dev's lessons from the day after Mrs Rao leaves, which her notice plan set, as a dated change, and says nothing of a lesson that ended before the change day", () => {
    // Mrs Rao (teacher; leaving 31 December) hands 3-A's Period 2 to Mr Dev (teacher) from 1 January.
    const marked = markDated([lesson("rao", "2026-04-01", "2026-12-31"), lesson("dev", "2027-01-01", null), lesson("old", "2026-04-01", "2026-06-30")], "2026-12-10", RAO_LEAVING, SESSION_END);
    expect(marked.map((l) => [l.staff_id, l.dated])).toEqual([
      ["rao", true],
      ["dev", true],
    ]);
  });

  it("keeps the class a leaving teacher hands to Mr Arun, although Mr Arun taught that lesson for her in April", () => {
    // Mr Arun (teacher) took Mrs Rao's (teacher; leaving 31 December) 3-A Period 2 in April; from 1 January her notice plan gives it to him for good.
    const marked = markDated(
      [lesson("arun", "2026-04-01", "2026-04-30"), lesson("rao", "2026-05-01", "2026-12-31"), lesson("arun", "2027-01-01", null)],
      "2026-12-10",
      RAO_LEAVING,
      SESSION_END,
    );
    expect(marked.map((l) => [l.staff_id, l.dated])).toEqual([
      ["rao", true],
      ["arun", true],
    ]);
  });

  it("takes a teacher's own lessons before a leave that runs to the session's end for the week's own, not a dated change", () => {
    // Mrs Sharma (teacher; Maths, 3-A) is on leave from 1 December to the session's end; Mr Iyer (teacher) takes her Period 2 for all of it.
    const marked = markDated(
      [lesson("sharma", "2026-04-01", "2026-11-30"), lesson("iyer", "2026-12-01", "2027-03-31")],
      "2026-11-20",
      NOBODY_LEAVING,
      SESSION_END,
    );
    expect(marked.map((l) => [l.staff_id, l.dated])).toEqual([
      ["sharma", false],
      ["iyer", true],
    ]);
  });

  it("counts a row whose lessons all have a last day as a lesson to add, up to the teacher's last day", () => {
    const week = markDated([lesson("sharma", "2026-04-01", "2026-12-14"), lesson("dev", "2026-12-15", null)], "2026-12-10", NOBODY_LEAVING, SESSION_END);
    const row = (staff: string) => ({ groupId: "g3a", periodId: "p2", weekday: 2 as const, staffId: staff, roomId: null });
    // Mrs Sharma's lesson stops on 14 December and the file still has her: the week carries it on from 15 December.
    expect(weighAgainstWeek([row("sharma")], week, { sessionEnd: SESSION_END })).toEqual({ ready: [row("sharma")], alreadySet: 0, ending: 0 });
    // Unless her last day is that one: nothing to carry on.
    expect(weighAgainstWeek([row("sharma")], week, { leftOn: new Map([["sharma", "2026-12-14"]]), sessionEnd: SESSION_END })).toEqual({
      ready: [],
      alreadySet: 1,
      ending: 0,
    });
  });

  it("counts a row the week has as a dated change as already set, and never counts a dated change as coming off", () => {
    const week = markDated([lesson("rao", "2026-04-01", "2026-12-31"), lesson("dev", "2026-04-01", null)], "2026-12-10", RAO_LEAVING, SESSION_END);
    const row = (staff: string) => ({ groupId: "g3a", periodId: "p2", weekday: 2 as const, staffId: staff, roomId: null });
    // Mrs Rao (teacher; leaving on 31 December) is still in the file: already set. Mr Dev's lesson is not: it comes off.
    expect(weighAgainstWeek([row("rao")], week, { leftOn: RAO_LEAVING, sessionEnd: SESSION_END })).toEqual({ ready: [], alreadySet: 1, ending: 1 });
    // A file without Mrs Rao leaves her lessons to her last day; Mr Arun's row is ready to add.
    expect(weighAgainstWeek([row("arun")], week, { leftOn: RAO_LEAVING, sessionEnd: SESSION_END })).toEqual({ ready: [row("arun")], alreadySet: 0, ending: 1 });
  });
});
