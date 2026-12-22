import { describe, expect, it, vi } from "vitest";
import { setupDutyRuntimes, type SetupDutyActions } from "../changes/setup-responsibilities-run";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSession } from "./setup";
import { setupDutyTools, type DutyHeld, type DutyKind, type SetupDutyReads } from "./setup-responsibilities";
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
const at = (n: number, staff: number, code: string, over: Partial<DutyHeld> = {}): DutyHeld => ({ id: uid(n), staffId: uid(staff), code, sectionId: null, classId: null, subjectId: null, classIds: null, from: "2026-04-01", to: null, ...over });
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
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupDutyReads = reads()) => setupDutyTools(ctxFor(ADMIN), r);

const READ = { session: null, section: null, person: null };
const CT = { do: "set", session: null, section: null, person: null, on: null };
const DUTY = { do: "give", session: null, responsibility: null, person: null, section: null, className: null, subject: null, classes: null, on: null };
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
    expect((await give({ section: "4-A" })).output).toEqual({ notProposed: "Leave approver can't be limited to 4-A: it is given for Classes or for the whole school, so ask the admin which Classes." });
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

  it("ends a responsibility a person holds, on its last day", async () => {
    const end = await run(asAdmin(), "change_responsibility", { ...DUTY, do: "end", responsibility: "Head of department", person: "Sunita" });
    expect(end.card).toMatchObject({ tool: "end_responsibility", proposal: { assignmentId: uid(83), what: "Head of department (Mathematics)", on: "2026-11-05" } });
    expect((await run(asAdmin(), "change_responsibility", { ...DUTY, do: "end", responsibility: "Sports in-charge", person: "Tarun" })).output).toMatchObject({ notProposed: expect.stringContaining("does not hold") });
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
