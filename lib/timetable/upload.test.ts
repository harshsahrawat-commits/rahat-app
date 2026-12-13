import { describe, expect, it } from "vitest";
import { dayFrom, findHeadings, markTemporary, nameKey, readUploadedWeek, weighAgainstWeek, type UploadLists } from "./upload";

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
    expect(read).toEqual({ ok: true, alreadySet: 0, ending: 1, left: 0, held: 0, problems: [], sheet: rows, lessons: rows });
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

  it("an exam day's temporary change in the week is left as it is: neither counted as coming off nor as already set", () => {
    const exam = { teaching_group_id: "maths-4b", period_id: "p2", weekday: 2, staff_id: "khan", room_id: null, temporary: true };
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

describe("which of the week's lessons a new upload leaves as temporary changes (audit F-157, Harsh 13 December 2026)", () => {
  /** A lesson of 3-A's Period 2; `one_time` marks an exam or event day's. */
  const lesson = (staff: string, from: string, to: string | null, one_time = false) => ({
    id: `${staff}-${from}`,
    teaching_group_id: "g3a",
    period_id: "p2",
    weekday: 2,
    staff_id: staff,
    room_id: null,
    valid_from: from,
    valid_to: to,
    one_time,
  });
  const DAY = "2026-12-10";
  const SESSION_END = "2027-03-31";
  const row = (staff: string) => ({ groupId: "g3a", periodId: "p2", weekday: 2 as const, staffId: staff, roomId: null });
  /** What a long leave's plan made: the colleague's lesson, by the lesson's id and the colleague. */
  const plan = (...lessons: ReturnType<typeof lesson>[]) =>
    lessons.map((l) => ({ staff_id: l.staff_id, teaching_group_id: "g3a", from_on: l.valid_from, to_on: l.valid_to ?? SESSION_END, lesson_ids: [l.id] }));
  const mark = (lessons: ReturnType<typeof lesson>[], planned: ReturnType<typeof lesson>[] = []) => markTemporary(lessons, DAY, plan(...planned));

  it("marks a lesson one-time, or a colleague's that a long leave's plan made, as temporary, whatever its dates, and never one that only has a last day or starts later", () => {
    // Mrs Sharma (teacher; Maths, 3-A) is on leave 1 to 31 December; Mr Iyer (teacher) takes her Period 2 by the plan; Mr Dev (teacher) takes it from 1 January by the school's own change; Mr Arun (teacher) is the exam day's invigilator on 16 December.
    const iyer = lesson("iyer", "2026-12-01", "2026-12-31");
    const lessons = [lesson("sharma", "2026-04-01", "2026-11-30"), iyer, lesson("dev", "2027-01-01", null), lesson("arun", "2026-12-16", "2026-12-16", true), lesson("old", "2026-04-01", "2026-06-30")];
    expect(mark(lessons, [iyer]).map((l) => [l.staff_id, l.temporary])).toEqual([
      ["iyer", true],
      ["dev", false],
      ["arun", true],
    ]);
  });

  it("does not take a lesson for the plan's when the colleague no longer teaches it", () => {
    const iyer = lesson("iyer", "2026-12-01", "2026-12-31");
    // The plan recorded the lesson for Mr Iyer; it has gone back to Mrs Sharma.
    expect(markTemporary([{ ...iyer, staff_id: "sharma" }], DAY, plan(iyer))[0]!.temporary).toBe(false);
  });

  it("counts a row whose lessons all have a last day as a lesson to add after the last one, up to the teacher's last day", () => {
    const week = mark([lesson("sharma", "2026-04-01", "2026-12-14")]);
    // Mrs Sharma's lesson stops on 14 December and the file still has her: the week carries it on from 15 December.
    expect(weighAgainstWeek([row("sharma")], week, { day: DAY, sessionEnd: SESSION_END })).toEqual({ ready: [row("sharma")], alreadySet: 0, ending: 0, left: 0, held: 0 });
    // Unless her last day is that one: nothing to carry on.
    expect(weighAgainstWeek([row("sharma")], week, { day: DAY, leftOn: new Map([["sharma", "2026-12-14"]]), sessionEnd: SESSION_END })).toEqual({
      ready: [],
      alreadySet: 1,
      ending: 0,
      left: 0, held: 0,
    });
  });

  it("does not count a carried-on row when a temporary change holds the box to the session's end", () => {
    // Mrs Sharma's Period 2 stops on 16 December; Mr Dev (teacher) takes it to the session's end by a long leave's plan, which the file does not have.
    const dev = lesson("dev", "2026-12-17", SESSION_END);
    const week = mark([lesson("sharma", "2026-04-01", "2026-12-16"), dev], [dev]);
    expect(weighAgainstWeek([row("sharma")], week, { day: DAY, sessionEnd: SESSION_END })).toEqual({ ready: [], alreadySet: 1, ending: 0, left: 1, held: 0 });
  });

  it("counts a row whose only copy starts later as a lesson to add for the days before it, around a temporary change", () => {
    // Mr Arun's lesson starts 17 December; Mrs Sharma's, to 16 December, is an event's change that holds the box before it.
    const week = mark([lesson("sharma", "2026-04-01", "2026-12-16", true), lesson("arun", "2026-12-17", null)]);
    expect(weighAgainstWeek([row("arun")], week, { day: DAY, sessionEnd: SESSION_END })).toEqual({ ready: [], alreadySet: 1, ending: 0, left: 1, held: 0 });
    // Without Mrs Sharma's lesson holding the days before, they are Mr Arun's to fill.
    const bare = mark([lesson("arun", "2026-12-17", null)]);
    expect(weighAgainstWeek([row("arun")], bare, { day: DAY, sessionEnd: SESSION_END }).ready).toEqual([row("arun")]);
  });

  it("counts a row apart, not as ready, when a temporary change holds all of its days", () => {
    // Event lessons hold 3-A's Period 2 before, on and after the day; the file gives that Period 2 to Mr Arun (teacher), who has none yet.
    const week = mark([lesson("sharma", "2026-04-01", "2026-12-16", true), lesson("dev", "2026-12-17", "2026-12-17", true), lesson("sharma", "2026-12-18", null, true)]);
    expect(weighAgainstWeek([row("arun")], week, { day: DAY, sessionEnd: SESSION_END })).toEqual({ ready: [], alreadySet: 0, ending: 0, left: 3, held: 1 });
  });

  it("keeps a row the file has as it is and takes off a permanent lesson it has not, with a last day or not", () => {
    const week = mark([lesson("rao", "2026-04-01", "2026-12-31"), lesson("dev", "2026-04-01", null)]);
    const limits = { day: DAY, leftOn: new Map<string, string | null>([["rao", "2026-12-31"]]), sessionEnd: SESSION_END };
    // Mrs Rao (teacher; leaving on 31 December) is still in the file: already set. Mr Dev's lesson is not: it comes off.
    expect(weighAgainstWeek([row("rao")], week, limits)).toEqual({ ready: [], alreadySet: 1, ending: 1, left: 0, held: 0 });
    // A file without either of them replaces both lessons at once; Mr Arun's row is ready to add.
    expect(weighAgainstWeek([row("arun")], week, limits)).toEqual({ ready: [row("arun")], alreadySet: 0, ending: 2, left: 0, held: 0 });
  });

  it("keeps a class a leaving teacher's notice plan handed on while the file still names her for that box, and replaces it when the file names someone else", () => {
    // Mrs Rao (teacher) leaves on 20 December; her notice plan gave 3-A's Period 2 to Mr Dev (teacher) from 21 December.
    const handed = lesson("dev", "2026-12-21", null);
    const handedOn = [{ leaver_id: "rao", staff_id: "dev", teaching_group_id: "g3a", from_on: "2026-12-21", made_lessons: [handed.id], whole_lessons: [] }];
    const week = markTemporary([lesson("rao", "2026-04-01", "2026-12-20"), handed], DAY, [], handedOn);
    const limits = { day: DAY, leftOn: new Map<string, string | null>([["rao", "2026-12-20"]]), sessionEnd: SESSION_END };
    // The file still names Mrs Rao: her own row ends on her last day and Mr Dev's class stays.
    expect(weighAgainstWeek([row("rao")], week, limits)).toEqual({ ready: [], alreadySet: 1, ending: 0, left: 1, held: 0 });
    // The file names Mr Arun (teacher): a new upload is permanent, so both of theirs come off and his row is ready.
    expect(weighAgainstWeek([row("arun")], week, limits)).toEqual({ ready: [row("arun")], alreadySet: 0, ending: 2, left: 0, held: 0 });
  });

  it("still tells a colleague's leave lesson after the admin changed its room, which ends it and begins another with a new id inside the plan's days", () => {
    // Mr Iyer (teacher) takes Mrs Sharma's Period 2 by the plan on 1 to 31 December; on 12 December the admin changes its room: the first ends on 11 December and a new lesson runs 12 to 31 December.
    const made = lesson("iyer", "2026-12-01", "2026-12-11");
    const edited = { ...lesson("iyer", "2026-12-12", "2026-12-31"), id: "iyer-edited" };
    const week = markTemporary([made, edited], "2026-12-05", [{ staff_id: "iyer", teaching_group_id: "g3a", from_on: "2026-12-01", to_on: "2026-12-31", lesson_ids: [made.id] }]);
    expect(week.map((l) => [l.id, l.temporary])).toEqual([[made.id, true], ["iyer-edited", true]]);
  });

  it("does not take a lesson of the colleague's own, outside the plan's days or in another class, for the plan's", () => {
    const made = lesson("iyer", "2026-12-01", "2026-12-31");
    const plans = [{ staff_id: "iyer", teaching_group_id: "g3a", from_on: "2026-12-01", to_on: "2026-12-31", lesson_ids: [made.id] }];
    const after = { ...lesson("iyer", "2027-01-05", null), id: "after" };
    const other = { ...lesson("iyer", "2026-12-12", "2026-12-20"), id: "other", teaching_group_id: "g9z" };
    expect(markTemporary([made, after, other], "2026-12-05", plans).map((l) => [l.id, l.temporary])).toEqual([[made.id, true], ["after", false], ["other", false]]);
  });

  it("tells a lesson of a class handed on after its room changed, and names every leaver it was handed on from", () => {
    const handed = lesson("dev", "2026-12-21", "2026-12-28");
    const edited = { ...lesson("dev", "2026-12-29", null), id: "dev-edited" };
    const notice = (leaver: string) => ({ leaver_id: leaver, staff_id: "dev", teaching_group_id: "g3a", from_on: "2026-12-21", made_lessons: [handed.id], whole_lessons: [] as string[] });
    const week = markTemporary([handed, edited], DAY, [], [notice("rao"), notice("sen")]);
    expect(week.map((l) => l.handedFrom)).toEqual([["rao", "sen"], ["rao", "sen"]]);
    // The file names Ms Sen (teacher), the second of them: the class stays for her too.
    const limits = { day: DAY, sessionEnd: SESSION_END };
    expect(weighAgainstWeek([row("sen")], week, limits)).toEqual({ ready: [row("sen")], alreadySet: 0, ending: 0, left: 2, held: 0 });
  });

  it("leaves an exam day's lesson on its day while the file changes the permanent lesson around it", () => {
    // Mrs Sharma's permanent Period 2 runs to 15 December and from 17 December; Mr Dev invigilates on 16 December. The file gives it to Mr Arun.
    const week = mark([lesson("sharma", "2026-04-01", "2026-12-15"), lesson("dev", "2026-12-16", "2026-12-16", true), lesson("sharma", "2026-12-17", null)]);
    expect(weighAgainstWeek([row("arun")], week, { day: DAY, sessionEnd: SESSION_END })).toEqual({ ready: [row("arun")], alreadySet: 0, ending: 2, left: 1, held: 0 });
  });
});

describe("the Timetable in Charge's upload (audit F-250, C-6b)", () => {
  // Mr Dev (teacher) enters Class 4's weeks: 4-A and 4-B. Hindi is one group taught to 4-A and 4-B and Nursery together.
  const mine = new Set(["4a", "4b"]);
  const shared: UploadLists = {
    ...lists,
    mine,
    groups: [...lists.groups, { id: "hindi-all", label: "Hindi", sectionIds: ["4a", "4b", "nur"], teacherIds: [] }],
  };

  it("names a subject shared with another Class as the admin's, never as unknown or ready", () => {
    const read = readUploadedWeek([HEAD, ["Monday", "Period 1", "4-A", "Hindi", "Mrs Meena Rao", ""]], shared);
    expect(read).toMatchObject({ ok: true, lessons: [], problems: [{ row: 2, kind: "sharedSubject", words: "Hindi", section: "4-A" }] });
  });

  it("still reads a subject whose every Section is his, and the admin's check reads the shared one too", () => {
    const sharedRow = [HEAD, ["Monday", "Period 1", "4-A", "Hindi group", "Mrs Meena Rao", ""]];
    expect(readUploadedWeek(sharedRow, shared)).toMatchObject({ ok: true, lessons: [{ groupId: "hindi-4" }], problems: [] });
    expect(readUploadedWeek([HEAD, ["Monday", "Period 1", "4-A", "Hindi", "Mrs Meena Rao", ""]], { ...shared, mine: undefined })).toMatchObject({ ok: true, lessons: [{ groupId: "hindi-all" }], problems: [] });
  });

  it("holds the box of another Class's temporary change, but counts only his groups' lessons as ending or staying", () => {
    const groupInfo = new Map([
      ["maths-4a", { whole: true, sections: ["4a"] }],
      ["maths-nur", { whole: true, sections: ["nur"] }],
    ]);
    const week = [
      // Nursery's temporary lesson holds Period 1 for Mrs Rao; Nursery's permanent one is none of his.
      { id: "n1", teaching_group_id: "maths-nur", period_id: "p1", weekday: 1, staff_id: "rao", room_id: null, temporary: true, valid_from: "2026-04-01", valid_to: null },
      { id: "n2", teaching_group_id: "maths-nur", period_id: "p2", weekday: 1, staff_id: "khan", room_id: null, temporary: false, valid_from: "2026-04-01", valid_to: null },
      { id: "a1", teaching_group_id: "maths-4a", period_id: "p2", weekday: 1, staff_id: "khan", room_id: null, temporary: false, valid_from: "2026-04-01", valid_to: null },
    ];
    const sheet = [{ groupId: "maths-4a", periodId: "p1", weekday: 1 as const, staffId: "rao", roomId: null }];
    const limits = { day: "2026-12-10", sessionEnd: "2027-03-31", groupInfo, mine };
    // Mrs Rao is already in Nursery's Period 1: the row is held, not ready; only 4-A's own lesson (a1) comes off.
    expect(weighAgainstWeek(sheet, week, limits)).toEqual({ ready: [], alreadySet: 0, ending: 1, left: 0, held: 1 });
    // The admin's check counts Nursery's too.
    expect(weighAgainstWeek(sheet, week, { ...limits, mine: undefined })).toEqual({ ready: [], alreadySet: 0, ending: 2, left: 1, held: 1 });
  });
});
