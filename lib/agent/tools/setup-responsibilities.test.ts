import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { setupDutyRuntimes, type SetupDutyActions } from "../changes/setup-responsibilities-run";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSession } from "./setup";
import { REAL_SETUP_DUTY_READS, setupDutyTools, type DutyDepartment, type DutyGroup, type DutyHeld, type DutyKind, type SetupDutyReads } from "./setup-responsibilities";
import type { TeachPerson, TeachSection, TeachSubject } from "./setup-teaching";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const NOW: SetupSession = { id: uid(26), name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", current: true, terms: [], hasSections: true, hasSubjects: true };
const SECTIONS: TeachSection[] = [
  { id: uid(41), label: "4-A", classId: uid(14), className: "Class IV" },
  { id: uid(42), label: "4-B", classId: uid(14), className: "Class IV" },
  { id: uid(43), label: "8-A", classId: uid(18), className: "Class VIII" },
];
const CLASSES: SetupClass[] = [
  { id: uid(11), name: "Class I", shortName: "1", standardLevel: 1 },
  { id: uid(12), name: "Class II", shortName: "2", standardLevel: 2 },
  { id: uid(14), name: "Class IV", shortName: "4", standardLevel: 4 },
];
const SUBJECTS: TeachSubject[] = [{ id: uid(71), name: "Mathematics", shortName: "Maths", archived: false }];
const STAFF: TeachPerson[] = [
  { id: uid(61), name: "Tarun Teacher Test", teachable: true },
  { id: uid(62), name: "Sunita Teacher Test", teachable: true },
  { id: uid(64), name: "Arun Accounts Test", teachable: false },
];
const KINDS: DutyKind[] = [
  { code: "class_teacher", label: "Class teacher", builtIn: true, preset: false, archived: false, scope: "section" },
  { code: "in_charge", label: "In charge of a part of the school", builtIn: false, preset: true, archived: false, scope: "classes" },
  { code: "head_of_department", label: "Head of department", builtIn: false, preset: true, archived: false, scope: "subject" },
  { code: "house_master", label: "House master or mistress", builtIn: false, preset: true, archived: true, scope: "none" },
  { code: "sports_in_charge", label: "Sports in-charge", builtIn: false, preset: false, archived: false, scope: "none" },
  { code: "quiz_club", label: "Quiz club", builtIn: false, preset: false, archived: false, scope: "none" },
];
const at = (n: number, staff: number, code: string, over: Partial<DutyHeld> = {}): DutyHeld => ({ id: uid(n), staffId: uid(staff), code, sectionId: null, classId: null, subjectId: null, classIds: null, departmentIds: null, studentGroupId: null, studentGroup: null, from: "2026-04-01", to: null, ...over });
const DEPARTMENTS: DutyDepartment[] = [
  { id: uid(91), name: "Finance", on: true },
  { id: uid(92), name: "Office", on: true },
  { id: uid(93), name: "Library", on: false },
];
const GROUPS: DutyGroup[] = [
  { id: uid(101), kind: "house", name: "Udaigiri", colour: "blue", closedOn: null },
  { id: uid(102), kind: "club", name: "Chess Club", colour: null, closedOn: null },
  { id: uid(103), kind: "club", name: "Nature Club", colour: null, closedOn: null },
  { id: uid(104), kind: "team", name: "Football", colour: null, closedOn: null },
  { id: uid(105), kind: "club", name: "Robotics Club", colour: null, closedOn: "2026-10-01" },
];
const HELD: DutyHeld[] = [
  at(81, 61, "class_teacher", { sectionId: uid(41) }),
  at(82, 62, "class_teacher", { sectionId: uid(43), to: "2026-11-30" }),
  at(83, 62, "head_of_department", { subjectId: uid(71) }),
  at(84, 61, "sports_in_charge", { from: "2025-04-01", to: "2026-03-31" }),
];

function reads(over: Partial<SetupDutyReads> = {}): SetupDutyReads {
  return {
    sessions: vi.fn(async () => [NOW]),
    classes: vi.fn(async () => CLASSES),
    sections: vi.fn(async () => SECTIONS),
    staff: vi.fn(async () => STAFF),
    subjects: vi.fn(async () => SUBJECTS),
    kinds: vi.fn(async () => KINDS),
    held: vi.fn(async () => HELD),
    departments: vi.fn(async () => DEPARTMENTS),
    studentGroups: vi.fn(async () => GROUPS),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupDutyReads = reads()) => setupDutyTools(ctxFor(ADMIN), r);

const READ = { session: null, section: null, person: null };
const CT = { do: "set", session: null, section: null, person: null, on: null };
const DUTY = { do: "give", session: null, responsibility: null, person: null, section: null, className: null, subject: null, classes: null, departments: null, on: null };
const LIST = { do: "add", responsibility: null };

describe("Rahat's School set-up, Class teachers and responsibilities", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupDutyTools(ctxFor(TEACHER), reads());
    for (const [name, input] of [
      ["school_responsibilities", READ],
      ["change_class_teacher", { ...CT, section: "4-B", person: "Sunita" }],
      ["change_responsibility", { ...DUTY, responsibility: "Sports in-charge", person: "Tarun" }],
      ["change_responsibility_list", { ...LIST, responsibility: "Debate club" }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("reads each Section's Class teacher, who holds the other responsibilities, and the school's list", async () => {
    const out = (await run(asAdmin(), "school_responsibilities", READ)).output;
    expect(out).toEqual({
      session: "2026-27",
      classTeachers: ["4-A: Tarun Teacher Test (from 1 Apr 2026)", "4-B: no Class teacher yet", "8-A: Sunita Teacher Test (1 Apr 2026 to 30 Nov 2026)"],
      otherResponsibilities: ["Head of department (Mathematics): Sunita Teacher Test (from 1 Apr 2026)"],
      schoolsList: ["In charge of a part of the school", "Head of department", "Sports in-charge", "Quiz club"],
      notInUse: ["House master or mistress"],
    });
    expect((await run(asAdmin(), "school_responsibilities", { ...READ, section: "4b" })).output).toEqual({ session: "2026-27", classTeachers: ["4-B: no Class teacher yet"] });
    expect((await run(asAdmin(), "school_responsibilities", { ...READ, person: "Tarun" })).output).toEqual({
      person: "Tarun Teacher Test",
      holdsNow: ["Class teacher of 4-A (from 1 Apr 2026)"],
      earlier: ["Sports in-charge (1 Apr 2025 to 31 Mar 2026)"],
    });
  });

  it("gives a Section with none its Class teacher, and hands one over from a later day", async () => {
    const give = await run(asAdmin(), "change_class_teacher", { ...CT, section: "4-B", person: "Sunita", on: "2026-11-09" });
    expect(give.card).toMatchObject({ tool: "give_class_teacher", title: "Sunita Teacher Test is Class teacher of 4-B", cannotUndo: true, proposal: { sectionId: uid(42), staffId: uid(62), from: "2026-11-09", session: "2026-27" } });
    const over = await run(asAdmin(), "change_class_teacher", { ...CT, section: "4-A", person: "Sunita" });
    expect(over.card).toMatchObject({
      tool: "hand_over_class_teacher",
      title: "Sunita Teacher Test takes over 4-A as Class teacher",
      cannotUndo: true,
      proposal: { fromAssignmentId: uid(81), fromPerson: "Tarun Teacher Test", fromStarted: "2026-04-01", staffId: uid(62), from: "2026-11-05" },
    });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, section: "4-A", person: "Sunita", on: "2026-04-01" })).output).toMatchObject({ notProposed: expect.stringContaining("later day") });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, section: "4-A", person: "Tarun" })).output).toMatchObject({ notProposed: "Tarun Teacher Test is already Class teacher of 4-A." });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, section: "4-B", person: "Arun" })).output).toMatchObject({ notProposed: expect.stringContaining("can't sign in") });
    // A Class teacher whose last day is set and still ahead is handed over too: theirs moves to the day before (#647).
    const early = await run(asAdmin(), "change_class_teacher", { ...CT, section: "8-A", person: "Tarun", on: "2026-11-09" });
    expect(early.card).toMatchObject({ tool: "hand_over_class_teacher", proposal: { fromAssignmentId: uid(82), fromPerson: "Sunita Teacher Test", staffId: uid(61), from: "2026-11-09" } });
    // From a day after that last day, nobody holds the Section: the new one simply starts.
    const after = await run(asAdmin(), "change_class_teacher", { ...CT, section: "8-A", person: "Tarun", on: "2026-12-01" });
    expect(after.card).toMatchObject({ tool: "give_class_teacher", proposal: { sectionId: uid(43), staffId: uid(61), from: "2026-12-01" } });
  });

  it("hands over and ends a Class teacher a school's own files gave the session's last day (#647)", async () => {
    // NextGen's import ends every Class teacher on 31 March 2027, the session's last day.
    const imported = reads({ held: vi.fn(async () => [at(85, 61, "class_teacher", { sectionId: uid(42), to: "2027-03-31" })]) });
    const over = await run(asAdmin(imported), "change_class_teacher", { ...CT, section: "4-B", person: "Sunita", on: "2026-11-09" });
    expect(over.card).toMatchObject({ tool: "hand_over_class_teacher", proposal: { fromAssignmentId: uid(85), fromPerson: "Tarun Teacher Test", staffId: uid(62), from: "2026-11-09" } });
    const end = await run(asAdmin(imported), "change_class_teacher", { ...CT, do: "end", section: "4-B" });
    expect(end.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(85), on: "2026-11-05", until: "2027-03-31" } });
  });

  it("ends a Section's Class teacher on their last day, and only theirs", async () => {
    const end = await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "4-A", on: "2026-11-30" });
    expect(end.card).toMatchObject({ tool: "end_responsibility", title: "End Tarun Teacher Test's time as Class teacher of 4-A", proposal: { assignmentId: uid(81), what: "Class teacher of 4-A", on: "2026-11-30" } });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "4-A", person: "Sunita" })).output).toMatchObject({ notProposed: expect.stringContaining("Tarun Teacher Test is") });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "4-B" })).output).toMatchObject({ notProposed: "4-B has no Class teacher now." });
    // A last day still ahead moves earlier; never later, and never to the same day.
    const earlier = await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "8-A" });
    expect(earlier.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(82), on: "2026-11-05", until: "2026-11-30" } });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "8-A", on: "2026-11-30" })).output).toMatchObject({ notProposed: expect.stringContaining("already ends on 30 Nov 2026") });
    expect((await run(asAdmin(), "change_class_teacher", { ...CT, do: "end", section: "8-A", on: "2026-12-15" })).output).toMatchObject({ notProposed: expect.stringContaining("already ends on 30 Nov 2026") });
  });

  it("gives a responsibility with where it applies, and refuses one stopped or held already", async () => {
    const hod = await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "head of department", person: "Tarun", subject: "Maths" });
    expect(hod.card).toMatchObject({ tool: "give_responsibility", title: "Tarun Teacher Test holds Head of department (Mathematics)", proposal: { code: "head_of_department", subjectId: uid(71), forClasses: false, from: "2026-11-05" } });
    const inCharge = await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "In charge of a part of the school", person: "Tarun", classes: ["Class I", "2"] });
    expect(inCharge.card?.proposal).toMatchObject({ code: "in_charge", forClasses: true, classIds: [uid(11), uid(12)], classNames: ["Class I", "Class II"] });
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "House master or mistress", person: "Tarun" })).output).toMatchObject({ notProposed: expect.stringContaining("stopped using") });
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "Head of department", person: "Sunita" })).output).toMatchObject({ notProposed: expect.stringContaining("already holds") });
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "Class teacher", person: "Sunita" })).card).toBeUndefined();
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, responsibility: "Librarian", person: "Sunita" })).output).toMatchObject({ notFound: expect.any(String), responsibilities: expect.arrayContaining(["Quiz club"]) });
  });

  // #1557: "Make Sunita a leave approver for Class IV" reached the whole school on 22 December 2026.
  const LEAVE: DutyKind = { code: "leave_approver", label: "Leave approver", builtIn: false, preset: true, archived: false, scope: "classes" };
  const EXAMS: DutyKind = { code: "examination_in_charge", label: "Examination in-charge", builtIn: false, preset: true, archived: false, scope: "none" };
  const withJobs = (over: Partial<SetupDutyReads> = {}) => asAdmin(reads({ kinds: vi.fn(async () => [...KINDS, LEAVE, EXAMS]), ...over }));
  const give = (over: object, r: Partial<SetupDutyReads> = {}) => run(withJobs(r), "change_responsibility", { ...DUTY, responsibility: "Leave approver", person: "Sunita", ...over });

  it("gives Sunita (teacher) Leave approver for Class IV alone when Rahat names that one Class, and saves just that", async () => {
    const one = await give({ className: "Class IV" });
    expect(one.card).toMatchObject({
      title: "Sunita Teacher Test holds Leave approver (Class IV)",
      proposal: { forClasses: true, classId: null, className: null, classIds: [uid(14)], classNames: ["Class IV"] },
    });
    const both = await give({ className: "Class I", classes: ["4", "Class I"] });
    expect(both.card?.proposal).toMatchObject({ classIds: [uid(11), uid(14)], classNames: ["Class I", "Class IV"] });
    const assignResponsibility = vi.fn(async () => ({ ok: true as const, id: uid(99) }));
    const approve = setupDutyRuntimes({ assignResponsibility } as unknown as SetupDutyActions);
    await approve.give_responsibility!.carryOut(one.card!.proposal, { slug: "dev-school", db: {} as never, cardId: uid(900) });
    expect(assignResponsibility).toHaveBeenCalledWith("dev-school", expect.objectContaining({ classLevelId: null, classLevelIds: [uid(14)] }));
  });

  it("proposes no card when the Class cannot be read, or a Section or subject is named for a job given for Classes: never the whole school instead", async () => {
    for (const over of [{ className: "Class XIII" }, { classes: ["Class IV", "Class XIII"] }, { section: "4-A" }, { subject: "Maths" }, { classes: ["Class IV"], section: "4-A" }]) {
      expect((await give(over)).card, JSON.stringify(over)).toBeUndefined();
    }
    // Leave approvers are given for departments too since audit F-059 (#1533).
    expect((await give({ section: "4-A" })).output).toEqual({ notProposed: "Leave approver can't be limited to 4-A: it is given for Classes, departments or the whole school, so ask the admin which." });
  });

  // A department named beside a Section stays in the words, as a Class does (audit F-059).
  it("tells Rahat that Sunita (teacher) can be a Leave approver for Finance but not for 4-A, so Finance is not lost on the next try", async () => {
    const refused = await give({ section: "4-A", departments: ["Finance"] });
    expect(refused.card).toBeUndefined();
    expect(refused.output).toEqual({ notProposed: "Leave approver can't be limited to 4-A, only to Finance: ask the admin before giving it without that." });
    expect((await give({ section: "4-A", classes: ["Class IV"], departments: ["Finance"] })).output).toEqual({ notProposed: "Leave approver can't be limited to 4-A, only to Class IV and Finance: ask the admin before giving it without that." });
  });

  it("puts no Class on a job of Rahat's that isn't given for Classes, and one at most on the school's own", async () => {
    for (const over of [{ classes: ["Class IV"] }, { className: "Class IV" }, { section: "4-A" }, { subject: "Maths" }]) {
      expect((await give({ responsibility: "Examination in-charge", ...over })).card, JSON.stringify(over)).toBeUndefined();
    }
    expect((await give({ responsibility: "Head of department", person: "Tarun", classes: ["Class IV"] })).card).toBeUndefined();
    // What the job does take is never listed as something it can't.
    const hod = await give({ responsibility: "Head of department", person: "Tarun", subject: "Maths", className: "Class IV" });
    expect(hod.output).toEqual({ notProposed: "Head of department can't be limited to Class IV, only to Mathematics: ask the admin before giving it without that." });
    expect((await give({ classes: ["Class IV"], section: "4-A" })).output).toEqual({ notProposed: "Leave approver can't be limited to 4-A, only to Class IV: ask the admin before giving it without that." });
    const own = await give({ responsibility: "Quiz club", classes: ["Class IV"] });
    expect(own.card).toMatchObject({ title: "Sunita Teacher Test holds Quiz club (Class IV)", proposal: { classId: uid(14), classIds: [] } });
    expect((await give({ responsibility: "Quiz club", classes: ["Class I", "Class IV"] })).card).toBeUndefined();
  });

  // #1564: "Make Sunita a leave approver for Class IV too" was refused because she held it for Class I.
  describe("a job Sunita (teacher) already holds somewhere, asked for somewhere else (#1564)", () => {
    const holding = (...rows: DutyHeld[]) => ({ held: vi.fn(async () => [...HELD, ...rows]) });
    const forClassI = at(86, 62, "leave_approver", { classIds: [uid(11)] });

    it("gives Sunita Leave approver for Class IV too while she holds it for Class I, as a second one the Staff page also saves", async () => {
      const second = await give({ className: "Class IV" }, holding(forClassI));
      expect(second.card).toMatchObject({ tool: "give_responsibility", title: "Sunita Teacher Test holds Leave approver (Class IV)", proposal: { classIds: [uid(14)], departmentIds: [] } });
      // A department she does not hold it for yet is somewhere else too.
      expect((await give({ departments: ["Finance"] }, holding(forClassI))).card).toMatchObject({ proposal: { classIds: [], departmentIds: [uid(91)] } });
    });

    it("refuses Leave approver for Class I again, and says she holds it for Class I", async () => {
      expect((await give({ className: "Class I" }, holding(forClassI))).output).toEqual({ notProposed: "Sunita Teacher Test already holds Leave approver (Class I)." });
      // Held for Class I and Class II, Class II alone is already held too.
      const wider = at(86, 62, "leave_approver", { classIds: [uid(11), uid(12)] });
      expect((await give({ className: "Class II" }, holding(wider))).output).toEqual({ notProposed: "Sunita Teacher Test already holds Leave approver (Class I and Class II)." });
    });

    it("refuses Leave approver for Class IV when she holds it for the whole school, and says so", async () => {
      const whole = await give({ className: "Class IV" }, holding(at(86, 62, "leave_approver", { classIds: null })));
      expect(whole.card).toBeUndefined();
      expect(whole.output).toEqual({ notProposed: "Sunita Teacher Test already holds Leave approver (the whole school)." });
    });

    it("asks for Class IV alone when Class I and Class IV are asked while she holds Class I, never giving Class I twice", async () => {
      const both = await give({ classes: ["Class I", "Class IV"] }, holding(forClassI));
      expect(both.card).toBeUndefined();
      expect(both.output).toEqual({ notProposed: "Sunita Teacher Test already holds Leave approver (Class I): ask the admin whether to give it for Class IV alone." });
    });

    it("asks which other Classes when none are named while she holds it for Class I, never reaching the whole school instead", async () => {
      const none = await give({}, holding(forClassI));
      expect(none.card).toBeUndefined();
      expect(none.output).toEqual({
        notProposed: "Sunita Teacher Test already holds Leave approver (Class I): ask the admin which other Classes or departments, or end that one first and give it for the whole school from the day after its last day.",
      });
    });

    it("gives Sunita Head of department for English while she is Head of department for Mathematics, and refuses Mathematics again", async () => {
      const subjects = vi.fn(async () => [...SUBJECTS, { id: uid(73), name: "English", shortName: "Eng", archived: false }]);
      const english = await give({ responsibility: "Head of department", subject: "English" }, { subjects });
      expect(english.card).toMatchObject({ title: "Sunita Teacher Test holds Head of department (English)", proposal: { subjectId: uid(73) } });
      expect((await give({ responsibility: "Head of department", subject: "Maths" }, { subjects })).output).toEqual({ notProposed: "Sunita Teacher Test already holds Head of department (Mathematics)." });
      // No subject named: which other subject is asked, as for Classes.
      expect((await give({ responsibility: "Head of department" }, { subjects })).output).toEqual({
        notProposed: "Sunita Teacher Test already holds Head of department (Mathematics): ask the admin which other subject, or end that one first and give it for the whole school from the day after its last day.",
      });
    });

    it("counts what two of Sunita's Leave approver rows hold together: Class I and Class IV both held is refused, and only Class II is asked about", async () => {
      const two = holding(forClassI, at(87, 62, "leave_approver", { classIds: [uid(14)] }));
      expect((await give({ classes: ["Class I", "Class IV"] }, two)).output).toEqual({ notProposed: "Sunita Teacher Test already holds Leave approver (Class I) and Leave approver (Class IV)." });
      expect((await give({ classes: ["Class I", "Class II", "Class IV"] }, two)).output).toEqual({
        notProposed: "Sunita Teacher Test already holds Leave approver (Class I) and Leave approver (Class IV): ask the admin whether to give it for Class II alone.",
      });
    });

    it("refuses the school's own Quiz club for Class I and Mathematics while Sunita holds it for all of Class I", async () => {
      const club = holding(at(87, 62, "quiz_club", { classId: uid(11) }));
      expect((await give({ responsibility: "Quiz club", className: "Class I", subject: "Maths" }, club)).output).toEqual({ notProposed: "Sunita Teacher Test already holds Quiz club (Class I)." });
      expect((await give({ responsibility: "Quiz club", className: "Class IV" }, club)).card).toMatchObject({ proposal: { classId: uid(14) } });
    });

    it("refuses the school's own Quiz club in 4-A for another subject while Sunita holds it in 4-A, as the database keeps one per Section", async () => {
      const subjects = vi.fn(async () => [...SUBJECTS, { id: uid(73), name: "English", shortName: "Eng", archived: false }]);
      const inSection = { subjects, held: vi.fn(async () => [...HELD, at(87, 62, "quiz_club", { sectionId: uid(41), subjectId: uid(71) })]) };
      const again = await give({ responsibility: "Quiz club", section: "4-A", subject: "English" }, inSection);
      expect(again.card).toBeUndefined();
      expect(again.output).toEqual({ notProposed: "Sunita Teacher Test already holds Quiz club (4-A, Mathematics)." });
    });

    it("counts only what she still holds on the day it would start: one ended before then is no reason to refuse", async () => {
      const ended = at(86, 62, "leave_approver", { classIds: [uid(11)], to: "2026-11-01" });
      expect((await give({ className: "Class I" }, holding(ended))).card).toMatchObject({ proposal: { classIds: [uid(11)] } });
    });

    it("names the day it can be given for the whole school once Sunita's Leave approver for Class I has a last day, so ending it today never asks to end it again", async () => {
      const endsToday = holding(at(86, 62, "leave_approver", { classIds: [uid(11)], to: "2026-11-05" }));
      expect((await give({}, endsToday)).output).toEqual({
        notProposed: "Sunita Teacher Test already holds Leave approver (Class I): ask the admin which other Classes or departments, or give it for the whole school from 6 Nov 2026, the day after it ends.",
      });
      expect((await give({ on: "2026-11-06" }, endsToday)).card).toMatchObject({ tool: "give_responsibility", proposal: { classIds: [], departmentIds: [], from: "2026-11-06" } });
    });

    it("names the latest last day when Sunita is Leave approver for Class I until 20 November and Class II until 20 December: the whole school can start on 21 December", async () => {
      const two = holding(at(86, 62, "leave_approver", { classIds: [uid(11)], to: "2026-11-20" }), at(87, 62, "leave_approver", { classIds: [uid(12)], to: "2026-12-20" }));
      expect((await give({}, two)).output).toEqual({
        notProposed: "Sunita Teacher Test already holds Leave approver (Class I) and Leave approver (Class II): ask the admin which other Classes or departments, or give it for the whole school from 21 Dec 2026, the day after they end.",
      });
    });

    it("gives the school's own Quiz club this session although Sunita looked after it in 4-A of last session with no last day, as that Section is not this session's", async () => {
      const lastYear = holding(at(87, 62, "quiz_club", { sectionId: uid(49), from: "2025-04-01" }));
      expect((await give({ responsibility: "Quiz club" }, lastYear)).card).toMatchObject({ tool: "give_responsibility", proposal: { sectionId: null, classId: null } });
    });

    it("asks which other Class, Section or subject when the school's own Quiz club is asked with nothing named while Sunita holds it in 4-A, never the whole school instead", async () => {
      const inSection = holding(at(87, 62, "quiz_club", { sectionId: uid(41) }));
      const none = await give({ responsibility: "Quiz club" }, inSection);
      expect(none.card).toBeUndefined();
      expect(none.output).toEqual({
        notProposed: "Sunita Teacher Test already holds Quiz club (4-A): ask the admin which other Class, Section or subject, or end that one first and give it for the whole school from the day after its last day.",
      });
      // Another Section, or a Class, is somewhere else.
      expect((await give({ responsibility: "Quiz club", section: "4-B" }, inSection)).card).toMatchObject({ proposal: { sectionId: uid(42) } });
    });

    it("refuses the school's own Quiz club in 4-A while Sunita holds it for the whole school or for Class IV, and gives it there while she holds it for Class I", async () => {
      const asked = { responsibility: "Quiz club", section: "4-A" };
      const whole = await give(asked, holding(at(87, 62, "quiz_club")));
      expect(whole.card).toBeUndefined();
      expect(whole.output).toEqual({ notProposed: "Sunita Teacher Test already holds Quiz club." });
      expect((await give(asked, holding(at(87, 62, "quiz_club", { classId: uid(14) })))).output).toEqual({ notProposed: "Sunita Teacher Test already holds Quiz club (Class IV)." });
      expect((await give(asked, holding(at(87, 62, "quiz_club", { classId: uid(11) })))).card).toMatchObject({ proposal: { sectionId: uid(41) } });
    });
  });

  // #1611's review: a second row Rahat gave beside a narrower one must still be one an end can pick.
  describe("ending one of two rows of the school's own Quiz club that Sunita (teacher) holds", () => {
    const end = (over: object, ...rows: DutyHeld[]) => give({ do: "end", responsibility: "Quiz club", ...over }, { held: vi.fn(async () => [...HELD, ...rows]) });

    it("ends the one for all of Class I when the admin names Class I alone, and the one for Class I and Mathematics when Mathematics is named too", async () => {
      const both = [at(87, 62, "quiz_club", { classId: uid(11), subjectId: uid(71) }), at(88, 62, "quiz_club", { classId: uid(11) })];
      expect((await end({ className: "Class I" }, ...both)).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(88) } });
      expect((await end({ className: "Class I", subject: "Maths" }, ...both)).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(87) } });
    });

    it("ends the one for Mathematics in every Class when the admin names Mathematics alone, beside one for Class I and Mathematics", async () => {
      const both = [at(87, 62, "quiz_club", { classId: uid(11), subjectId: uid(71) }), at(88, 62, "quiz_club", { subjectId: uid(71) })];
      expect((await end({ subject: "Maths" }, ...both)).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(88) } });
    });

    it("ends the whole-school one when nothing is named, and says on the card and in the reply that Sunita keeps it for Class I", async () => {
      const both = [at(87, 62, "quiz_club"), at(88, 62, "quiz_club", { classId: uid(11) })];
      const ended = await end({}, ...both);
      expect(ended.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(87), keeps: ["Quiz club (Class I)"] } });
      expect(ended.output).toMatchObject({ keeps: "Sunita Teacher Test keeps Quiz club (Class I)." });
    });

    it("ends today the Class I one that is running, not the whole-school one that starts on 1 January 2027, and says that one still starts then", async () => {
      const both = [at(87, 62, "quiz_club", { from: "2027-01-01" }), at(88, 62, "quiz_club", { classId: uid(11), to: "2026-12-31" })];
      const ended = await end({ on: "2026-11-05" }, ...both);
      expect(ended.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(88), on: "2026-11-05", keeps: ["Quiz club from 1 Jan 2027"] } });
      expect(ended.output).toMatchObject({ keeps: "Sunita Teacher Test keeps Quiz club from 1 Jan 2027." });
    });

    it("says nothing is kept when the other row, Quiz club for Class I until 1 October, is already over", async () => {
      const ended = await end({}, at(87, 62, "quiz_club"), at(88, 62, "quiz_club", { classId: uid(11), to: "2026-10-01" }));
      expect(ended.card).toMatchObject({ proposal: { assignmentId: uid(87) } });
      expect(ended.card?.proposal).not.toHaveProperty("keeps");
    });

    it("says nothing is kept for Quiz club Sunita had in 4-A of last session, which is not held now", async () => {
      const ended = await end({}, at(87, 62, "quiz_club"), at(88, 62, "quiz_club", { sectionId: uid(49), from: "2025-04-01" }));
      expect(ended.card).toMatchObject({ proposal: { assignmentId: uid(87) } });
      expect(ended.card?.proposal).not.toHaveProperty("keeps");
    });

    it("ends today the Class I one that starts today, not the whole-school one from 1 January 2027", async () => {
      const both = [at(87, 62, "quiz_club", { from: "2027-01-01" }), at(88, 62, "quiz_club", { classId: uid(11), from: "2026-11-05" })];
      expect((await end({ on: "2026-11-05" }, ...both)).card).toMatchObject({ proposal: { assignmentId: uid(88), on: "2026-11-05", keeps: ["Quiz club from 1 Jan 2027"] } });
    });

    it("says the last day can't be before 1 January 2027 when the only Quiz club Sunita holds starts then, never asking which one", async () => {
      expect((await end({ on: "2026-11-05" }, at(87, 62, "quiz_club", { from: "2027-01-01" }))).output).toEqual({
        notProposed: "Sunita Teacher Test has held it since 1 Jan 2027: their last day can't be before that.",
      });
    });

    it("says nothing is kept when Sunita holds Quiz club once", async () => {
      const ended = await end({}, at(88, 62, "quiz_club", { classId: uid(11) }));
      expect(ended.card).toMatchObject({ proposal: { assignmentId: uid(88) } });
      expect(ended.card?.proposal).not.toHaveProperty("keeps");
      expect(ended.output).not.toHaveProperty("keeps");
    });

    it("still asks which one when nothing named matches either row exactly", async () => {
      const two = [at(87, 62, "quiz_club", { sectionId: uid(41) }), at(88, 62, "quiz_club", { classId: uid(11) })];
      expect((await end({}, ...two)).output).toMatchObject({ several: "Sunita Teacher Test holds Quiz club more than once: ask the admin which." });
    });
  });

  it("says a Leave approver saved the old way, with one Class and an empty list, is for the whole school, and names no Class", async () => {
    const asSaved = asAdmin(reads({ kinds: vi.fn(async () => [...KINDS, LEAVE]), held: vi.fn(async () => [at(86, 62, "leave_approver", { classId: uid(14) })]) }));
    expect((await run(asSaved, "school_responsibilities", READ)).output).toMatchObject({ otherResponsibilities: ["Leave approver (the whole school): Sunita Teacher Test (from 1 Apr 2026)"] });
  });

  it("ends a job only when it is held for just the Classes named, never one held wider", async () => {
    const holding = (classIds: string[] | null) => ({ held: vi.fn(async () => [...HELD, at(86, 62, "leave_approver", { classIds })]) });
    const whole = await give({ do: "end", className: "Class IV" }, holding(null));
    expect(whole.card).toBeUndefined();
    expect(whole.output).toMatchObject({ notProposed: expect.stringContaining("the whole school") });
    expect((await give({ do: "end", classes: ["Class IV"] }, holding([uid(14), uid(12)]))).card).toBeUndefined();
    expect((await give({ do: "end", section: "4-A" }, holding(null))).card).toBeUndefined();
    // As the old card saved it: one Class beside an empty list still reaches the whole school.
    const asSaved = { held: vi.fn(async () => [...HELD, at(86, 62, "leave_approver", { classId: uid(14), classIds: null })]) };
    expect((await give({ do: "end", classes: ["Class IV"] }, asSaved)).card).toBeUndefined();
    expect((await give({ do: "end", classes: ["Class IV", "Class II"] }, holding([uid(14), uid(12)]))).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(86) } });
    expect((await give({ do: "end" }, holding(null))).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(86) } });
  });

  it("ends a Head of department only for the subject named, one no longer offered too", async () => {
    const subjects = vi.fn(async () => [...SUBJECTS, { id: uid(72), name: "Sanskrit", shortName: null, archived: true }]);
    const end = (subjectId: string, subject: string) =>
      give({ do: "end", responsibility: "Head of department", person: "Tarun", subject }, { subjects, held: vi.fn(async () => [at(88, 61, "head_of_department", { subjectId })]) });
    expect((await end(uid(72), "Maths")).card).toBeUndefined();
    expect((await end(uid(71), "Sanskrit")).card).toBeUndefined();
    expect((await end(uid(72), "Sanskrit")).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(88) } });
  });

  it("ends a job held for a Section when its own Class is named beside it", async () => {
    const club = { held: vi.fn(async () => [at(87, 61, "quiz_club", { sectionId: uid(41) })]) };
    const end = async (over: object) => (await give({ do: "end", responsibility: "Quiz club", person: "Tarun", section: "4-A", ...over }, club)).card;
    expect(await end({ className: "Class IV" })).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(87) } });
    expect(await end({ className: "Class I" })).toBeUndefined();
  });

  // Harsh, 5 December 2026 (audit F-059): one Leave approver for the teachers, one for Finance.
  it("gives Sunita (teacher) Leave approver for Finance, or for Class I and Finance; refuses a department that is switched off, and departments for any other responsibility", async () => {
    const LEAVE: DutyKind = { code: "leave_approver", label: "Leave approver", builtIn: false, preset: true, archived: false, scope: "classes" };
    const tools = asAdmin(reads({ kinds: vi.fn(async () => [...KINDS, LEAVE]) }));
    const finance = await run(tools, "change_responsibility", { ...DUTY, responsibility: "Leave approver", person: "Sunita", departments: ["finance"] });
    expect(finance.card).toMatchObject({
      tool: "give_responsibility",
      title: "Sunita Teacher Test holds Leave approver (Finance)",
      proposal: { code: "leave_approver", forClasses: true, classIds: [], departmentIds: [uid(91)], departmentNames: ["Finance"] },
    });
    const both = await run(tools, "change_responsibility", { ...DUTY, responsibility: "Leave approver", person: "Sunita", classes: ["Class I"], departments: ["Finance"] });
    expect(both.card?.title).toBe("Sunita Teacher Test holds Leave approver (Class I and Finance)");
    const whole = await run(tools, "change_responsibility", { ...DUTY, responsibility: "Leave approver", person: "Sunita" });
    expect(whole.card).toMatchObject({ title: "Sunita Teacher Test holds Leave approver (the whole school)", proposal: { classIds: [], departmentIds: [] } });
    expect((await run(tools, "change_responsibility", { ...DUTY, responsibility: "Leave approver", person: "Sunita", departments: ["Library"] })).output).toMatchObject({
      notFound: expect.stringContaining("Library"),
      departments: ["Finance", "Office"],
    });
    expect((await run(tools, "change_responsibility", { ...DUTY, responsibility: "In charge of a part of the school", person: "Sunita", departments: ["Finance"] })).output).toMatchObject({
      notProposed: expect.stringContaining("only Leave approver"),
    });
    // What someone holds reads its departments too.
    const holder = reads({ kinds: vi.fn(async () => [...KINDS, LEAVE]), held: vi.fn(async () => [...HELD, at(86, 61, "leave_approver", { departmentIds: [uid(91)] })]) });
    expect((await run(asAdmin(holder), "school_responsibilities", { ...READ, person: "Tarun" })).output).toMatchObject({
      holdsNow: expect.arrayContaining([expect.stringContaining("Leave approver (Finance)")]),
    });
  });

  // An end ends all of a row: naming one department or Class must never end the Leave approver's other places too.
  it("ends Tarun's (teacher) Leave approver for Class I and Finance only when the admin names just those or nothing: naming Finance, the Office or Class I alone ends nothing", async () => {
    const LEAVE: DutyKind = { code: "leave_approver", label: "Leave approver", builtIn: false, preset: true, archived: false, scope: "classes" };
    const holding = (row: Partial<DutyHeld>) => asAdmin(reads({ kinds: vi.fn(async () => [...KINDS, LEAVE]), held: vi.fn(async () => [...HELD, at(86, 61, "leave_approver", row)]) }));
    const tarun = holding({ classIds: [uid(11)], departmentIds: [uid(91)] });
    const end = (tools: AnyRahatTool[], over: object) => run(tools, "change_responsibility", { ...DUTY, do: "end", responsibility: "Leave approver", person: "Tarun", ...over });
    for (const over of [{ departments: ["Finance"] }, { departments: ["Office"] }, { classes: ["Class I"] }, { className: "Class I" }, { classes: ["Class I"], departments: ["Finance", "Office"] }]) {
      expect((await end(tarun, over)).card, JSON.stringify(over)).toBeUndefined();
    }
    expect((await end(tarun, { departments: ["Office"] })).output).toMatchObject({ notProposed: expect.stringContaining("Leave approver (Class I and Finance), not just what was named") });
    expect((await end(tarun, { departments: ["Atlantis"] })).output).toMatchObject({ notFound: expect.stringContaining("Atlantis") });
    const ends = { tool: "end_responsibility", proposal: { assignmentId: uid(86), what: "Leave approver (Class I and Finance)" } };
    expect((await end(tarun, { classes: ["Class I"], departments: ["finance"] })).card).toMatchObject(ends);
    expect((await end(tarun, {})).card).toMatchObject(ends);
    // A department switched off since can still be named to end the one held for it.
    expect((await end(holding({ departmentIds: [uid(93)] }), { departments: ["Library"] })).card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(86) } });
    // Only a Leave approver is held for departments.
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, do: "end", responsibility: "Head of department", person: "Sunita", departments: ["Finance"] })).output).toMatchObject({
      notProposed: expect.stringContaining("only Leave approver"),
    });
  });

  it("ends a responsibility a person holds, on its last day", async () => {
    const end = await run(asAdmin(), "change_responsibility", { ...DUTY, do: "end", responsibility: "Head of department", person: "Sunita" });
    expect(end.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(83), what: "Head of department (Mathematics)", on: "2026-11-05" } });
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, do: "end", responsibility: "Sports in-charge", person: "Tarun" })).output).toMatchObject({ notProposed: expect.stringContaining("does not hold") });
  });

  it("tells Sunita's two clubs apart, by the name of each, and ends only the one the admin names", async () => {
    const kinds = vi.fn(async () => [...KINDS, { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" } satisfies DutyKind]);
    const held = vi.fn(async () => [at(86, 62, "club_in_charge", { studentGroupId: uid(102), studentGroup: "Chess Club" }), at(87, 62, "club_in_charge", { studentGroupId: uid(103), studentGroup: "Nature Club" })]);
    const clubs = reads({ kinds, held });
    expect((await run(asAdmin(clubs), "school_responsibilities", { ...READ, person: "Sunita" })).output).toMatchObject({
      holdsNow: ["Club or activity in-charge (Chess Club) (from 1 Apr 2026)", "Club or activity in-charge (Nature Club) (from 1 Apr 2026)"],
    });
    const end = { ...DUTY, do: "end", responsibility: "Club or activity in-charge", person: "Sunita" };
    const which = await run(asAdmin(clubs), "change_responsibility", end);
    expect(which.card).toBeUndefined();
    expect(which.output).toMatchObject({ several: expect.any(String), held: ["Club or activity in-charge (Chess Club)", "Club or activity in-charge (Nature Club)"] });
    const nature = await run(asAdmin(clubs), "change_responsibility", { ...end, studentGroup: "nature club" });
    expect(nature.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(87), what: "Club or activity in-charge (Nature Club)", on: "2026-11-05" } });
    // The one she keeps is named on the card and in the reply (#1811's review).
    expect(nature.card).toMatchObject({ proposal: { keeps: ["Club or activity in-charge (Chess Club)"] } });
    expect(nature.output).toMatchObject({ keeps: "Sunita Teacher Test keeps Club or activity in-charge (Chess Club)." });
    // A club that is none of hers says what she does hold, never that she holds none.
    const robotics = await run(asAdmin(clubs), "change_responsibility", { ...end, studentGroup: "Robotics Club" });
    expect(robotics.card).toBeUndefined();
    expect(robotics.output).toEqual({ notProposed: "Sunita Teacher Test holds Club or activity in-charge (Chess Club) and Club or activity in-charge (Nature Club), not for Robotics Club: ask the admin which they mean." });
    const holding = (...rows: DutyHeld[]) => asAdmin(reads({ kinds, held: vi.fn(async () => rows) }));
    const chess = (over: Partial<DutyHeld> = {}) => at(86, 62, "club_in_charge", { studentGroupId: uid(102), studentGroup: "Chess Club", ...over });
    const ranRobotics = at(87, 62, "club_in_charge", { studentGroupId: uid(105), studentGroup: "Robotics Club", to: "2026-09-30" });
    // Also when what she holds ends by that day: she still holds it today.
    expect((await run(holding(chess({ to: "2026-12-31" })), "change_responsibility", { ...end, studentGroup: "Robotics Club", on: "2026-12-31" })).output).toMatchObject({ notProposed: expect.stringContaining("holds Club or activity in-charge (Chess Club), not for Robotics Club") });
    // Nor is one she ran until last month one she holds: it still names the club she runs now.
    expect((await run(holding(ranRobotics, chess()), "change_responsibility", { ...end, studentGroup: "Robotics Club" })).output).toEqual({ notProposed: "Sunita Teacher Test holds Club or activity in-charge (Chess Club), not for Robotics Club: ask the admin which they mean." });
    // With none she runs now, she holds none.
    expect((await run(holding(ranRobotics), "change_responsibility", { ...end, studentGroup: "Robotics Club" })).output).toMatchObject({ notProposed: "Sunita Teacher Test does not hold Club or activity in-charge for Robotics Club now." });
    // Tarun, who runs none, holds none.
    expect((await run(asAdmin(clubs), "change_responsibility", { ...end, person: "Tarun", studentGroup: "Chess Club" })).output).toMatchObject({ notProposed: expect.stringContaining("does not hold") });
  });

  it("moves the last day of a club Sunita has already left to an earlier one, though she runs another now", async () => {
    const kinds = vi.fn(async () => [...KINDS, { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" } satisfies DutyKind]);
    const held = vi.fn(async () => [
      at(87, 62, "club_in_charge", { studentGroupId: uid(105), studentGroup: "Robotics Club", to: "2026-09-30" }),
      at(86, 62, "club_in_charge", { studentGroupId: uid(102), studentGroup: "Chess Club" }),
    ]);
    const earlier = await run(asAdmin(reads({ kinds, held })), "change_responsibility", { ...DUTY, do: "end", person: "Sunita", studentGroup: "Robotics Club", on: "2026-09-15" });
    expect(earlier.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(87), on: "2026-09-15", keeps: ["Club or activity in-charge (Chess Club)"] } });
  });

  it("takes a club by its plain name when only one of hers has it: 'Chess' for the Chess Club, and 'Football' for the team when she runs the team alone; when she runs both Footballs it asks which", async () => {
    const kinds = vi.fn(async () => [...KINDS, { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" } satisfies DutyKind]);
    // The school has a Football club beside its Football team.
    const studentGroups = vi.fn(async (): Promise<DutyGroup[]> => [{ id: uid(110), kind: "club", name: "Football", colour: null, closedOn: null }, ...GROUPS]);
    const names: Record<string, number> = { "Chess Club": 102, "Football club": 110, "Football team": 104 };
    const runs = (...groups: string[]) => reads({ kinds, studentGroups, held: vi.fn(async () => groups.map((g, i) => at(86 + i, 62, "club_in_charge", { studentGroupId: uid(names[g]!), studentGroup: g }))) });
    const end = { ...DUTY, do: "end", responsibility: "Club or activity in-charge", person: "Sunita" };
    const ask = async (studentGroup: string, ...groups: string[]) => run(asAdmin(runs(...groups)), "change_responsibility", { ...end, studentGroup });
    expect((await ask("Chess", "Chess Club", "Football team")).card).toMatchObject({ proposal: { assignmentId: uid(86) } });
    expect((await ask("Football", "Chess Club", "Football team")).card).toMatchObject({ proposal: { assignmentId: uid(87) } });
    const both = await ask("Football", "Football club", "Football team");
    expect(both.card).toBeUndefined();
    expect(both.output).toMatchObject({ whichOne: expect.stringContaining("More than one"), called: ["Football (club)", "Football (team)"] });
    // The club is not the team.
    const club = await ask("Football club", "Chess Club", "Football team");
    expect(club.card).toBeUndefined();
    expect(club.output).toMatchObject({ notProposed: expect.stringContaining("not for Football club") });
  });

  it("ends the Chess Club for Sunita although Tarun runs a team called Chess, and the Football team although Tarun runs the Football club", async () => {
    const kinds = vi.fn(async () => CLUB_KINDS);
    const team = (id: number, name: string, kind: "club" | "team" = "team"): DutyGroup => ({ id: uid(id), kind, name, colour: null, closedOn: null });
    const studentGroups = vi.fn(async () => [team(111, "Chess"), team(110, "Football", "club"), team(112, "Chess Club Juniors", "club"), ...GROUPS]);
    const runs = (n: number, staff: number, groupId: number, name: string, over: Partial<DutyHeld> = {}) => at(n, staff, "club_in_charge", { studentGroupId: uid(groupId), studentGroup: name, ...over });
    const end = (studentGroup: string, held: DutyHeld[], on: string | null = null) => run(asAdmin(reads({ kinds, studentGroups, held: vi.fn(async () => held) })), "change_responsibility", { ...DUTY, do: "end", person: "Sunita", studentGroup, on });
    const tarun = [runs(91, 61, 111, "Chess"), runs(92, 61, 110, "Football club")];

    expect((await end("Chess", [...tarun, runs(86, 62, 102, "Chess Club")])).card).toMatchObject({ proposal: { assignmentId: uid(86), what: "Club or activity in-charge (Chess Club)" } });
    expect((await end("Football", [...tarun, runs(86, 62, 104, "Football team")])).card).toMatchObject({ proposal: { assignmentId: uid(86), what: "Club or activity in-charge (Football team)" } });
    // She ran the team until September and runs the club now: today it is the club,
    // and for a day in September, when both would change, Rahat asks.
    const both = [runs(86, 62, 102, "Chess Club"), runs(87, 62, 111, "Chess", { to: "2026-09-30" })];
    expect((await end("Chess", both)).card).toMatchObject({ proposal: { assignmentId: uid(86) } });
    expect((await end("Chess", both, "2026-09-15")).output).toMatchObject({ called: ["Chess (team)", "Chess Club (club)"] });
    // The one she ran is the one meant, not Tarun's, once she runs neither.
    expect((await end("Chess", [runs(91, 61, 102, "Chess Club"), runs(87, 62, 111, "Chess", { to: "2026-09-30" })])).output).toEqual({ notProposed: "Sunita Teacher Test does not hold Club or activity in-charge for Chess now." });
    // Hers only holds the name of somebody else's: that one is not taken for it.
    const juniors = await end("Chess Club", [runs(91, 61, 102, "Chess Club"), runs(86, 62, 112, "Chess Club Juniors")]);
    expect(juniors.card).toBeUndefined();
    expect(juniors.output).toMatchObject({ notProposed: expect.stringContaining("holds Club or activity in-charge (Chess Club Juniors), not for Chess Club") });
  });

  it("moves Sunita's past last day in the Drama Club that closed earlier, although a new Drama Club runs now", async () => {
    const drama = (id: number, closedOn: string | null): DutyGroup => ({ id: uid(id), kind: "club", name: "Drama Club", colour: null, closedOn });
    const held = vi.fn(async () => [at(86, 62, "club_in_charge", { studentGroupId: uid(113), studentGroup: "Drama Club", to: "2026-09-30" })]);
    const c = asAdmin(reads({ kinds: vi.fn(async () => CLUB_KINDS), held, studentGroups: vi.fn(async () => [drama(114, null), drama(113, "2026-10-01")]) }));
    const end = { ...DUTY, do: "end", person: "Sunita", studentGroup: "Drama Club" };
    expect((await run(c, "change_responsibility", { ...end, on: "2026-09-15" })).card).toMatchObject({ proposal: { assignmentId: uid(86), on: "2026-09-15", until: "2026-09-30" } });
    // With no day it is today, and she runs neither now.
    expect((await run(c, "change_responsibility", end)).output).toEqual({ notProposed: "Sunita Teacher Test does not hold Club or activity in-charge for Drama Club now." });
  });

  it("ends the one with no club when Sunita holds it with none and for the Chess Club too, and says she keeps the Chess Club", async () => {
    const kinds = vi.fn(async () => [...KINDS, { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" } satisfies DutyKind]);
    const held = vi.fn(async () => [at(86, 62, "club_in_charge"), at(87, 62, "club_in_charge", { studentGroupId: uid(102), studentGroup: "Chess Club" })]);
    const plain = await run(asAdmin(reads({ kinds, held })), "change_responsibility", { ...DUTY, do: "end", responsibility: "Club or activity in-charge", person: "Sunita" });
    expect(plain.card).toMatchObject({ proposal: { assignmentId: uid(86), what: "Club or activity in-charge", keeps: ["Club or activity in-charge (Chess Club)"] } });
  });

  it("takes a club's whole name with its kind after it, 46 letters at most, as Rahat writes it", async () => {
    const kinds = vi.fn(async () => [...KINDS, { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" } satisfies DutyKind]);
    const name = "Inter-school Football of the junior wings";
    const long = `${name.slice(0, 40)} club`;
    const groups = vi.fn(async (): Promise<DutyGroup[]> => [...GROUPS, { id: uid(110), kind: "club", name: name.slice(0, 40), colour: null, closedOn: null }, { id: uid(111), kind: "house", name: name.slice(0, 40), colour: null, closedOn: null }]);
    const held = vi.fn(async () => [at(86, 62, "club_in_charge", { studentGroupId: uid(110), studentGroup: long }), at(87, 62, "club_in_charge", { studentGroupId: uid(102), studentGroup: "Chess Club" })]);
    const c = asAdmin(reads({ kinds, held, studentGroups: groups }));
    const input = { ...DUTY, do: "end", responsibility: "Club or activity in-charge", person: "Sunita", studentGroup: long };
    expect(named(c, "change_responsibility").input.safeParse(input).success).toBe(true);
    expect((await run(c, "change_responsibility", input)).card).toMatchObject({ proposal: { assignmentId: uid(86) } });
  });

  const CLUB_KINDS = [
    ...KINDS.filter((k) => k.code !== "house_master"),
    { code: "house_master", label: "House master or mistress", builtIn: false, preset: true, archived: false, scope: "none" },
    { code: "club_in_charge", label: "Club or activity in-charge", builtIn: false, preset: true, archived: false, scope: "none" },
  ] satisfies DutyKind[];
  const inCharge = (held: DutyHeld[] = [], kinds: DutyKind[] = CLUB_KINDS) => asAdmin(reads({ kinds: vi.fn(async () => kinds), held: vi.fn(async () => held) }));

  it("puts Sunita in charge of the Chess Club when the admin names only her and the club", async () => {
    const chess = await run(inCharge(), "change_responsibility", { ...DUTY, person: "Sunita", studentGroup: "the chess club", on: "2026-11-09" });
    expect(chess.card).toMatchObject({
      tool: "give_responsibility",
      title: "Sunita Teacher Test holds Club or activity in-charge (Chess Club)",
      cannotUndo: true,
      proposal: { code: "club_in_charge", staffId: uid(62), studentGroupId: uid(102), studentGroup: "Chess Club", from: "2026-11-09" },
    });
    const house = await run(inCharge(), "change_responsibility", { ...DUTY, responsibility: "House master", person: "Tarun", studentGroup: "blue house" });
    expect(house.card).toMatchObject({ title: "Tarun Teacher Test holds House master or mistress (Udaigiri)", proposal: { code: "house_master", studentGroupId: uid(101) } });
  });

  it("gives a teacher who runs the Nature Club the Chess Club as well, and never the same club twice", async () => {
    const nature = inCharge([at(87, 62, "club_in_charge", { studentGroupId: uid(103), studentGroup: "Nature Club" })]);
    expect((await run(nature, "change_responsibility", { ...DUTY, person: "Sunita", studentGroup: "Chess Club" })).card).toMatchObject({ proposal: { studentGroupId: uid(102) } });
    const again = await run(nature, "change_responsibility", { ...DUTY, person: "Sunita", studentGroup: "Nature Club" });
    expect(again.card).toBeUndefined();
    expect(again.output).toMatchObject({ notProposed: "Sunita Teacher Test already holds Club or activity in-charge (Nature Club)." });
  });

  it("asks which house, club or team when none is named, and never puts anyone in charge of a closed one", async () => {
    expect((await run(inCharge(), "change_responsibility", { ...DUTY, responsibility: "House master", person: "Tarun" })).output).toMatchObject({ whichOne: expect.stringContaining("Ask the admin which house"), called: ["Udaigiri (house)"] });
    expect((await run(inCharge(), "change_responsibility", { ...DUTY, responsibility: "Club or activity in-charge", person: "Tarun" })).output).toMatchObject({
      whichOne: expect.stringContaining("Ask the admin which club or team"),
      called: ["Chess Club (club)", "Nature Club (club)", "Football (team)"],
    });
    const closed = await run(inCharge(), "change_responsibility", { ...DUTY, person: "Tarun", studentGroup: "Robotics" });
    expect(closed.card).toBeUndefined();
    expect(closed.output).toMatchObject({ notProposed: expect.stringContaining("Robotics Club is closed") });
    expect((await run(inCharge(), "change_responsibility", { ...DUTY, person: "Tarun", studentGroup: "Drama Club" })).output).toMatchObject({ notFound: expect.stringContaining("Drama Club") });
  });

  it("says on the card whether Sunita gets the Football club or the Football team, and never one for the other", async () => {
    const football = { id: uid(110), kind: "club" as const, name: "Football", colour: null, closedOn: null };
    const long = "Inter-school Football of the junior wing";
    const withBoth = (groups: DutyGroup[]) => asAdmin(reads({ kinds: vi.fn(async () => CLUB_KINDS), held: vi.fn(async () => []), studentGroups: vi.fn(async () => [...GROUPS, ...groups]) }));
    const give = (groups: DutyGroup[], studentGroup: string) => run(withBoth(groups), "change_responsibility", { ...DUTY, person: "Sunita", studentGroup });
    expect((await give([football], "Football club")).card).toMatchObject({ title: "Sunita Teacher Test holds Club or activity in-charge (Football club)", proposal: { studentGroupId: football.id, studentGroup: "Football club" } });
    expect((await give([football], "Football team")).card).toMatchObject({ title: "Sunita Teacher Test holds Club or activity in-charge (Football team)" });
    // The longest name takes its kind as well.
    expect((await give([{ ...football, name: long }, { ...football, id: uid(111), kind: "house", name: long }], `the ${long} club`)).card).toMatchObject({ proposal: { studentGroup: `${long} club` } });
    // Said with no kind, Rahat asks: also when one is called Chess and the other
    // Chess Club, and when she runs one of the two already.
    const runsTeam = asAdmin(reads({ kinds: vi.fn(async () => CLUB_KINDS), held: vi.fn(async () => [at(86, 62, "club_in_charge", { studentGroupId: uid(104), studentGroup: "Football team" })]), studentGroups: vi.fn(async () => [...GROUPS, football]) }));
    for (const [asked, called] of [
      [await run(runsTeam, "change_responsibility", { ...DUTY, person: "Sunita", studentGroup: "Football" }), ["Football (team)", "Football (club)"]],
      [await give([{ ...football, id: uid(111), kind: "team", name: "Chess" }], "Chess"), ["Chess (team)", "Chess Club (club)"]],
    ] as const) {
      expect(asked.card).toBeUndefined();
      expect(asked.output).toMatchObject({ whichOne: expect.stringContaining("Ask which they mean"), called });
    }
    const none = await give([], "the Football club");
    expect(none.card).toBeUndefined();
    expect(none.output).toMatchObject({ whichOne: 'No club is called "the Football club". Ask whether this is the one they mean.', called: ["Football (team)"] });
  });

  it("never gives a job that isn't for a house, club or team as if it were", async () => {
    const sports = await run(inCharge(), "change_responsibility", { ...DUTY, responsibility: "Sports in-charge", person: "Tarun", studentGroup: "Football" });
    expect(sports.card).toBeUndefined();
    expect(sports.output).toMatchObject({ notProposed: "Whoever is in charge of Football holds Club or activity in-charge, not Sports in-charge: ask the admin which they mean." });
    const stopped = CLUB_KINDS.map((k) => (k.code === "club_in_charge" ? { ...k, archived: true } : k));
    expect((await run(inCharge([], stopped), "change_responsibility", { ...DUTY, person: "Tarun", studentGroup: "Football" })).output).toMatchObject({ notProposed: expect.stringContaining("stopped using Club or activity in-charge") });
  });

  it("keeps the school's list: adds a new one, removes one nobody held, stops and uses again", async () => {
    const add = await run(asAdmin(), "change_responsibility_list", { ...LIST, responsibility: "Debate club in-charge" });
    expect(add.card).toMatchObject({ tool: "add_responsibility_kind", cannotUndo: false, proposal: { schoolId: uid(1), label: "Debate club in-charge" } });
    expect((await run(asAdmin(), "change_responsibility_list", { ...LIST, responsibility: "quiz club" })).output).toMatchObject({ notProposed: expect.stringContaining("already has") });
    expect((await run(asAdmin(), "change_responsibility_list", { ...LIST, responsibility: "Class teacher" })).card).toBeUndefined();

    const remove = await run(asAdmin(), "change_responsibility_list", { do: "remove", responsibility: "Quiz club" });
    expect(remove.card).toMatchObject({ tool: "remove_responsibility_kind", cannotUndo: true, proposal: { code: "quiz_club" } });
    expect((await run(asAdmin(), "change_responsibility_list", { do: "remove", responsibility: "Sports in-charge" })).output).toMatchObject({ notProposed: expect.stringContaining("holds or has held") });
    expect((await run(asAdmin(), "change_responsibility_list", { do: "remove", responsibility: "Head of department" })).output).toMatchObject({ notProposed: expect.stringContaining("stopped, not removed") });

    const stop = await run(asAdmin(), "change_responsibility_list", { do: "stop", responsibility: "Head of department" });
    expect(stop.card).toMatchObject({ tool: "responsibility_in_use", title: "Stop using Head of department", cannotUndo: false, proposal: { code: "head_of_department", inUse: false } });
    const again = await run(asAdmin(), "change_responsibility_list", { do: "use_again", responsibility: "House master" });
    expect(again.card).toMatchObject({ title: "Use House master or mistress again", proposal: { inUse: true } });
    expect((await run(asAdmin(), "change_responsibility_list", { do: "use_again", responsibility: "Quiz club" })).output).toMatchObject({ notProposed: "Quiz club is in use already." });
  });
});

describe("the school's houses, clubs and teams, as the Rahat bar reads them to put someone in charge", () => {
  it("keeps a house's colour and the day a club closed, reads this school alone, and never takes a failed read for a school with none", async () => {
    const db = createMockSupabase({
      responses: {
        "student_groups.select": {
          data: [
            { id: "g1", kind: "house", name: "Udaigiri", colour: "blue", closed_on: null },
            { id: "g2", kind: "club", name: "Robotics Club", colour: null, closed_on: "2026-10-01" },
          ],
        },
      },
    });
    const read = (on: unknown) => REAL_SETUP_DUTY_READS.studentGroups({ ...ctxFor(ADMIN), db: on as ServerSupabase });
    expect(await read(db)).toEqual([
      { id: "g1", kind: "house", name: "Udaigiri", colour: "blue", closedOn: null },
      { id: "g2", kind: "club", name: "Robotics Club", colour: null, closedOn: "2026-10-01" },
    ]);
    expect(db.callsFor("student_groups").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", uid(1)]]);
    await expect(read(createMockSupabase({ responses: { "student_groups.select": { data: null, error: { message: "boom" } } } }))).rejects.toThrow();
  });
});
