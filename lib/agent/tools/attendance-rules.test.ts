// Tests the staff's Rahat bar read of the attendance rules: one child (and a leave being thought of), one Section, the whole school.
import { describe, expect, it, vi } from "vitest";
import type { ChildWithPlace } from "@/app/[school]/students/read";
import type { SectionRules } from "@/app/[school]/your-class/attendance-rules-read";
import { schoolRules, type SchoolRules } from "@/lib/attendance-rules/school";
import { sectionRules, type LeaveRow, type SectionRuleRow, type WarningRow } from "@/lib/attendance-rules/section";
import type { DatedCalendar } from "@/lib/calendar/days";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { attendanceRuleTools, leaveDaysOf, REAL_RULE_READS, RULE_TOOL_WORDS as T, type RuleReads } from "./attendance-rules";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool } from "./shape";

vi.mock("server-only", () => ({}));

// Monday 23 November 2026, not marked yet. With no calendar, Monday to Saturday are school days: 35 from today to 1 January 2027.
const TODAY = "2026-11-23";
const SECTIONS = [
  { id: "s10a", label: "10-A" },
  { id: "s10b", label: "10-B" },
  { id: "s4a", label: "4-A" },
];

const rows: SectionRuleRow[] = [
  { id: "r-board", set_by: "board", min_percent: 75, counted_until: "2027-01-01", close_days: 10, source: "CBSE circular of 4 August 2025" },
  { id: "r-school", set_by: "school", min_percent: 80, counted_until: "2027-01-01", close_days: 5, source: null },
];
const count = (student_id: string, present: number, absent: number, medical_leave = 0) => ({ student_id, present, absent, approved_leave: 0, medical_leave });
const COUNTS = [
  count("aarav", 70, 25, 5), // 70%: under 75%, can still reach it.
  count("kabir", 75, 25), // 75%: meets the Board's 75% with 8 to spare (close, at 10), under the school's 80%.
  count("diya", 95, 5), // meets both.
  count("meera", 3, 0), // 3 days marked: too early to say.
];
const CHILDREN = [
  { studentId: "aarav", name: "Aarav Test" },
  { studentId: "kabir", name: "Kabir Test" },
  { studentId: "diya", name: "Diya Test" },
  { studentId: "meera", name: "Meera Test" },
];
const open = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;

function section10a(leaves: LeaveRow[] = [], warnings: WarningRow[] = [], counts = COUNTS): SectionRules {
  return {
    label: "10-A",
    className: "Class 10",
    classLevelId: "c10",
    boardExam: true,
    rules: sectionRules({
      className: "Class 10",
      sessionStarts: "2026-04-01",
      sessionEnds: "2027-03-31",
      rules: rows,
      counts: new Map(rows.map((r) => [r.id, counts])),
      children: CHILDREN,
      open,
      markedToday: new Set(),
      leaves,
      warnings,
      today: TODAY,
    }),
  };
}

function school(): SchoolRules {
  return schoolRules({
    sessionStarts: "2026-04-01",
    sessionEnds: "2027-03-31",
    classes: [{ id: "c10", name: "Class 10", sortOrder: 10, boardExam: true }],
    sections: [{ id: "s10a", classLevelId: "c10", label: "10-A" }],
    sectionsPerClass: new Map([["c10", 2]]),
    rules: [{ ...rows[0]!, class_level_id: "c10" }],
    counts: new Map([["r-board", COUNTS.map((c) => ({ ...c, section_id: "s10a" }))]]),
    names: new Map(CHILDREN.map((c) => [c.studentId, c.name])),
    open: (_klass, day) => open(day),
    markedToday: new Set(),
    placedToday: new Set(),
    leaves: [],
    warnings: [],
    today: TODAY,
  });
}

const found = (id: string, name: string, admissionNo: string | null, place: ChildWithPlace["place"]): ChildWithPlace => ({ id, name, admissionNo, place });
const REGISTER = [
  found("aarav", "Aarav Test", "A-101", { kind: "in", label: "10-A" }),
  found("aarav-shah", "Aarav Shah", null, { kind: "in", label: "10-B" }),
  found("kabir", "Kabir Test", "A-102", { kind: "in", label: "10-A" }),
  found("meera", "Meera Test", "A-104", { kind: "in", label: "10-A" }),
  found("riya", "Riya Left", "A-105", { kind: "withdrawn", label: "10-A", on: "2026-10-31" }),
];

function reads(over: Partial<RuleReads> = {}): RuleReads {
  return {
    access: vi.fn(async () => new Set(["s10a"])),
    calendars: vi.fn(async () => [] as DatedCalendar[]),
    findChildren: vi.fn(async (_ctx, asked: string) => ({ children: REGISTER.filter((c) => c.name.toLowerCase().includes(asked.toLowerCase())), more: false })),
    section: vi.fn(async (_ctx, sectionId: string) =>
      sectionId === "s10a" ? section10a() : sectionId === "s4a" ? { label: "4-A", className: "Class 4", classLevelId: "c4", boardExam: false, rules: [] } : null,
    ),
    school: vi.fn(async () => school()),
    // The Class teacher of 10-A reads her children's leaves and warnings.
    evidence: vi.fn(async () => ({ leavesAll: true, warningsAll: true, children: new Set<string>() })),
    leaveContext: vi.fn(async () => ({ markedToday: false, told: [] })),
    ...over,
  };
}

const context = (): StaffToolContext =>
  ({ db: {}, userId: "u", schoolId: "s", slug: "dev-school", today: TODAY, who: { admin: false, codes: [] }, sections: async () => SECTIONS }) as unknown as StaffToolContext;
const tool = (r: RuleReads = reads()): AnyRahatTool => attendanceRuleTools(context(), r)[0]!;
const ask = (input: Partial<{ section: string | null; child: string | null; from: string | null; to: string | null }>, r: RuleReads = reads()) => {
  const t = tool(r);
  return t.run(t.input.parse({ section: null, child: null, from: null, to: null, ...input }), undefined);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const out = (o: { output: unknown }) => o.output as any;

describe("attendance_rules for one child", () => {
  it("says where the child stands under each rule of the Class, the Board's first, with the days of each kind and the warnings given", async () => {
    const answer = out(await ask({ child: "Kabir" }));
    expect(answer.child).toBe("Kabir Test");
    expect(answer.section).toBe("10-A");
    expect(answer.rules).toEqual([
      {
        rule: "The Board's rule: at least 75%, counted up to 1 January 2027.",
        source: "CBSE circular of 4 August 2025",
        whereTheyStand: "Close",
        standing: "75.0%, can miss 8 more school days",
        daysMarked: 100,
        inSchool: 75,
        absent: 25,
        daysAway: 25,
        leaveNotMedical: 0,
        medicalLeave: 0,
        canStillMiss: 8,
        familyWarned: "Not warned yet",
      },
      {
        rule: "The school's own rule: at least 80%, counted up to 1 January 2027.",
        whereTheyStand: "Below",
        standing: "75.0%, can still reach it by missing no more than 2 of 35 school days left",
        daysMarked: 100,
        inSchool: 75,
        absent: 25,
        daysAway: 25,
        leaveNotMedical: 0,
        medicalLeave: 0,
        canStillMiss: 2,
        familyWarned: "Not warned yet",
      },
    ]);
    expect(answer.note).toBe(T.every);
  });

  it("names the warning the family was given, on India's day", async () => {
    const r = reads({ section: vi.fn(async () => section10a([], [{ rule_id: "r-board", student_id: "aarav", band: "below", sent_at: "2026-11-20T05:00:00Z" }])) });
    const answer = out(await ask({ child: "Aarav", section: "10-A" }, r));
    expect(answer.rules[0].familyWarned).toBe("Family warned on 20 November 2026, below the line");
    expect(answer.rules[0].medicalLeave).toBe(5);
    // The medical days are apart from the leave, and the days away add up to the days not in school.
    const days = answer.rules[0];
    expect(days.daysAway).toBe(days.absent + days.leaveNotMedical + days.medicalLeave);
    expect(days.daysAway).toBe(days.daysMarked - days.inSchool);
    expect(answer.rules[1].familyWarned).toBe("Not warned yet");
  });

  it("says when the family was warned before the rule changed, so the Class teacher knows why she is asked again (audit F-050)", async () => {
    const before = { rule_id: "r-board", student_id: "aarav", band: "below", sent_at: "2026-11-20T05:00:00Z", before_change: true };
    const r = reads({ section: vi.fn(async () => section10a([], [before])) });
    const answer = out(await ask({ child: "Aarav", section: "10-A" }, r));
    expect(answer.rules[0].familyWarned).toBe("Family warned on 20 November 2026, before the rule changed");
  });

  it("asks which child when two share the name, among the ones whose register the person reads, and takes the one in the Section named", async () => {
    const all = reads({ access: vi.fn(async () => "all" as const) });
    const which = await ask({ child: "Aarav" }, all);
    expect(which.line).toBe("Several children match");
    expect(out(which).children).toEqual(["Aarav Test (A-101), 10-A", "Aarav Shah, 10-B"]);
    expect(out(await ask({ child: "Aarav", section: "10-A" }, all)).child).toBe("Aarav Test");
    // Reading only 10-A, the Aarav of 10-B is no help: the answer is about the one in 10-A.
    expect(out(await ask({ child: "Aarav" })).child).toBe("Aarav Test");
    expect((await ask({ child: "Aarav", section: "9-Z" })).line).toBe("No such Section");
    expect((await ask({ child: "Zoya" })).line).toBe("No such child");
  });

  it("refuses a child in a Section whose register the person doesn't read, and says a child in no Section is counted by no rule", async () => {
    const shah = await ask({ child: "Aarav Shah" });
    expect(out(shah)).toEqual({ notAllowed: "This person does not see 10-B's attendance." });
    const left = await ask({ child: "Riya" });
    expect(out(left).notCounted).toBe(T.notPlaced("Riya Left", "withdrawn from 10-A on 2026-10-31"));
  });

  it("says a child who can no longer reach the line can't, never that they can miss no days and still meet it", async () => {
    const short = [count("aarav", 40, 60), ...COUNTS.slice(1)];
    const answer = out(await ask({ child: "Aarav", section: "10-A" }, reads({ section: vi.fn(async () => section10a([], [], short)) })));
    expect(answer.rules[0].standing).toBe("40.0%, can no longer reach it");
    expect(answer.rules[0].cannotReachIt).toBe(true);
    expect(answer.rules[0].canStillMiss).toBeUndefined();
  });

  it("says when the child's Class has no rule this year", async () => {
    const r = reads({ access: vi.fn(async () => "all" as const), findChildren: vi.fn(async () => ({ children: [found("ravi", "Ravi Test", null, { kind: "in", label: "4-A" })], more: false })) });
    expect(out(await ask({ child: "Ravi" }, r))).toEqual({ child: "Ravi Test", section: "4-A", noRule: "Class 4 has no attendance rule this school year." });
  });
});

describe("attendance_rules when more children match than the search hands back", () => {
  // The search hands back the first 50 children in name order and says there were more.
  const cut = (children: ChildWithPlace[]) => reads({ findChildren: vi.fn(async () => ({ children, more: true })) });

  it("asks for the full name or admission number rather than saying no such child, or answering the one child it saw", async () => {
    expect(out(await ask({ child: "Raj", section: "10-A" }, cut([found("raj-b", "Raj Bose", null, { kind: "in", label: "10-B" })])))).toEqual({ askWhich: T.tooMany("Raj") });
    expect(out(await ask({ child: "Raj" }, cut([found("aarav", "Aarav Raj", null, { kind: "in", label: "10-A" })])))).toEqual({ askWhich: T.tooMany("Raj") });
    expect(out(await ask({ child: "Raj" }, cut([])))).toEqual({ askWhich: T.tooMany("Raj") });
  });

  it("answers a child named by admission number, which names one child", async () => {
    const answer = out(await ask({ child: "A-101" }, cut([REGISTER[0]!])));
    expect(answer.child).toBe("Aarav Test");
  });
});

describe("attendance_rules for someone who reads the register but not the family's leave or the warnings", () => {
  // A subject teacher reads every Section's register; the leaves and warnings only a child's Class teacher, the principal and the admin.
  const NONE = { leavesAll: false, warningsAll: false, children: new Set<string>() };
  const warned: WarningRow[] = [{ rule_id: "r-board", student_id: "aarav", band: "below", sent_at: "2026-11-20T06:00:00Z" }];

  it("says whether the family was warned and the leave they told are not shown, never that they were not warned or told nothing", async () => {
    // What she reads: no warning and no leave come back, though the school holds both.
    const r = reads({ evidence: vi.fn(async () => NONE) });
    const answer = out(await ask({ child: "Aarav", section: "10-A", from: "2026-11-30", to: "2026-12-02" }, r));
    expect(answer.rules[0].familyWarned).toBe(T.warningsHidden);
    expect(answer.rules[0].leaveTold).toBe(T.leavesHidden);
    expect(answer.rules[0].leaveAlreadyToldSchoolDays).toBeUndefined();
    expect(answer.thisLeave.leaveTold).toBe(T.leaveWeighHidden);
    expect(r.evidence).toHaveBeenCalledWith(expect.anything(), ["aarav"]);
  });

  it("says the warning and the leave for the Class teacher, who reads them", async () => {
    const answer = out(await ask({ child: "Aarav", section: "10-A" }, reads({ section: vi.fn(async () => section10a([], warned)) })));
    expect(answer.rules[0].familyWarned).toBe("Family warned on 20 November 2026, below the line");
    expect(answer.rules[0].leaveTold).toBeUndefined();
  });

  it("marks each child named in a Section's answer, and in the school's, whose leave or warnings the person doesn't read", async () => {
    // The office reads every child's leave and no warning; Aarav's leave is read, Kabir's warnings too.
    const r = reads({ evidence: vi.fn(async () => ({ leavesAll: true, warningsAll: false, children: new Set(["kabir"]) })) });
    const [board] = out(await ask({ section: "10-A" }, r)).rules;
    expect(board.belowTheLine[0].familyWarned).toBe(T.warningsHidden);
    expect(board.belowTheLine[0].leaveTold).toBeUndefined();
    expect(board.closeToIt[0].familyWarned).toBe("Not warned yet");
    // Asked only about the children it names, under the line or close to it, never every child it counts.
    expect(r.evidence).toHaveBeenCalledWith(expect.anything(), ["aarav", "kabir"]);

    const rule = out(await ask({}, reads({ evidence: vi.fn(async () => ({ leavesAll: false, warningsAll: false, children: new Set(["kabir"]) })) }))).classes[0].rules[0];
    expect(rule.belowTheLine[0].leaveTold).toBe(T.leavesHidden);
    expect(rule.closeToIt[0].leaveTold).toBeUndefined();
  });
});

describe("attendance_rules with a leave being thought of", () => {
  it("says what the leave's school days would do under each rule, as the family's leave form says it", async () => {
    const answer = out(await ask({ child: "Kabir", from: "2026-11-30", to: "2026-12-02" }));
    expect(answer.thisLeave).toEqual({
      days: "30 November 2026 to 2 December 2026",
      schoolDaysStillToCome: 3,
      whatItDoes: [
        "This leave is 3 school days counted under the Board's rule: Kabir could then miss 5 more school days up to 1 January 2027 and still meet it.",
        "This leave is 3 school days counted under the school's own rule: it would leave Kabir unable to reach 80% by 1 January 2027.",
      ],
      note: T.leaveOnly,
    });
  });

  it("doesn't count again a day a leave already told covers", async () => {
    const told = [{ student_id: "aarav", starts_on: "2026-12-01", ends_on: "2026-12-01", withdrawn_at: null }];
    const r = reads({
      section: vi.fn(async () => section10a(told)),
      leaveContext: vi.fn(async () => ({ markedToday: false, told: [{ startsOn: "2026-12-01", endsOn: "2026-12-01" }] })),
    });
    const answer = out(await ask({ child: "Aarav", section: "10-A", from: "2026-11-30", to: "2026-12-02" }, r));
    // Aarav could miss 3 of the 35; the told day leaves 2, and the leave's other 2 days take them.
    expect(answer.rules[0].canStillMiss).toBe(2);
    expect(answer.thisLeave.schoolDaysStillToCome).toBe(2);
    expect(answer.thisLeave.whatItDoes[0]).toBe(
      "This leave is 2 school days counted under the Board's rule: Aarav could then miss no more school days up to 1 January 2027 and still meet it.",
    );
  });

  it("says a leave of no school day still to come changes nothing, and gives no verdict while too few days are marked", async () => {
    expect(out(await ask({ child: "Kabir", from: "2026-11-29", to: "2026-11-29" })).thisLeave.whatItDoes).toEqual([T.leaveNoDays("Kabir")]);
    expect(out(await ask({ child: "Meera", from: "2026-11-30", to: "2026-11-30" })).thisLeave.whatItDoes).toEqual([T.leaveNoVerdict]);
  });

  it("says a leave after the last day the rules count up to doesn't count under them", async () => {
    const answer = out(await ask({ child: "Kabir", from: "2027-01-04", to: "2027-01-06" }));
    expect(answer.thisLeave.schoolDaysStillToCome).toBe(3);
    expect(answer.thisLeave.whatItDoes).toEqual([T.leaveAfter("1 January 2027")]);
  });

  it("asks for a whole leave, the right way round, not too long, not over, and for a child", async () => {
    expect((await ask({ from: "2026-11-30", to: "2026-12-02" })).line).toBe("No child for the leave");
    expect((await ask({ child: "Kabir", from: "2026-11-30" })).line).toBe("Half a leave");
    expect((await ask({ child: "Kabir", from: "2026-12-02", to: "2026-11-30" })).line).toBe("Days the wrong way round");
    expect((await ask({ child: "Kabir", from: "2026-11-30", to: "2027-02-28" })).line).toBe("Too long a leave");
    expect((await ask({ child: "Kabir", from: "2026-11-02", to: "2026-11-20" })).line).toBe("A leave already over");
  });
});

describe("attendance_rules for one Section", () => {
  it("names the children under the line and close to it under each rule, counts those who meet it, and lists those too early to say", async () => {
    const answer = out(await ask({ section: "10-A" }));
    expect(answer.section).toBe("10-A");
    const [board, own] = answer.rules;
    expect(board.summary).toBe("1 below the line, 1 close to it, 1 meet it, 1 with too few days marked to say.");
    expect(board.belowTheLine.map((c: { name: string; standing: string }) => [c.name, c.standing])).toEqual([
      ["Aarav Test", "70.0%, can still reach it by missing no more than 3 of 35 school days left"],
    ]);
    expect(board.closeToIt.map((c: { name: string }) => c.name)).toEqual(["Kabir Test"]);
    expect(board.meetIt).toBe(1);
    expect(board.tooFewDaysToSay).toEqual(["Meera Test"]);
    // Said outright, so the bar never counts the names itself (#998).
    expect([board.childrenCounted, board.verdicts]).toEqual([4, "1 of the 4 children counted has too few days marked for a verdict yet."]);
    expect(own.belowTheLine.map((c: { name: string }) => c.name)).toEqual(["Aarav Test", "Kabir Test"]);
  });

  it("refuses a Section whose register the person doesn't read, and says when its Class has no rule", async () => {
    expect(out(await ask({ section: "10-B" }))).toEqual({ notAllowed: "This person does not see 10-B's attendance." });
    expect(out(await ask({ section: "4-A" }, reads({ access: vi.fn(async () => "all" as const) })))).toEqual({ section: "4-A", noRule: "Class 4 has no attendance rule this school year." });
    expect((await ask({ section: "9-Z" })).line).toBe("No such Section");
  });
});

describe("attendance_rules for the whole school", () => {
  it("counts each Class's children under each rule by Section, naming those under the line and close to it", async () => {
    const answer = out(await ask({}));
    expect(answer.school).toBe("1 below the line, 1 close to it, 1 meet it, 1 with too few days marked to say.");
    // The children counted and those with too few days marked, said outright so the bar never works either out (#998).
    expect([answer.childrenCounted, answer.verdicts]).toEqual([4, "1 of the 4 children counted has too few days marked for a verdict yet."]);
    expect([answer.classes[0].childrenCounted, answer.classes[0].rules[0].childrenCounted]).toEqual([4, 4]);
    expect(answer.classes[0].className).toBe("Class 10");
    const rule = answer.classes[0].rules[0];
    expect(rule.sections).toEqual([{ section: "10-A", summary: "1 below the line, 1 close to it, 1 meet it, 1 with too few days marked to say." }]);
    expect(rule.belowTheLine).toEqual([{ name: "Aarav Test", section: "10-A", standing: "70.0%, can still reach it by missing no more than 3 of 35 school days left" }]);
    expect(rule.closeToIt.map((c: { name: string }) => c.name)).toEqual(["Kabir Test"]);
    expect(answer.note).toBeUndefined();
  });

  it("says when the person reads no Section's register, when no Class has a rule, and when there is no school year", async () => {
    const none = schoolRules({ ...{ sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", classes: [{ id: "c10", name: "Class 10", sortOrder: 10, boardExam: true }], sections: [], sectionsPerClass: new Map([["c10", 2]]), rules: [{ ...rows[0]!, class_level_id: "c10" }], counts: new Map(), names: new Map(), open: () => true, markedToday: new Set<string>(), placedToday: new Set<string>(), leaves: [], warnings: [], today: TODAY } });
    expect(out(await ask({}, reads({ school: vi.fn(async () => none) }))).note).toBe(T.noSectionRead);
    expect(out(await ask({}, reads({ school: vi.fn(async () => ({ classes: [], counts: { below: 0, close: 0, early: 0, met: 0 } })) })))).toEqual({ noRule: T.noRules });
    expect(out(await ask({}, reads({ school: vi.fn(async () => null) })))).toEqual({ notRead: T.noYear });
  });

  it("says a Class none of whose Sections the person reads is one, never that no child of it is under the line", async () => {
    // In charge of Class 8: reads 8-A, not Class 10's Sections. Class 10 has children under the line.
    const two = schoolRules({
      sessionStarts: "2026-04-01",
      sessionEnds: "2027-03-31",
      classes: [
        { id: "c8", name: "Class 8", sortOrder: 8, boardExam: false },
        { id: "c10", name: "Class 10", sortOrder: 10, boardExam: true },
      ],
      sections: [{ id: "s8a", classLevelId: "c8", label: "8-A" }],
      sectionsPerClass: new Map([
        ["c8", 1],
        ["c10", 2],
      ]),
      rules: [
        { ...rows[1]!, id: "r-8", class_level_id: "c8" },
        { ...rows[0]!, class_level_id: "c10" },
      ],
      counts: new Map([["r-8", [{ ...count("ira", 90, 10), section_id: "s8a" }]]]),
      names: new Map([["ira", "Ira Test"]]),
      open: (_klass, day) => open(day),
      markedToday: new Set(),
      placedToday: new Set(),
      leaves: [],
      warnings: [],
      today: TODAY,
    });
    const answer = out(await ask({}, reads({ school: vi.fn(async () => two) })));
    expect(answer.note).toBeUndefined();
    expect(answer.classes[1]).toEqual({ className: "Class 10", rules: ["The Board's rule: at least 75%, counted up to 1 January 2027."], notRead: T.classNotRead("Class 10") });
    expect(answer.classes[0].children).toBe("Every child meets it.");
  });

  it("tells the admin of a school with no child placed yet that none is counted, never that she reads no Section", async () => {
    // Sections set up, no child placed: the rule counts nobody, though the admin reads every Section.
    const empty = schoolRules({ sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", classes: [{ id: "c10", name: "Class 10", sortOrder: 10, boardExam: true }], sections: [{ id: "s10a", classLevelId: "c10", label: "10-A" }], sectionsPerClass: new Map([["c10", 1]]), rules: [{ ...rows[0]!, class_level_id: "c10" }], counts: new Map(), names: new Map(), open: () => true, markedToday: new Set<string>(), placedToday: new Set<string>(), leaves: [], warnings: [], today: TODAY });
    const answer = out(await ask({}, reads({ access: vi.fn(async () => "all" as const), school: vi.fn(async () => empty) })));
    expect(answer.note).toBeUndefined();
    expect(answer.classes[0].children).toBe("No child is counted under it here yet.");
    // A Class with no Section at all, for the admin: said so.
    const bare = schoolRules({ sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", classes: [{ id: "c10", name: "Class 10", sortOrder: 10, boardExam: true }], sections: [], sectionsPerClass: new Map(), rules: [{ ...rows[0]!, class_level_id: "c10" }], counts: new Map(), names: new Map(), open: () => true, markedToday: new Set<string>(), placedToday: new Set<string>(), leaves: [], warnings: [], today: TODAY });
    expect(out(await ask({}, reads({ access: vi.fn(async () => "all" as const), school: vi.fn(async () => bare) }))).classes[0].noSection).toBe(T.noSection("Class 10"));
  });

  it("tells the principal, or anyone, that a Class with no Section this school year has none, never that they don't see it", async () => {
    // Class 12 has the Board's rule and no Section this year; the principal reads 10-A by a list of Sections, not "all".
    const twelve = schoolRules({
      sessionStarts: "2026-04-01",
      sessionEnds: "2027-03-31",
      classes: [
        { id: "c10", name: "Class 10", sortOrder: 10, boardExam: true },
        { id: "c12", name: "Class 12", sortOrder: 12, boardExam: true },
      ],
      sections: [{ id: "s10a", classLevelId: "c10", label: "10-A" }],
      sectionsPerClass: new Map([["c10", 1]]),
      rules: [
        { ...rows[0]!, class_level_id: "c10" },
        { ...rows[0]!, id: "r-12", class_level_id: "c12" },
      ],
      counts: new Map([["r-board", COUNTS.map((c) => ({ ...c, section_id: "s10a" }))]]),
      names: new Map(CHILDREN.map((c) => [c.studentId, c.name])),
      open: (_klass, day) => open(day),
      markedToday: new Set(),
      placedToday: new Set(),
      leaves: [],
      warnings: [],
      today: TODAY,
    });
    const answer = out(await ask({}, reads({ school: vi.fn(async () => twelve) })));
    expect(answer.note).toBeUndefined();
    expect(answer.classes[1]).toEqual({ className: "Class 12", rules: ["The Board's rule: at least 75%, counted up to 1 January 2027."], noSection: T.noSection("Class 12") });
    // Only Classes with no Section: nothing is hidden from the person, so no note says they read none.
    const onlyBare = schoolRules({ ...{ sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", classes: [{ id: "c12", name: "Class 12", sortOrder: 12, boardExam: true }], sections: [], sectionsPerClass: new Map(), rules: [{ ...rows[0]!, class_level_id: "c12" }], counts: new Map(), names: new Map(), open: () => true, markedToday: new Set<string>(), placedToday: new Set<string>(), leaves: [], warnings: [], today: TODAY } });
    const bareAnswer = out(await ask({}, reads({ school: vi.fn(async () => onlyBare) })));
    expect(bareAnswer.note).toBeUndefined();
    expect(bareAnswer.classes[0].noSection).toBe(T.noSection("Class 12"));
  });
});

describe("attendance_rules says how many children it counts (#998)", () => {
  it("says every child counted has a verdict when none has too few days marked, and none has when all do", async () => {
    const counted = (counts: typeof COUNTS) =>
      schoolRules({
        sessionStarts: "2026-04-01",
        sessionEnds: "2027-03-31",
        classes: [{ id: "c4", name: "Class 4", sortOrder: 4, boardExam: false }],
        sections: [{ id: "s4a", classLevelId: "c4", label: "4-A" }],
        sectionsPerClass: new Map([["c4", 1]]),
        rules: [{ ...rows[0]!, id: "r-4", class_level_id: "c4" }],
        counts: new Map([["r-4", counts.map((c) => ({ ...c, section_id: "s4a" }))]]),
        names: new Map(CHILDREN.map((c) => [c.studentId, c.name])),
        open: (_klass, day) => open(day),
        markedToday: new Set(),
        placedToday: new Set(),
        leaves: [],
        warnings: [],
        today: TODAY,
      });
    const all = reads({ access: vi.fn(async () => new Set(["s4a"])), school: vi.fn(async () => counted(COUNTS.slice(0, 3))) });
    const answer = out(await ask({}, all));
    // Class IV of the Mac check: three children, every one with enough days marked.
    expect([answer.childrenCounted, answer.verdicts]).toEqual([3, T.allHaveVerdict]);
    expect([answer.classes[0].childrenCounted, answer.classes[0].verdicts]).toEqual([3, T.allHaveVerdict]);
    expect([answer.classes[0].rules[0].childrenCounted, answer.classes[0].rules[0].verdicts]).toEqual([3, T.allHaveVerdict]);
    const early = reads({ access: vi.fn(async () => new Set(["s4a"])), school: vi.fn(async () => counted([count("meera", 3, 0)])) });
    expect(out(await ask({}, early)).verdicts).toBe("The 1 child counted has too few days marked for a verdict yet.");
    expect(T.someEarly(2, 2)).toBe("None of the 2 children counted has enough days marked for a verdict yet.");
  });

  it("tells the bar to say those numbers as given, never work them out", () => {
    expect(tool().description).toContain("say those numbers as given and never work them out");
  });
});

describe("leaveDaysOf", () => {
  it("takes the school days of the Class's calendar in the leave, and the ones a told leave covers from the first day still to come", () => {
    // A school closed on 1 December for Class 10 only, Saturdays off.
    const calendars: DatedCalendar[] = [
      {
        startsOn: "2026-04-01",
        endsOn: "2027-03-31",
        calendar: {
          saturdays: "none",
          classSaturdays: new Map(),
          days: [{ id: "d1", kind: "closed", name: "Sports day", startsOn: "2026-12-01", endsOn: "2026-12-01", wholeSchool: false, classLevelIds: ["c10"], marksDueOn: null, createdAt: "2026-11-01T00:00:00Z" }],
        },
      },
    ];
    const told = [{ startsOn: "2026-11-23", endsOn: "2026-11-30" }];
    expect(leaveDaysOf(calendars, "c10", "2026-11-23", "2026-12-02", TODAY, true, told)).toEqual({
      openDays: ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-02"],
      // Today is marked, so it is not still to come.
      toldDays: ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30"],
    });
    expect(leaveDaysOf(calendars, "c4", "2026-12-01", "2026-12-01", TODAY, false, [])).toEqual({ openDays: ["2026-12-01"], toldDays: [] });
  });
});

describe("whose registers the bar counts the rules in", () => {
  it("counts a Class teacher's own Section although her kind of account holds neither attendance tick, as the register itself does (audit F-046)", async () => {
    const db = createMockSupabase({
      responses: {
        "rpc.sections_in_scope_list": { data: [] },
        "rpc.registers_i_keep": { data: ["s3a"] },
        "rpc.schools_i_admin": { data: [] },
      },
    });
    const ctx = { ...context(), db } as unknown as StaffToolContext;
    const reach = await REAL_RULE_READS.access(ctx);
    expect(reach === "all" ? [] : [...reach]).toEqual(["s3a"]);
  });

  it("counts the Sections each attendance tick reaches, read as one list (#989): Mrs Rao sees 3-A and marks 3-B", async () => {
    const byTick: Record<string, string[]> = { "attendance.see": ["s3a"], "attendance.mark": ["s3b"] };
    const db = createMockSupabase({
      responses: {
        "rpc.sections_in_scope_list": (calls) => ({ data: byTick[(calls[0].args[0] as { p_code: string }).p_code] ?? [] }),
        "rpc.registers_i_keep": { data: [] },
        "rpc.schools_i_admin": { data: [] },
      },
    });
    const ctx = { ...context(), db } as unknown as StaffToolContext;
    const reach = await REAL_RULE_READS.access(ctx);
    expect(reach === "all" ? [] : [...reach].sort()).toEqual(["s3a", "s3b"]);
  });
});
