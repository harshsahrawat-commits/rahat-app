import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion } from "./index";
import { REMOVAL_LINE } from "./setup";
import {
  addResponsibilityKindChange,
  dayBefore,
  ENDED_STAYS_LINE,
  endResponsibilityChange,
  giveClassTeacherChange,
  giveResponsibilityChange,
  handOverClassTeacherChange,
  HELD_STAYS_LINE,
  removeResponsibilityKindChange,
  responsibilityInUseChange,
  SETUP_DUTY_CHANGES,
  whereWords,
  type ClassTeacherHandOver,
  type ResponsibilityGive,
} from "./setup-responsibilities";
import { setupDutyRuntimes, type SetupDutyActions, type SetupDutyNow } from "./setup-responsibilities-run";
import { SETUP_WORDS } from "./setup-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const SCHOOL = uid(1);

const GIVE_CT = { sectionId: uid(41), label: "4-B", session: "2026-27", staffId: uid(62), person: "Sunita Teacher Test", from: "2026-11-09" };
const HAND_OVER: ClassTeacherHandOver = {
  sectionId: uid(41),
  label: "4-A",
  session: "2026-27",
  fromAssignmentId: uid(81),
  fromPerson: "Tarun Teacher Test",
  fromStarted: "2026-04-01",
  staffId: uid(62),
  person: "Sunita Teacher Test",
  from: "2026-11-09",
};
const NOWHERE = { sectionId: null, section: null, classId: null, className: null, subjectId: null, subject: null, classIds: [], classNames: [], forClasses: false };
const HOD: ResponsibilityGive = { code: "head_of_department", responsibility: "Head of department", staffId: uid(62), person: "Sunita Teacher Test", ...NOWHERE, subjectId: uid(71), subject: "Mathematics", from: "2026-11-05" };
const IN_CHARGE: ResponsibilityGive = { ...HOD, code: "in_charge", responsibility: "In charge of a part of the school", subjectId: null, subject: null, classIds: [uid(11), uid(12)], classNames: ["Class I", "Class II"], forClasses: true };
const CHESS: ResponsibilityGive = { ...HOD, code: "club_in_charge", responsibility: "Club or activity in-charge", subjectId: null, subject: null, studentGroupId: uid(102), studentGroup: "Chess Club" };
const END = { assignmentId: uid(81), what: "Class teacher of 4-A", person: "Tarun Teacher Test", from: "2026-04-01", on: "2026-11-05" };
const KIND = { schoolId: SCHOOL, code: "sports_in_charge", label: "Sports in-charge" };

function actions(over: Partial<SetupDutyActions> = {}): SetupDutyActions {
  return {
    assignResponsibility: vi.fn(async () => ({ ok: true as const, id: uid(82) })),
    replaceClassTeacher: vi.fn(async () => ({ ok: true as const, id: uid(83) })),
    endResponsibility: vi.fn(async () => ({ ok: true as const, id: uid(81) })),
    addResponsibilityKind: vi.fn(async () => ({ ok: true as const, id: uid(91) })),
    removeResponsibilityKind: vi.fn(async () => ({ ok: true as const, id: uid(91) })),
    setResponsibilityKindInUse: vi.fn(async () => ({ ok: true as const, id: uid(91) })),
    ...over,
  };
}
const now = (over: Partial<SetupDutyNow> = {}): SetupDutyNow => ({
  classTeacher: vi.fn(async () => uid(81)),
  kind: vi.fn(async () => ({ archived: false })),
  ...over,
});

describe("School set-up's cards for Class teachers and responsibilities", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_DUTY_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_DUTY_CHANGES).toHaveLength(7);
  });

  it("read what each one does, and say before the tap what can't come back", () => {
    expect(giveClassTeacherChange.lines(GIVE_CT)).toEqual(["Sunita Teacher Test is Class teacher of 4-B in 2026-27 from 9 Nov 2026", HELD_STAYS_LINE]);
    expect(handOverClassTeacherChange.lines(HAND_OVER)).toEqual([
      "Sunita Teacher Test takes over as Class teacher of 4-A from 9 Nov 2026",
      "Tarun Teacher Test's last day as its Class teacher is 8 Nov 2026.",
      HELD_STAYS_LINE,
    ]);
    expect(giveResponsibilityChange.lines(HOD)).toEqual(["Sunita Teacher Test holds Head of department (Mathematics) from 5 Nov 2026", HELD_STAYS_LINE]);
    expect(giveResponsibilityChange.lines(IN_CHARGE)[0]).toBe("Sunita Teacher Test holds In charge of a part of the school (Class I and Class II) from 5 Nov 2026");
    expect(giveResponsibilityChange.lines({ ...IN_CHARGE, classIds: [], classNames: [] })[0]).toContain("(the whole school)");
    // One in charge of a club is given it by its name (22 December 2026).
    expect(giveResponsibilityChange.lines(CHESS)[0]).toBe("Sunita Teacher Test holds Club or activity in-charge (Chess Club) from 5 Nov 2026");
    expect(endResponsibilityChange.lines(END)).toEqual(["Tarun Teacher Test stops as Class teacher of 4-A", "Their last day is 5 Nov 2026; they have held it since 1 Apr 2026.", ENDED_STAYS_LINE]);
    // A last day still ahead, such as the session's last day an import gives, moves earlier (#647).
    expect(endResponsibilityChange.lines({ ...END, until: "2027-03-31" })[2]).toBe("It was set to end on 31 Mar 2027.");
    // What else of the job they hold goes on, so the admin does not think it is all over (#1611's review).
    expect(endResponsibilityChange.lines({ ...END, keeps: ["Quiz club (Class I)", "Quiz club from 1 Jan 2027"] })[2]).toBe("They keep Quiz club (Class I) and Quiz club from 1 Jan 2027.");
    expect(addResponsibilityKindChange.lines({ schoolId: SCHOOL, label: "Sports in-charge" })[0]).toBe("Sports in-charge joins the school's list of responsibilities");
    expect(removeResponsibilityKindChange.lines(KIND).at(-1)).toBe(REMOVAL_LINE);
    expect(responsibilityInUseChange.lines({ ...KIND, inUse: false })[0]).toBe("Stop using Sports in-charge");
    expect(responsibilityInUseChange.lines({ ...KIND, inUse: true })[0]).toBe("Sports in-charge is in use again");
  });

  it("refuses a card for a job given for Classes that carries one Class outside its list, which would reach the whole school", async () => {
    const a = actions();
    const run = setupDutyRuntimes(a, now());
    for (const beside of [{ classId: uid(14), className: "Class IV" }, { sectionId: uid(41), section: "4-A" }, { subjectId: uid(71), subject: "Mathematics" }, { studentGroupId: uid(102), studentGroup: "Chess Club" }]) {
      const lost = { ...IN_CHARGE, classIds: [], classNames: [], ...beside };
      expect(await run.give_responsibility!.carryOut(lost, CTX), JSON.stringify(beside)).toMatchObject({ ok: false });
    }
    expect(a.assignResponsibility).not.toHaveBeenCalled();
  });

  it("works out the day before and where a responsibility applies", () => {
    expect(dayBefore("2026-03-01")).toBe("2026-02-28");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    expect(whereWords({ section: "4-A", className: null, subject: "English", classNames: [], forClasses: false })).toEqual(["4-A", "English"]);
    expect(whereWords({ section: null, className: null, subject: null, classNames: ["Class III"], forClasses: true, departmentNames: ["Finance"] })).toEqual(["Class III and Finance"]);
    expect(whereWords({ section: null, className: null, subject: null, classNames: [], forClasses: true, departmentNames: [] })).toEqual(["the whole school"]);
  });

  it("lets the admin edit the days, never a hand-over on or before the Class teacher it has started, or an end before the start", () => {
    expect(draftFrom(handOverClassTeacherChange, HAND_OVER)).toEqual({ from: "2026-11-09" });
    expect(editedVersion(handOverClassTeacherChange, HAND_OVER, { from: "2026-11-16" })).toMatchObject({ from: "2026-11-16" });
    expect(editedVersion(handOverClassTeacherChange, HAND_OVER, { from: "2026-04-01" })).toBeNull();
    expect(editedVersion(endResponsibilityChange, END, { on: "2026-03-31" })).toBeNull();
    expect(editedVersion(addResponsibilityKindChange, { schoolId: SCHOOL, label: "Sports" }, { label: "Sports in-charge" })).toMatchObject({ label: "Sports in-charge" });
  });

  it("gives, hands over and ends through the Staff page's own actions", async () => {
    const a = actions();
    const run = setupDutyRuntimes(a, now());
    expect(await run.give_class_teacher!.carryOut(GIVE_CT, CTX)).toMatchObject({ ok: true, summary: "Sunita Teacher Test is Class teacher of 4-B from 9 Nov 2026" });
    expect(a.assignResponsibility).toHaveBeenCalledWith("dev-school", { staffId: uid(62), code: "class_teacher", sectionId: uid(41), from: "2026-11-09" });
    expect(await run.hand_over_class_teacher!.carryOut(HAND_OVER, CTX)).toMatchObject({ ok: true, summary: "Sunita Teacher Test took over 4-A as Class teacher from 9 Nov 2026, after Tarun Teacher Test" });
    expect(a.replaceClassTeacher).toHaveBeenCalledWith("dev-school", { sectionId: uid(41), staffId: uid(62), from: "2026-11-09" });
    expect(await run.give_responsibility!.carryOut(IN_CHARGE, CTX)).toMatchObject({ ok: true });
    expect(a.assignResponsibility).toHaveBeenLastCalledWith("dev-school", { staffId: uid(62), code: "in_charge", sectionId: null, classLevelId: null, subjectId: null, classLevelIds: [uid(11), uid(12)], from: "2026-11-05" });
    await run.give_responsibility!.carryOut(HOD, CTX);
    expect(a.assignResponsibility).toHaveBeenLastCalledWith("dev-school", expect.objectContaining({ subjectId: uid(71), classLevelIds: null }));
    // Whoever is put in charge of a club has that club, not the bare job.
    expect(await run.give_responsibility!.carryOut(CHESS, CTX)).toMatchObject({ ok: true, summary: "Sunita Teacher Test holds Club or activity in-charge (Chess Club) from 5 Nov 2026" });
    expect(a.assignResponsibility).toHaveBeenLastCalledWith("dev-school", expect.objectContaining({ code: "club_in_charge", studentGroupId: uid(102) }));
    // A Leave approver for Finance passes its department to the Staff page's action (audit F-059).
    await run.give_responsibility!.carryOut({ ...IN_CHARGE, code: "leave_approver", responsibility: "Leave approver", classIds: [], classNames: [], departmentIds: [uid(95)], departmentNames: ["Finance"] }, CTX);
    expect(a.assignResponsibility).toHaveBeenLastCalledWith("dev-school", expect.objectContaining({ code: "leave_approver", classLevelIds: [], departmentIds: [uid(95)] }));
    expect(await run.end_responsibility!.carryOut(END, CTX)).toMatchObject({ ok: true, summary: "Ended Tarun Teacher Test's time as Class teacher of 4-A on 5 Nov 2026", before: { validTo: null } });
    expect(a.endResponsibility).toHaveBeenCalledWith("dev-school", uid(81), "2026-11-05");
    // One with a last day still ahead records the day it had (#647).
    expect(await run.end_responsibility!.carryOut({ ...END, until: "2027-03-31" }, CTX)).toMatchObject({ ok: true, before: { validTo: "2027-03-31" }, after: { validTo: "2026-11-05" } });
  });

  it("checks a hand-over against the Section's Class teacher on the card's own day (#647)", async () => {
    const classTeacher = vi.fn(async () => uid(81));
    await setupDutyRuntimes(actions(), now({ classTeacher })).hand_over_class_teacher!.carryOut(HAND_OVER, CTX);
    expect(classTeacher).toHaveBeenCalledWith(CTX.db, uid(41), "2026-11-09");
  });

  it("refuses a hand-over when the Section's Class teacher changed since the card", async () => {
    const a = actions();
    expect(await setupDutyRuntimes(a, now({ classTeacher: vi.fn(async () => uid(84)) })).hand_over_class_teacher!.carryOut(HAND_OVER, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    expect(await setupDutyRuntimes(a, now({ classTeacher: vi.fn(async () => null) })).hand_over_class_teacher!.carryOut(HAND_OVER, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(a.replaceClassTeacher).not.toHaveBeenCalled();
  });

  it("says in words when the page's own action refuses", async () => {
    const a = actions({ assignResponsibility: vi.fn(async () => ({ ok: false as const, error: "They already hold this." })) });
    expect(await setupDutyRuntimes(a, now()).give_responsibility!.carryOut(HOD, CTX)).toEqual({ ok: false, reason: "refused", words: SETUP_WORDS.refused("They already hold this.") });
  });

  it("adds a responsibility to the list and removes it again on Undo, unless someone was given it since", async () => {
    const a = actions();
    const done = await setupDutyRuntimes(a, now()).add_responsibility_kind!.carryOut({ schoolId: SCHOOL, label: "Sports in-charge" }, CTX);
    expect(a.addResponsibilityKind).toHaveBeenCalledWith("dev-school", { label: "Sports in-charge" });
    expect(done).toMatchObject({ ok: true, summary: "Added Sports in-charge to the school's responsibilities", undoWith: { code: "sports_in_charge" } });
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupDutyRuntimes(a, now()).add_responsibility_kind!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeResponsibilityKind).toHaveBeenCalledWith("dev-school", "sports_in_charge");

    const held = actions({ removeResponsibilityKind: vi.fn(async () => ({ ok: false as const, error: "Someone holds or has held that responsibility, so it stays on the list." })) });
    expect(await setupDutyRuntimes(held, now()).add_responsibility_kind!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const trouble = actions({ removeResponsibilityKind: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.tryAgain })) });
    expect(await setupDutyRuntimes(trouble, now()).add_responsibility_kind!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.tryAgain });
  });

  it("removes one from the list through the page's own remove", async () => {
    const a = actions();
    expect(await setupDutyRuntimes(a, now()).remove_responsibility_kind!.carryOut(KIND, CTX)).toMatchObject({ ok: true, summary: "Removed Sports in-charge from the school's responsibilities" });
    expect(a.removeResponsibilityKind).toHaveBeenCalledWith("dev-school", "sports_in_charge");
  });

  it("stops using one only while it is in use, and puts it back on Undo unless it changed since", async () => {
    const a = actions();
    const stop = { ...KIND, inUse: false };
    const done = await setupDutyRuntimes(a, now({ kind: vi.fn(async () => ({ archived: false })) })).responsibility_in_use!.carryOut(stop, CTX);
    expect(a.setResponsibilityKindInUse).toHaveBeenCalledWith("dev-school", "sports_in_charge", false);
    expect(done).toMatchObject({ ok: true, summary: "Stopped using Sports in-charge" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupDutyRuntimes(a, now({ kind: vi.fn(async () => ({ archived: true })) })).responsibility_in_use!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.setResponsibilityKindInUse).toHaveBeenLastCalledWith("dev-school", "sports_in_charge", true);
    // Used again since, or gone: left as it is.
    for (const k of [{ archived: false }, null]) {
      const b = actions();
      expect(await setupDutyRuntimes(b, now({ kind: vi.fn(async () => k) })).responsibility_in_use!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(b.setResponsibilityKindInUse).not.toHaveBeenCalled();
    }
    // Stopped already since the card was made: refused.
    expect(await setupDutyRuntimes(actions(), now({ kind: vi.fn(async () => ({ archived: true })) })).responsibility_in_use!.carryOut(stop, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
  });
});
