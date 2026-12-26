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

  it("takes a large school's two sheets, each with fewer rows than one file may have and more together", () => {
    const sections = Array.from({ length: 80 }, (_, i) => section(`${Math.floor(i / 8) + 1}-${"ABCDEFGH"[i % 8]}`, `Class ${Math.floor(i / 8) + 1}`));
    const bell = Array.from({ length: 8 }, (_, i) => ({ period: `${i + 1}`, starts: `${String(8 + i).padStart(2, "0")}:00`, ends: `${String(8 + i).padStart(2, "0")}:40` }));
    const held = { ...SCHOOL, sections, teachers: sections.map((s) => teacher(`Teacher of ${s.id}`)) };
    const rowsOf = (some: typeof sections) => some.flatMap((s) => DAYS.slice(1, 6).flatMap((day) => bell.map((b) => [day, b.period, s.id, "English", `Teacher of ${s.id}`, ""])));
    const sheets = [sheet(rowsOf(sections.slice(0, 40)), "Classes 1 to 5"), sheet(rowsOf(sections.slice(40)), "Classes 6 to 10")];
    expect(sheets.map((s) => s.proposal.lessons.length)).toEqual([1600, 1600]);
    expect(add(sheets, held, bell).lessons).toHaveLength(3200);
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

  it("takes the sheet's 1 as Period 1 beside an Activity 1, whether the bell times add both periods or the school has one", () => {
    const sheets = [sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "Activity 1", "8-B", "English", "Meena Rao", ""]])];
    const bell = [BELL[0], { period: "Activity 1", starts: "08:40", ends: "09:20" }];
    const inWeek = ["Monday, Period 1, 8-A: English, Meena Rao", "Monday, Activity 1, 8-B: English, Meena Rao"];
    expect(week(add(sheets, SCHOOL, bell))).toEqual(inWeek);
    const [one, activity] = [{ id: "p1", name: "Period 1", startsAt: "08:00", endsAt: "08:40" }, { id: "a1", name: "Activity 1", startsAt: "08:40", endsAt: "09:20" }];
    for (const periods of [[one], [activity], [one, activity]]) {
      const held = { ...SCHOOL, periods };
      const w = add(sheets, held, bell);
      expect(week(w, held)).toEqual(inWeek);
      expect(w.periods).toHaveLength(2 - periods.length);
    }
    // The same while Activity 1 has no teacher yet.
    const vacant = add([sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "Activity 1", "8-B", "English", "", ""]])], { ...SCHOOL, periods: [activity] }, bell);
    expect(week(vacant)).toEqual(inWeek.slice(0, 1));
    // The school has both, so nobody needs to write when they ring.
    const held = { ...SCHOOL, periods: [one, activity] };
    expect(week(add(sheets, held, []), held)).toEqual(inWeek);
  });

  it("takes the sheet's 1 as the school's Lesson 1, the one period with that number, and as Period 1 where the school has a Lesson 1 too", () => {
    const [lesson, one] = [{ id: "l1", name: "Lesson 1", startsAt: "08:00", endsAt: "08:40" }, { id: "p1", name: "Period 1", startsAt: "08:40", endsAt: "09:20" }];
    for (const [periods, name] of [[[lesson], "Lesson 1"], [[lesson, one], "Period 1"]] as const) {
      const held = { ...SCHOOL, periods };
      expect(week(add([sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""]])], held, []), held)).toEqual([`Monday, ${name}, 8-A: English, Meena Rao`]);
    }
  });

  it("tells the school's P1, the juniors' first period, from its Period 1, and asks when a bare 1 rings", () => {
    const held = { ...SCHOOL, periods: [{ id: "j", name: "P1", startsAt: "08:00:00", endsAt: "08:40:00" }, { id: "s", name: "Period 1", startsAt: "10:00:00", endsAt: "10:40:00" }] };
    const of = (period: string) => [sheet([["Monday", period, "8-A", "English", "Meena Rao", ""]])];
    for (const period of ["P1", "Period 1"]) expect(week(add(of(period), held, []), held)).toEqual([`Monday, ${period}, 8-A: English, Meena Rao`]);
    expect(refused(of("1"), { held, bell: [] })).toBe(TIMETABLE_WORDS.bellNeeded(["1"]));
    for (const bell of [{ period: "1", starts: "08:00", ends: "08:40" }, { period: "P1", starts: "08:00", ends: "08:45" }]) expect(week(add(of("1"), held, [bell]), held)).toEqual(["Monday, P1, 8-A: English, Meena Rao"]);
  });

  it("asks when 1 rings where the sheets write both 1 and Lesson 1, and takes them as one period when 1 rings with Lesson 1", () => {
    const held = { ...SCHOOL, periods: [{ id: "l1", name: "Lesson 1", startsAt: "08:00:00", endsAt: "08:40:00" }] };
    const sheets = [sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "Lesson 1", "8-A", "Hindi", "Sara Khan", ""], ["Tuesday", "1", "8-A", "Maths", "Ravi Verma", ""], ["Tuesday", "Lesson 1", "8-B", "Maths", "Dev Anand", ""]])];
    expect(refused(sheets, { held, bell: [] })).toBe(TIMETABLE_WORDS.bellNeeded(["1"]));
    const w = add(sheets, held, [{ period: "1", starts: "08:00", ends: "08:40" }]);
    expect(week(w, held)).toEqual(["Tuesday, Lesson 1, 8-A: Maths, Ravi Verma", "Tuesday, Lesson 1, 8-B: Maths, Dev Anand"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.atOnce(["English in 8-A (1 row)", "Hindi in 8-A (1 row)"])]);
    // A 1 that only begins or ends with Lesson 1 is another period, and two cannot ring at once.
    expect(refused(sheets, { held, bell: [{ period: "1", starts: "08:00", ends: "08:30" }] })).toBe(TIMETABLE_WORDS.bellOverlaps("1", "Lesson 1"));
    expect(refused(sheets, { held, bell: [{ period: "1", starts: "08:10", ends: "08:40" }] })).toBe(TIMETABLE_WORDS.bellOverlaps("1", "Lesson 1"));
  });

  /** A period as the school keeps it, 40 minutes long. */
  const at = (name: string, startsAt: string) => ({ id: name, name, startsAt: `${startsAt}:00`, endsAt: `${startsAt.slice(0, 3)}40:00` });
  const ring = (period: string, starts: string) => ({ period, starts, ends: `${starts.slice(0, 3)}40` });
  const english = (period: string, inSection: string) => ["Monday", period, inSection, "English", inSection === "8-A" ? "Meena Rao" : "Sara Khan", ""];

  it.each([
    ["Lesson 1 and Activity 1, and the sheet has Lesson 1 too", ["Lesson 1", "Activity 1"], ["1", "Lesson 1"]],
    ["Lesson 1 and Activity 1", ["Lesson 1", "Activity 1"], ["1"]],
    ["P1, Period 1 and Lesson 1", ["P1", "Period 1", "Lesson 1"], ["1"]],
  ])("never picks one for the sheet's 1 by itself where the school has %s", (_, names, onSheet) => {
    const starts = ["08:00", "09:00", "10:00"];
    const held = { ...SCHOOL, periods: names.map((name, i) => at(name, starts[i]!)) };
    const sheets = [sheet(onSheet.map((period, i) => english(period, ["8-A", "8-B"][i]!)))];
    const asWritten = onSheet.slice(1).map((period) => `Monday, ${period}, 8-B: English, Sara Khan`);
    expect(refused(sheets, { held, bell: [] })).toBe(TIMETABLE_WORDS.bellNeeded(["1"]));
    // The bell times say which it is: one the school has then, or one it does not have yet.
    for (const [i, name] of names.entries()) expect(week(add(sheets, held, [ring("1", starts[i]!)]), held)).toEqual([`Monday, ${name}, 8-A: English, Meena Rao`, ...asWritten]);
    const w = add(sheets, held, [ring("1", "14:00")]);
    expect(week(w, held)).toEqual(["Monday, 1, 8-A: English, Meena Rao", ...asWritten]);
    expect(w.periods.map((p) => `${p.name} ${p.startsAt}`)).toEqual(["1 14:00"]);
  });

  it("takes 1 as the school's Lesson 1, which rings then, and not as its Period 1, which rings two hours later", () => {
    const held = { ...SCHOOL, periods: [at("Lesson 1", "08:00"), at("Period 1", "10:00")] };
    expect(week(add([sheet([english("1", "8-A")])], held, [ring("1", "08:00")]), held)).toEqual(["Monday, Lesson 1, 8-A: English, Meena Rao"]);
  });

  it("does not take 1 and Lesson 1 as one period when the bell times ring them apart, whatever the school's own times", () => {
    const sheets = [sheet([english("1", "8-A"), english("Lesson 1", "8-B")])];
    const bell = [ring("1", "08:00"), ring("Lesson 1", "09:00")];
    expect(refused(sheets, { held: { ...SCHOOL, periods: [at("Lesson 1", "08:00")] }, bell })).toBe(TIMETABLE_WORDS.bellOverlaps("1", "Lesson 1"));
    const both = { ...SCHOOL, periods: [at("Lesson 1", "08:00"), at("Period 1", "09:00")] };
    const w = add(sheets, both, bell);
    expect(week(w, both)).toEqual(["Monday, Period 1, 8-A: English, Meena Rao", "Monday, Lesson 1, 8-B: English, Sara Khan"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.otherTimes("Period 1", "09:00 to 09:40", "08:00 to 08:40"), TIMETABLE_WORDS.otherTimes("Lesson 1", "08:00 to 08:40", "09:00 to 09:40")]);
  });

  it("takes 1 and Lesson 1 as one period when the bell times ring them together, and says once that the school's Lesson 1 rings later", () => {
    const held = { ...SCHOOL, periods: [at("Lesson 1", "09:00")] };
    const w = add([sheet([english("1", "8-A"), english("Lesson 1", "8-B")])], held, [ring("1", "08:00"), ring("Lesson 1", "08:00")]);
    expect(week(w, held)).toEqual(["Monday, Lesson 1, 8-A: English, Meena Rao", "Monday, Lesson 1, 8-B: English, Sara Khan"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.otherTimes("Lesson 1", "09:00 to 09:40", "08:00 to 08:40")]);
  });

  it("keeps the juniors' sheet in the school's P1 and the seniors' in its Period 1, whichever sheet comes first", () => {
    const held = { ...SCHOOL, periods: [at("P1", "08:00"), at("Period 1", "10:00")] };
    const juniors = sheet([["Monday", "P1", "1-A", "English", "Meena Rao", ""]], "Class I");
    const seniors = sheet([["Monday", "Period 1", "8-A", "English", "Sara Khan", ""]], "Class VIII");
    const inWeek = ["Monday, P1, 1-A: English, Meena Rao", "Monday, Period 1, 8-A: English, Sara Khan"];
    for (const sheets of [[juniors, seniors], [seniors, juniors]]) expect(week(add(sheets, held, []), held).sort()).toEqual(inWeek);
    // One bell time of the two is P1's, so the note is on Period 1, which keeps the school's.
    for (const sheets of [[juniors, seniors], [seniors, juniors]]) {
      expect(told(add(sheets, held, [ring("P1", "08:00")]))).toEqual([TIMETABLE_WORDS.otherTimes("Period 1", "10:00 to 10:40", "08:00 to 08:40")]);
    }
    // A third sheet's bare 1 could be either.
    const bare = sheet([["Monday", "1", "8-B", "English", "Dev Anand", ""]], "8-B");
    for (const sheets of [[juniors, seniors, bare], [bare, seniors, juniors]]) expect(refused(sheets, { held, bell: [] })).toBe(TIMETABLE_WORDS.bellNeeded(["1"]));
  });

  it("adds one period where two sheets write it as 1 and as P1 and the school has neither", () => {
    const sheets = [sheet([english("1", "8-A")], "8-A"), sheet([english("P1", "8-B")], "8-B")];
    expect(refused(sheets, { bell: [] })).toBe(TIMETABLE_WORDS.bellNeeded(["P1"]));
    const w = add(sheets);
    expect(w.periods.map((p) => p.name)).toEqual(["Period 1"]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: English, Meena Rao", "Monday, Period 1, 8-B: English, Sara Khan"]);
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

  const VACANT = "";

  it("puts Mrs Rao's Science for 8-A in while 8-B's Science has no teacher yet, and names 8-B's row", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Science", "Meena Rao", ""], ["Monday", "2", "8-B", "Science", VACANT, ""], ["Tuesday", "1", "8-B", "Science", VACANT, ""]])]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: Science, Meena Rao"]);
    expect(w.teaching.map((t) => t.staffId)).toEqual(["Meena Rao"]);
    // 8-B is on the timetable, so it is not named among the Sections with no lessons.
    expect(w.notes).toEqual([TIMETABLE_WORDS.noLessons(["1-A", "1-B"]), TIMETABLE_WORDS.rowsLeft(["Rows 3 and 4: Teacher is empty."])]);
  });

  it("puts Mrs Rao's Science for 8-A in while the day of 8-B's Science cannot be read", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Science", "Meena Rao", ""], ["Mnday", "2", "8-B", "Science", "Ravi Verma", ""]])]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: Science, Meena Rao"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.rowsLeft(['Row 3: "Mnday" is not a day from Monday to Saturday.'])]);
  });

  it("leaves out Hindi, which 8-A has at one time as Sanskrit, while Sanskrit has no teacher yet", () => {
    const rows = ["8-A", "8-B"].flatMap((s, i) => [["Monday", `${i + 1}`, s, "Hindi", "Sara Khan", ""], ["Monday", `${i + 1}`, s, "Sanskrit", VACANT, ""]]);
    const w = add([sheet([...rows, ...english])]);
    expect(week(w)).toHaveLength(2);
    expect(w.subjects.map((s) => s.name)).toEqual(["English"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.atOnce(["Hindi in 8-A and 8-B (2 rows)"]), TIMETABLE_WORDS.rowsLeft(["Rows 3 and 5: Teacher is empty."])]);
  });

  it("puts Hindi in where the school has a teaching group of it and of Sanskrit, which has no teacher yet", () => {
    const held: TimetableHeld = {
      ...SCHOOL,
      subjects: [{ id: "h", name: "Hindi", archived: false }, { id: "s", name: "Sanskrit", archived: false }],
      classSubjects: [{ classId: "Class VIII", subjectId: "h" }, { classId: "Class VIII", subjectId: "s" }],
      groups: [
        { id: "g-h", label: "Hindi", sectionIds: ["8-A", "8-B"], teacherIds: [], whole: false },
        { id: "g-s", label: "Sanskrit", sectionIds: ["8-A", "8-B"], teacherIds: [], whole: false },
      ],
    };
    // Hindi's group is all it needs: the same where the school has still to make Sanskrit's, and where 8-A has its own English.
    const ofEnglish = { id: "g-e", label: "English", sectionIds: ["8-A"], teacherIds: [], whole: true };
    for (const groups of [held.groups, held.groups.slice(0, 1), [...held.groups, ofEnglish]]) {
      const school = { ...held, groups };
      const w = add([sheet(["8-A", "8-B"].flatMap((s) => [["Monday", "1", s, "Hindi", "Sara Khan", ""], ["Monday", "1", s, "Sanskrit", VACANT, ""]]))], school);
      expect(week(w, school)).toEqual(["Monday, Period 1, 8-A and 8-B: Hindi, Sara Khan"]);
    }
  });

  it("leaves out Hindi while Mr Anand has a row for 8-A at the same time that does not say its subject", () => {
    const hindi = [["Monday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "2", "8-B", "Hindi", "Sara Khan", ""]];
    const w = add([sheet([...hindi, ["Monday", "1", "8-A", "", "Dev Anand", ""], ...english])]);
    expect(week(w)).toHaveLength(2);
    expect(told(w)).toEqual([TIMETABLE_WORDS.noSubject(["Hindi in 8-A and 8-B (2 rows)"]), TIMETABLE_WORDS.rowsLeft(["Row 4: Subject is empty."])]);
    // A row with neither subject nor teacher, such as a printed sheet's empty line, holds nothing back.
    expect(week(add([sheet([...hindi, ["Monday", "1", "8-A", "", "", ""]])]))).toHaveLength(2);
  });

  it("puts Mrs Rao's English for 8-A in where no row of 8-B says its subject, and names 8-B among the Sections with no lessons", () => {
    const w = add([sheet([["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "2", "8-B", "", "Dev Anand", ""]])]);
    expect(week(w)).toEqual(["Monday, Period 1, 8-A: English, Meena Rao"]);
    expect(w.notes).toEqual([TIMETABLE_WORDS.noLessons(["8-B", "1-A", "1-B"]), TIMETABLE_WORDS.rowsLeft(["Row 3: Subject is empty."])]);
  });

  it("counts a row with no teacher when two sheets give the same Section, and when a bell time names its period", () => {
    const rows = [["Monday", "1", "8-A", "English", "Meena Rao", ""], ["Monday", "2", "8-A", "Science", VACANT, ""]];
    expect(refused([sheet(rows.slice(0, 1), "Old"), sheet([...english, rows[1]!], "New")])).toBe(TIMETABLE_WORDS.sameSection("8-A", "Old", "New"));
    expect(week(add([sheet(rows)], SCHOOL, BELL))).toEqual(["Monday, Period 1, 8-A: English, Meena Rao"]);
  });

  it("stops at a reading kept before the rows it left out were, and asks for the sheet to be read again", () => {
    const before = sheet([["Monday", "1", "8-A", "Science", "Meena Rao", ""], ["Monday", "2", "8-B", "Science", VACANT, ""]]);
    delete before.proposal.leftOut;
    expect(refused([before])).toBe(TIMETABLE_WORDS.readBefore("Timetable 2026-27"));
    // One that left out nothing, or only a second copy of a row, is still good.
    const science = ["Monday", "1", "8-A", "Science", "Meena Rao", ""];
    for (const rows of [[science], [science, science]]) {
      const good = sheet(rows);
      delete good.proposal.leftOut;
      expect(week(add([good]))).toHaveLength(1);
    }
  });

  it.each(["1-A", "1-B"])("leaves out all of PE for 1-A and 1-B together where Mr Anand helps Mr Nair with %s", (helped) => {
    const w = add([sheet([["Monday", "1", "1-A", "PE", "Arjun Nair", ""], ["Monday", "1", "1-B", "PE", "Arjun Nair", ""], ["Monday", "1", helped, "PE", "Dev Anand", ""], ...english])]);
    expect(week(w)).toHaveLength(2);
    expect(w.teaching.map((t) => t.staffId)).toEqual(["Meena Rao", "Meena Rao"]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.together(["PE in 1-A and 1-B (3 rows)"])]);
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

  it("leaves out both teachers of the school's Hindi for 8-A and 8-B when 8-B has English at the same time", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-A", "Hindi", "Dev Anand", ""], ["Monday", "1", "8-B", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-B", "English", "Meena Rao", ""]])], hindi);
    expect(w.lessons).toEqual([]);
    expect(told(w)).toEqual([TIMETABLE_WORDS.atOnce(["Hindi in 8-A and 8-B (3 rows)", "English in 8-B (1 row)"])]);
  });

  it("leaves out the school's Hindi for 8-A and 8-B when 8-B has English at the same time and its Hindi row has no teacher", () => {
    const w = add([sheet([["Monday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-B", "Hindi", VACANT, ""], ["Monday", "1", "8-B", "English", "Meena Rao", ""]])], hindi);
    expect(w.lessons).toEqual([]);
  });

  /** The same school with English of 8-A's own, for the whole of it. */
  const withEnglish: TimetableHeld = {
    ...hindi,
    subjects: [...hindi.subjects, { id: "e", name: "English", archived: false }],
    classSubjects: [...hindi.classSubjects, { classId: "Class VIII", subjectId: "e" }],
    groups: [...hindi.groups, { id: "g-e", label: "English", sectionIds: ["8-A"], teacherIds: [], whole: true }],
  };

  it.each(["Meena Rao", VACANT])("leaves out the school's Hindi for 8-A and 8-B where 8-A has its own English at the same time, with %j as its teacher", (teacherOfEnglish) => {
    const w = add([sheet([["Monday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-B", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-A", "English", teacherOfEnglish, ""]])], withEnglish);
    expect(w.lessons).toEqual([]);
    expect(told(w)[0]).toContain("Hindi in 8-A and 8-B (2 rows)");
  });

  it.each([["1", "Lesson 1"], ["Lesson 1", "1"]])("leaves that Hindi out where its rows write the period as %s and the row of 8-A's own English, with no teacher yet, as %s", (ofHindi, ofEnglish) => {
    const held = { ...withEnglish, periods: [{ id: "l1", name: "Lesson 1", startsAt: "08:00:00", endsAt: "08:40:00" }] };
    const bell = [{ period: "1", starts: "08:00", ends: "08:40" }];
    const rows = (teacherOfEnglish: string) => [sheet([["Monday", ofHindi, "8-A", "Hindi", "Sara Khan", ""], ["Monday", ofHindi, "8-B", "Hindi", "Sara Khan", ""], ["Monday", ofEnglish, "8-A", "English", teacherOfEnglish, ""]])];
    for (const teacherOfEnglish of ["Meena Rao", VACANT]) {
      const w = add(rows(teacherOfEnglish), held, bell);
      expect(w.lessons).toEqual([]);
      expect(told(w)[0]).toContain("Hindi in 8-A and 8-B (2 rows)");
    }
  });

  it("leaves that Hindi out where the sheet writes the school's P1 as 1 on the row of 8-A's own English, with no teacher yet", () => {
    const held = { ...withEnglish, periods: [{ id: "j", name: "P1", startsAt: "08:00:00", endsAt: "08:40:00" }, { id: "s", name: "Period 1", startsAt: "10:00:00", endsAt: "10:40:00" }] };
    const w = add([sheet([["Monday", "P1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "P1", "8-B", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-A", "English", VACANT, ""]])], held, []);
    expect(w.lessons).toEqual([]);
  });

  it("leaves that Hindi out where 8-A's sheet writes the period as P1, its rows with no teacher yet, and 8-B's sheet as 1", () => {
    const eightA = sheet([["Monday", "P1", "8-A", "Hindi", VACANT, ""], ["Monday", "P1", "8-A", "English", VACANT, ""]], "8-A");
    const eightB = sheet([["Monday", "1", "8-B", "Hindi", "Sara Khan", ""]], "8-B");
    // The school has no period yet, so both are the one the bell times add.
    expect(add([eightA, eightB], withEnglish).lessons).toEqual([]);
  });

  it("puts that Hindi in where 8-A's own English, with no teacher yet, is in a period the school does not have, and asks for no bell time of it", () => {
    const held = { ...withEnglish, periods: [{ id: "p1", name: "Period 1", startsAt: "08:00:00", endsAt: "08:40:00" }] };
    const w = add([sheet([["Monday", "1", "8-A", "Hindi", "Sara Khan", ""], ["Monday", "1", "8-B", "Hindi", "Sara Khan", ""], ["Monday", "2", "8-A", "English", VACANT, ""]])], held, []);
    expect(week(w, held)).toEqual(["Monday, Period 1, 8-A and 8-B: Hindi, Sara Khan"]);
    expect(w.periods).toEqual([]);
  });
});
