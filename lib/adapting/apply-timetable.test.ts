// What of a school's timetable sheet goes into its week when the plan is
// applied (./apply-timetable.ts; docs/adapting-plan.md, section 5.5), with a
// made-up school: Class VIII with 8-A and 8-B, Class I with 1-A and 1-B, and
// five teachers. The database's own half is ./apply-timetable.integration.test.ts.

import { describe, expect, it } from "vitest";
import { TIMETABLE_WORDS, timetableToAdd, type TimetableHeld, type WeekToAdd } from "./apply-timetable";
import { periodKey, readTimetableNames, type TimetableProposal } from "./proposals";

const HEAD = ["Day", "Period", "Section", "Subject", "Teacher", "Room"];
const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const BELL = [
  { period: "Period 1", starts: "08:00", ends: "08:40" },
  { period: "Period 2", starts: "08:40", ends: "09:20" },
];
const teacher = (name: string) => ({ id: name, name, email: `${name.split(" ")[0]!.toLowerCase()}@sunrise.test` });
const section = (id: string, className: string) => ({ id, label: id, className, name: id.slice(-1), classId: className });

/** The school before its timetable: Classes, Sections and staff, and nothing of a week. */
const SCHOOL: TimetableHeld = {
  periods: [],
  rooms: [],
  teachers: ["Meena Rao", "Ravi Verma", "Sara Khan", "Dev Anand", "Arjun Nair"].map(teacher),
  sections: [section("8-A", "Class VIII"), section("8-B", "Class VIII"), section("1-A", "Class I"), section("1-B", "Class I")],
  groups: [],
  subjects: [],
  classSubjects: [],
};

const sheet = (rows: string[][], title = "Timetable 2026-27"): { title: string; proposal: TimetableProposal } => {
  const read = readTimetableNames([HEAD, ...rows]);
  if (!read.ok) throw new Error(read.problem);
  return { title, proposal: read.proposal };
};
type Sheets = Parameters<typeof timetableToAdd>[0];
/** The bell times of the periods these sheets have. */
const bellOf = (sheets: Sheets) => BELL.filter((b) => sheets.some((s) => s.proposal.periods.some((p) => periodKey(p) === periodKey(b.period))));
const add = (sheets: Sheets, held: TimetableHeld = SCHOOL, bell: unknown = bellOf(sheets)): WeekToAdd => {
  const out = timetableToAdd(sheets, bell, held);
  if (!out.ok) throw new Error(out.why);
  return out.week;
};
const refused = (sheets: Sheets, { held = SCHOOL, ...given }: { held?: TimetableHeld; bell?: unknown } = {}): string => {
  const out = timetableToAdd(sheets, "bell" in given ? given.bell : bellOf(sheets), held);
  if (out.ok) throw new Error("the timetable should be refused");
  return out.why;
};
/** The week as a person reads it: "Monday, Period 1, 8-A: English, Meena Rao, Room 12". */
const week = (w: WeekToAdd, held: TimetableHeld = SCHOOL): string[] => {
  const period = new Map([...held.periods, ...w.periods].map((p) => [p.id, p.name]));
  const room = new Map([...held.rooms, ...w.rooms].map((r) => [r.id, r.name]));
  const subject = new Map([...held.subjects, ...w.subjects].map((s) => [s.id, s.name]));
  const group = new Map([
    ...held.groups.map((g) => [g.id, `${g.sectionIds.join(" and ")}: ${g.label}`] as const),
    ...w.classSubjects.flatMap((c) => c.groups.map((g) => [g.id, `${g.sectionId}: ${subject.get(c.subjectId)}`] as const)),
  ]);
  return w.lessons.map((l) => `${DAYS[l.weekday]}, ${period.get(l.periodId)}, ${group.get(l.groupId)}, ${l.staffId}${l.roomId ? `, ${room.get(l.roomId)}` : ""}`);
};

/** The notes but the one on Sections with no lessons, which most sheets here would repeat: they hold one Class of the school's two. */
const told = (w: WeekToAdd) => w.notes.filter((n) => !n.startsWith("The timetable has no lessons for"));

describe("the week a school's timetable sheet gives", () => {
  it("puts Mrs Rao's English for 8-A on Monday in Period 1, from 08:00 to 08:40, in Room 12", () => {
    const w = add([sheet([["Monday", "1", "8-A", "English", "Meena Rao", "Room 12"], ["Mon", "2", "8-B", "English", "Meena Rao", ""]])]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: English, Meena Rao, Room 12", "Monday, Period 2, 8-B: English, Meena Rao"]);
    expect(w.periods.map((p) => `${p.name} ${p.startsAt} ${p.endsAt}`)).toEqual(["Period 1 08:00 08:40", "Period 2 08:40 09:20"]);
    expect(w.rooms.map((r) => r.name)).toEqual(["Room 12"]);
    expect(w.classSubjects.map((c) => c.classId)).toEqual(["Class VIII"]);
    expect(told(w)).toEqual([]);
  });

  it("says who teaches what from the lessons, and leaves a subject that has its teacher already", () => {
    const held: TimetableHeld = {
      ...SCHOOL,
      subjects: [{ id: "maths", name: "Mathematics", archived: false }],
      classSubjects: [{ classId: "Class VIII", subjectId: "maths" }],
      groups: [
        { id: "8-A maths", label: "Mathematics", sectionIds: ["8-A"], teacherIds: ["Dev Anand"], whole: true },
        { id: "8-B maths", label: "Mathematics", sectionIds: ["8-B"], teacherIds: ["Ravi Verma"], whole: true },
      ],
    };
    const w = add([sheet([["Monday", "1", "8-A", "Mathematics", "Ravi Verma", ""], ["Monday", "2", "8-B", "Mathematics", "Ravi Verma", ""], ["Tuesday", "1", "8-A", "English", "Meena Rao", ""], ["Tuesday", "2", "8-B", "English", "Meena Rao", ""]])], held);
    expect(w.lessons).toHaveLength(4);
    expect(w.teaching.map((t) => t.staffId)).toEqual(["Meena Rao", "Meena Rao"]);
    expect(w.subjects.map((s) => s.name)).toEqual(["English"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.otherTeacher("Mathematics in 8-A", "Dev Anand", "Ravi Verma")]);
  });

  it("uses the periods, rooms and subjects the school has, and says where a bell time is not the school's", () => {
    const held: TimetableHeld = {
      ...SCHOOL,
      periods: [{ id: "p1", name: "Period 1", startsAt: "07:50", endsAt: "08:30" }],
      rooms: [{ id: "r12", name: "room 12" }],
      subjects: [{ id: "eng", name: "ENGLISH", archived: false }],
    };
    const w = add([sheet([["Monday", "P1", "8-A", "English", "Meena Rao", "Room-12"], ["Monday", "P2", "8-B", "English", "Meena Rao", ""]])], held);
    expect(week(w, held)).toEqual(["Monday, Period 1, 8-A: ENGLISH, Meena Rao, room 12", "Monday, Period 2, 8-B: ENGLISH, Meena Rao"]);
    expect(w.periods.map((p) => p.name)).toEqual(["Period 2"]);
    expect([w.rooms, w.subjects]).toEqual([[], []]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.otherTimes("Period 1", "07:50 to 08:30", "08:00 to 08:40")]);
  });

  it("reads a school's sheets for two Classes as one week, and stops where two sheets give the same Section", () => {
    const eight = sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "2", "8-B", "English", "Meena Rao", ""]], "Class VIII");
    const one = sheet([["Monday", "1", "1-A", "Hindi", "Sara Khan", ""], ["Monday", "2", "1-B", "Hindi", "Sara Khan", ""]], "Class I");
    expect(week(add([eight, one]))).toHaveLength(4);
    const again = sheet([["Friday", "1", "Class VIII A", "English", "Meena Rao", ""]], "New Class VIII");
    expect(refused([eight, again])).toBe(TIMETABLE_WORDS.sameSection("8-A", "Class VIII", "New Class VIII"));
  });
});

describe("a timetable with less, or more, than one sheet for every Section", () => {
  it("names the Sections with no lessons, one of a Class on the sheet among them", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Computer", "Ravi Verma", ""]])]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: Computer, Ravi Verma"]);
    expect(w.notes).toEqual([TIMETABLE_WORDS.noLessons(["8-B", "1-A", "1-B"])]);
  });

  it("stops at an old and a new timetable of one name, rather than put both in", () => {
    const old = sheet([["Friday", "1", "8-A", "English", "Meena Rao", ""]], "Timetable");
    const corrected = sheet([["Thursday", "1", "8-A", "English", "Meena Rao", ""]], "Timetable");
    expect(refused([old, corrected])).toBe(TIMETABLE_WORDS.sameSection("8-A", "Timetable", "Timetable (2)"));
  });
});

describe("the bell times, which a timetable sheet does not have", () => {
  const rows = [["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "2", "8-B", "English", "Meena Rao", ""]];

  it("asks for the time of every period the school does not have yet", () => {
    expect(refused([sheet(rows)], { bell: undefined })).toBe(TIMETABLE_WORDS.bellNeeded(["1", "2"]));
    expect(refused([sheet(rows)], { bell: BELL.slice(0, 1) })).toBe(TIMETABLE_WORDS.bellNeeded(["2"]));
  });

  it("needs none where the school has every period already", () => {
    const held = { ...SCHOOL, periods: [{ id: "p1", name: "1", startsAt: "08:00", endsAt: "08:40" }, { id: "p2", name: "2", startsAt: "08:40", endsAt: "09:20" }] };
    expect(week(add([sheet(rows)], held, []), held)).toEqual(["Monday, 1, 8-A: English, Meena Rao", "Monday, 2, 8-B: English, Meena Rao"]);
  });

  it("stops at a file it cannot read, a time that is none, an end before its start, a period given twice or not on the sheet, and two periods at once", () => {
    const shape = [{ period: "Period 1" }, "08:00", [{ period: "", starts: "08:00", ends: "08:40" }], [null], [{ period: 1, starts: "08:00", ends: "08:40" }], [{ ...BELL[0], room: "12" }]];
    for (const bad of shape) expect(refused([sheet(rows)], { bell: bad })).toBe(TIMETABLE_WORDS.bellShape);
    expect(refused([sheet(rows)], { bell: [BELL[0], { period: "2", starts: "8.40 to 9", ends: "09:20" }] })).toBe(TIMETABLE_WORDS.bellTime("2"));
    expect(refused([sheet(rows)], { bell: [BELL[0], { period: "2", starts: "09:20", ends: "09:20" }] })).toBe(TIMETABLE_WORDS.bellEnds("2"));
    expect(refused([sheet(rows)], { bell: [...BELL, { period: "P2", starts: "09:20", ends: "10:00" }] })).toBe(TIMETABLE_WORDS.bellTwice("P2"));
    expect(refused([sheet(rows)], { bell: [...BELL, { period: "Lunch", starts: "09:20", ends: "10:00" }] })).toBe(TIMETABLE_WORDS.bellUnknown("Lunch"));
    expect(refused([sheet(rows)], { bell: [BELL[0], { period: "Period 2", starts: "08:30", ends: "09:20" }] })).toBe(TIMETABLE_WORDS.bellOverlaps("Period 2", "Period 1"));
  });
});

describe("a row that does not match the school", () => {
  it("stops the plan with the row and School set-up's own words, rows that say the same named together", () => {
    const why = refused([
      sheet([
        ["Monday", "1", "8-A", "English", "Meena Rao", ""],
        ["Monday", "1", "9-C", "English", "Ravi Verma", ""],
        ["Monday", "2", "8-A", "English", "Mrs Unknown", ""],
        ["Tuesday", "2", "9-C", "English", "Ravi Verma", ""],
      ]),
    ]);
    expect(why).toBe(
      `${TIMETABLE_WORDS.rowsRefused}\nRows 3 and 5: No Section is called "9-C" in this session.\nRow 4: Nobody on the staff who can teach is called "Mrs Unknown".`,
    );
  });

  it("names the sheet too where the case has more than one, and a teacher in two different lessons at once", () => {
    const one = sheet([["Monday", "1", "1-A", "Hindi", "Sara Khan", ""], ["Monday", "1", "1-B", "English", "Sara Khan", ""]], "Class I");
    const eight = sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "1", "8-B", "Mathematics", "Meena Rao", ""]], "Class VIII");
    expect(refused([one])).toBe(`${TIMETABLE_WORDS.rowsRefused}\nRow 3: The same teacher as row 2, in the same period of the same day.`);
    expect(refused([one, eight])).toBe(
      `${TIMETABLE_WORDS.rowsRefused}\nRow 3 of "Class I": The same teacher as row 2, in the same period of the same day.\nRow 3 of "Class VIII": The same teacher as row 2, in the same period of the same day.`,
    );
  });

  it("takes a subject's name of 60 letters, the longest Rahat keeps, and stops at one of 61", () => {
    const rows = (subject: string) => [sheet([["Monday", "1", "8-A", subject, "Meena Rao", ""], ["Monday", "2", "8-B", subject, "Meena Rao", ""]])];
    const longest = "Environmental studies with the school garden and nature walk";
    expect(longest).toHaveLength(60);
    expect(add(rows(longest)).subjects.map((s) => s.name)).toEqual([longest]);
    expect(refused(rows(`${longest}s`))).toBe(TIMETABLE_WORDS.tooLong(`${longest}s`, 60));
  });
});

describe("the lessons left for the school to set, named and never guessed", () => {
  const english = [["Tuesday", "1", "1-A", "English", "Meena Rao", ""], ["Tuesday", "2", "1-B", "English", "Meena Rao", ""]];

  it("leaves out PE for 1-A and 1-B, which Mr Nair teaches to both together, and puts the rest in", () => {
    const w = add([sheet([["Monday", "1", "1-A", "PE", "Arjun Nair", ""], ["Monday", "1", "1-B", "PE", "Arjun Nair", ""], ["Friday", "2", "1-A", "PE", "Arjun Nair", ""], ["Friday", "2", "1-B", "PE", "Arjun Nair", ""], ...english])]);
    expect(week(w)).toEqual(["Tuesday, Period 1, 1-A: English, Meena Rao", "Tuesday, Period 2, 1-B: English, Meena Rao"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.together(["PE in 1-A and 1-B (4 rows)"])]);
    // PE is not made a subject of Class I from lessons that did not go in.
    expect(w.subjects.map((s) => s.name)).toEqual(["English"]);
  });

  it("leaves out Hindi and Sanskrit, which 8-A has at one time, for the whole of Class VIII", () => {
    const w = add([
      sheet([
        ["Monday", "1", "8-A", "Hindi", "Sara Khan", ""],
        ["Monday", "1", "8-A", "Sanskrit", "Dev Anand", ""],
        ["Tuesday", "1", "8-B", "Hindi", "Sara Khan", ""],
        ["Tuesday", "2", "8-B", "Sanskrit", "Dev Anand", ""],
        ["Tuesday", "2", "1-A", "Hindi", "Sara Khan", ""],
        ["Wednesday", "2", "1-B", "Hindi", "Sara Khan", ""],
      ]),
    ]);
    // Class I learns Hindi as one Section, so its Hindi goes in.
    expect(week(w)).toEqual(["Tuesday, Period 2, 1-A: Hindi, Sara Khan", "Wednesday, Period 2, 1-B: Hindi, Sara Khan"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.atOnce(["Hindi in 8-A and 8-B (2 rows)", "Sanskrit in 8-A and 8-B (2 rows)"])]);
  });

  it("puts Hindi and Sanskrit in where the school has made a teaching group of each", () => {
    const held: TimetableHeld = {
      ...SCHOOL,
      subjects: [{ id: "h", name: "Hindi", archived: false }, { id: "s", name: "Sanskrit", archived: false }],
      classSubjects: [{ classId: "Class VIII", subjectId: "h" }, { classId: "Class VIII", subjectId: "s" }],
      groups: [
        { id: "g-h", label: "Hindi", sectionIds: ["8-A", "8-B"], teacherIds: [], whole: false },
        { id: "g-s", label: "Sanskrit", sectionIds: ["8-A", "8-B"], teacherIds: [], whole: false },
      ],
    };
    const both = ["8-A", "8-B"].flatMap((s) => [["Monday", "1", s, "Hindi", "Sara Khan", ""], ["Monday", "1", s, "Sanskrit", "Dev Anand", ""]]);
    const w = add([sheet(both)], held);
    expect(week(w, held)).toEqual(["Monday, Period 1, 8-A and 8-B: Hindi, Sara Khan", "Monday, Period 1, 8-A and 8-B: Sanskrit, Dev Anand"]);
    expect(told(w)).toEqual([]);
  });

  it("leaves out Computer, which only 8-A has, rather than give it to all of Class VIII", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Computer", "Ravi Verma", ""], ["Monday", "2", "8-A", "English", "Meena Rao", ""], ["Tuesday", "2", "8-B", "English", "Meena Rao", ""]])]);
    expect(week(w)).toEqual(["Monday, Period 2, 8-A: English, Meena Rao", "Tuesday, Period 2, 8-B: English, Meena Rao"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.someSections(["Computer in 8-A (1 row)"])]);
  });

  it("leaves out a subject the school teaches in another way, or has taken off its list", () => {
    const held: TimetableHeld = {
      ...SCHOOL,
      subjects: [{ id: "music", name: "Music", archived: false }, { id: "craft", name: "Craft", archived: true }],
      classSubjects: [{ classId: "Class I", subjectId: "music" }],
    };
    const w = add([sheet([...english, ["Monday", "1", "1-A", "Music", "Dev Anand", ""], ["Monday", "2", "1-B", "Music", "Dev Anand", ""], ["Friday", "1", "1-A", "Craft", "Dev Anand", ""], ["Friday", "2", "1-B", "Craft", "Dev Anand", ""]])], held);
    expect(week(w, held)).toHaveLength(2);
    expect(told(w)).toEqual([TIMETABLE_WORDS.otherWay(["Music in 1-A and 1-B (2 rows)", "Craft in 1-A and 1-B (2 rows)"])]);
  });

  it("names the rows the reading itself left out", () => {
    const w = add([sheet([...english, ["Sunday", "1", "1-A", "English", "Meena Rao", ""], ["Monday", "1", "1-A", "", "Meena Rao", ""]])]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.rowsLeft(['Row 4: "Sunday" is not a day from Monday to Saturday.', "Row 5: Subject is empty."])]);
  });

  it("makes no period, room or subject when no lesson can go in", () => {
    const w = add([sheet([["Monday", "1", "1-A", "PE", "Arjun Nair", "Ground"], ["Monday", "1", "1-B", "PE", "Arjun Nair", "Ground"]])]);
    expect([w.lessons, w.periods, w.rooms, w.subjects, w.classSubjects, w.teaching]).toEqual([[], [], [], [], [], []]);
    expect(told(w)).toHaveLength(1);
  });

  it("takes Science (Lab) as a subject of its own, whether or not the school has Science already", () => {
    const rows = [["Monday", "1", "8-A", "Science", "Meena Rao", ""], ["Monday", "2", "8-B", "Science", "Meena Rao", ""], ["Tuesday", "1", "8-A", "Science (Lab)", "Ravi Verma", ""]];
    const held: TimetableHeld = {
      ...SCHOOL,
      subjects: [{ id: "sci", name: "Science", archived: false }],
      classSubjects: [{ classId: "Class VIII", subjectId: "sci" }],
      groups: ["8-A", "8-B"].map((id) => ({ id: `${id} sci`, label: "Science", sectionIds: [id], teacherIds: [], whole: true })),
    };
    for (const school of [SCHOOL, held]) {
      const w = add([sheet(rows)], school);
      expect(week(w, school)).toEqual(["Monday, Period 1, 8-A: Science, Meena Rao", "Monday, Period 2, 8-B: Science, Meena Rao"]);
      expect(told(w)).toEqual([TIMETABLE_WORDS.someSections(["Science (Lab) in 8-A (1 row)"])]);
    }
  });

  /** Hindi, which the school teaches 8-A and 8-B in one teaching group of its own. */
  const hindi: TimetableHeld = {
    ...SCHOOL,
    subjects: [{ id: "h", name: "Hindi", archived: false }],
    classSubjects: [{ classId: "Class VIII", subjectId: "h" }],
    groups: [{ id: "g-h", label: "Hindi", sectionIds: ["8-A", "8-B"], teacherIds: [], whole: false }],
  };

  it("takes Hindi (8-A, 8-B), as School set-up's template writes it, as the school's Hindi", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Hindi (8-A, 8-B)", "Sara Khan", ""]])], hindi);
    expect(week(w, hindi)).toEqual(["Monday, Period 1, 8-A and 8-B: Hindi, Sara Khan"]);
    expect(w.subjects).toEqual([]);
  });

  it.each([["8-A", "8-B"], ["8-B", "8-A"]])("leaves out Hindi for 8-A and 8-B, one teaching group, when 8-A has English at the same time, with %s first on the sheet", (first, second) => {
    const w = add([sheet([["Monday", "1", first, "Hindi", "Sara Khan", ""], ["Monday", "1", second, "Hindi", "Sara Khan", ""], ["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Friday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Friday", "1", "8-B", "Hindi", "Sara Khan", ""]])], hindi);
    expect(week(w, hindi)).toEqual(["Friday, Period 1, 8-A and 8-B: Hindi, Sara Khan"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.atOnce([`Hindi in ${first} and ${second} (2 rows)`, "English in 8-A (1 row)"])]);
  });
});
