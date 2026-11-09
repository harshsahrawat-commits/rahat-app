import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion } from "./index";
import {
  addGroupSectionChange,
  ASSIGN_STAYS_LINE,
  assignTeacherChange,
  CHILDREN_STAY_LINE,
  CLOSE_LINE,
  closeGroupChange,
  END_STAYS_LINE,
  endTeachingChange,
  groupChildrenChange,
  makeGroupChange,
  SECTION_STAYS_LINE,
  SETUP_TEACHING_CHANGES,
  type GroupChildren,
  type GroupClose,
  type GroupMake,
  type TeacherAssign,
  type TeachingEnd,
} from "./setup-teaching";
import { setupTeachingRuntimes, teachingNow, type GroupNow, type SetupTeachingActions, type SetupTeachingNow } from "./setup-teaching-run";
import { SETUP_WORDS } from "./setup-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

const MAKE: GroupMake = {
  sessionId: uid(26),
  session: "2026-27",
  subjectId: uid(71),
  subject: "Sanskrit",
  name: "Sanskrit for Class IX",
  sections: [
    { id: uid(41), label: "9-A" },
    { id: uid(42), label: "9-B" },
  ],
  className: "Class IX",
};
const ADD = { groupId: uid(51), group: "Sanskrit for Class IX", subject: "Sanskrit", sectionId: uid(43), label: "9-C" };
const CLOSE: GroupClose = { groupId: uid(51), group: "Sanskrit for Class IX", subject: "Sanskrit", sections: ["9-A", "9-B"], teacherIds: [uid(61)], teachers: ["Sunita Teacher Test"] };
// The Olympiad batch: Aarav joins, Kabir leaves, Diya stays, and one child who moved out of its Sections leaves too.
const CHILDREN: GroupChildren = {
  groupId: uid(51),
  group: "Maths Olympiad",
  subject: "Mathematics",
  from: "2026-11-09",
  join: [{ id: uid(91), name: "Aarav Sharma", label: "9-A" }],
  leave: [{ id: uid(93), name: "Kabir Test", label: "9-B" }],
  stay: [uid(92)],
  gone: 1,
  before: [uid(92), uid(93), uid(94)],
};
const ASSIGN: TeacherAssign = { groupId: uid(52), what: "Mathematics for 8-A", staffId: uid(62), teacher: "Tarun Teacher Test", from: "2026-11-09", others: ["Sunita Teacher Test"] };
const END: TeachingEnd = { assignmentId: uid(81), what: "Mathematics for 4-A", teacher: "Tarun Teacher Test", from: "2026-04-01", on: "2026-11-05" };

function actions(over: Partial<SetupTeachingActions> = {}): SetupTeachingActions {
  return {
    createGroup: vi.fn(async () => ({ ok: true as const, id: uid(51) })),
    addGroupSection: vi.fn(async () => ({ ok: true as const, id: uid(51) })),
    closeGroup: vi.fn(async () => ({ ok: true as const, id: uid(51) })),
    setGroupChildren: vi.fn(async () => ({ ok: true as const, added: 1, left: 2 })),
    assignTeacher: vi.fn(async () => ({ ok: true as const, id: uid(82) })),
    endAssignment: vi.fn(async () => ({ ok: true as const, id: uid(81) })),
    ...over,
  };
}

const MADE: GroupNow = { closedOn: null, sectionIds: [uid(42), uid(41)], assignments: [] };
const now = (group: GroupNow | null, today = "2026-11-05", children: string[] = []): SetupTeachingNow => ({ group: vi.fn(async () => group), children: vi.fn(async () => children), today: () => today });

describe("School set-up's cards for who teaches what", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_TEACHING_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_TEACHING_CHANGES).toHaveLength(6);
  });

  it("read what each one does, and say before the tap what can't come back", () => {
    expect(makeGroupChange.lines(MAKE)).toEqual([
      "Sanskrit for Class IX: Sanskrit in 2026-27",
      "Its children come from 9-A and 9-B.",
      "It has no teacher yet: give it one by asking Rahat, or under Who teaches what.",
    ]);
    expect(addGroupSectionChange.lines(ADD)).toEqual(["9-C becomes part of Sanskrit for Class IX (Sanskrit)", SECTION_STAYS_LINE]);
    expect(closeGroupChange.lines(CLOSE)).toEqual(["Sanskrit for Class IX: Sanskrit, from 9-A and 9-B", "Sunita Teacher Test's teaching of it ends today.", CLOSE_LINE]);
    expect(closeGroupChange.lines({ ...CLOSE, teacherIds: [], teachers: [] })[1]).toBe("Nobody teaches it now.");
    expect(assignTeacherChange.lines(ASSIGN)).toEqual(["Tarun Teacher Test teaches Mathematics for 8-A from 9 Nov 2026", "Sunita Teacher Test teaches it too, and goes on teaching it.", ASSIGN_STAYS_LINE]);
    expect(assignTeacherChange.lines({ ...ASSIGN, others: ["A", "B"] })[1]).toBe("A and B teach it too, and go on teaching it.");
    expect(assignTeacherChange.lines({ ...ASSIGN, others: [] })).toHaveLength(2);
    expect(endTeachingChange.lines(END)).toEqual([
      "Tarun Teacher Test stops teaching Mathematics for 4-A",
      "Their last day teaching it is 5 Nov 2026; they have taught it since 1 Apr 2026.",
      END_STAYS_LINE,
    ]);
    // A last day still ahead, such as the session's last day an import gives, moves earlier (#647).
    expect(endTeachingChange.lines({ ...END, until: "2027-03-31" })[2]).toBe("It was set to end on 31 Mar 2027.");
    expect(endTeachingChange.lines({ ...END, until: null })).toHaveLength(3);
  });

  it("lets the admin edit a group's name, a teacher's first day and a last day, never one before the start", () => {
    expect(draftFrom(makeGroupChange, MAKE)).toEqual({ name: "Sanskrit for Class IX" });
    expect(editedVersion(makeGroupChange, MAKE, { name: "Sanskrit, Class IX" })).toMatchObject({ name: "Sanskrit, Class IX", sections: MAKE.sections });
    expect(editedVersion(assignTeacherChange, ASSIGN, { from: "2026-11-10" })).toMatchObject({ from: "2026-11-10" });
    expect(editedVersion(endTeachingChange, END, { on: "2026-11-30" })).toMatchObject({ on: "2026-11-30" });
    expect(editedVersion(endTeachingChange, END, { on: "2026-03-31" })).toBeNull();
  });

  it("makes a group through the page's own action, and closes it again on Undo", async () => {
    const a = actions();
    const done = await setupTeachingRuntimes(a, now(MADE)).make_teaching_group!.carryOut(MAKE, CTX);
    expect(a.createGroup).toHaveBeenCalledWith("dev-school", { sessionId: uid(26), subjectId: uid(71), name: "Sanskrit for Class IX", sectionIds: [uid(41), uid(42)] });
    expect(done).toMatchObject({ ok: true, summary: "Made the teaching group Sanskrit for Class IX (Sanskrit), from 9-A and 9-B" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toEqual({ groupId: uid(51), sectionIds: [uid(41), uid(42)] });

    expect(await setupTeachingRuntimes(a, now(MADE)).make_teaching_group!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.closeGroup).toHaveBeenCalledWith("dev-school", uid(51));
  });

  it("leaves a group made by a card as it is when a teacher or another Section was given it since, or it closed", async () => {
    const undoWith = { groupId: uid(51), sectionIds: [uid(41), uid(42)] };
    for (const since of [
      { ...MADE, assignments: [{ staffId: uid(61), validTo: null }] },
      { ...MADE, sectionIds: [...MADE.sectionIds, uid(43)] },
      { ...MADE, closedOn: "2026-11-05" },
      null,
    ]) {
      const a = actions();
      expect(await setupTeachingRuntimes(a, now(since)).make_teaching_group!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.closeGroup).not.toHaveBeenCalled();
    }
    // The sign-in, not a change: said so.
    const trouble = actions({ closeGroup: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.tryAgain })) });
    expect(await setupTeachingRuntimes(trouble, now(MADE)).make_teaching_group!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.tryAgain });
    expect(await setupTeachingRuntimes(actions(), now(MADE)).make_teaching_group!.undo({ after: {}, undoWith: {} }, CTX)).toEqual({ ok: false, words: SETUP_WORDS.lost });
  });

  it("adds a Section, gives a teacher a group and ends a teaching, each through the page's own action", async () => {
    const a = actions();
    const run = setupTeachingRuntimes(a, now(MADE));
    expect(await run.add_group_section!.carryOut(ADD, CTX)).toMatchObject({ ok: true, summary: "Added 9-C to Sanskrit for Class IX" });
    expect(a.addGroupSection).toHaveBeenCalledWith("dev-school", uid(51), uid(43));
    expect(await run.assign_teacher!.carryOut(ASSIGN, CTX)).toMatchObject({ ok: true, summary: "Tarun Teacher Test teaches Mathematics for 8-A from 9 Nov 2026", after: { assignmentId: uid(82) } });
    expect(a.assignTeacher).toHaveBeenCalledWith("dev-school", { groupId: uid(52), staffId: uid(62), from: "2026-11-09" });
    expect(await run.end_teaching!.carryOut(END, CTX)).toMatchObject({ ok: true, summary: "Ended Tarun Teacher Test's teaching of Mathematics for 4-A on 5 Nov 2026", before: { validTo: null } });
    expect(a.endAssignment).toHaveBeenCalledWith("dev-school", uid(81), "2026-11-05");
    // One with a last day still ahead records the day it had (#647).
    expect(await run.end_teaching!.carryOut({ ...END, until: "2027-03-31" }, CTX)).toMatchObject({ ok: true, before: { validTo: "2027-03-31" } });
  });

  it("says in words when the page's own action refuses", async () => {
    const a = actions({ assignTeacher: vi.fn(async () => ({ ok: false as const, error: "They already teach this group." })) });
    expect(await setupTeachingRuntimes(a, now(MADE)).assign_teacher!.carryOut(ASSIGN, CTX)).toEqual({ ok: false, reason: "refused", words: SETUP_WORDS.refused("They already teach this group.") });
  });

  it("closes a group only while it is open and taught by exactly the teachers the card named", async () => {
    const taught: GroupNow = { closedOn: null, sectionIds: [uid(41), uid(42)], assignments: [{ staffId: uid(61), validTo: null }, { staffId: uid(63), validTo: "2026-10-31" }] };
    const a = actions();
    expect(await setupTeachingRuntimes(a, now(taught)).close_teaching_group!.carryOut(CLOSE, CTX)).toMatchObject({ ok: true, summary: "Closed Sanskrit for Class IX" });
    expect(a.closeGroup).toHaveBeenCalledWith("dev-school", uid(51));

    for (const since of [
      { ...taught, assignments: [...taught.assignments, { staffId: uid(64), validTo: null }] },
      { ...taught, closedOn: "2026-11-04" },
      null,
    ]) {
      const b = actions();
      expect(await setupTeachingRuntimes(b, now(since)).close_teaching_group!.carryOut(CLOSE, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
      expect(b.closeGroup).not.toHaveBeenCalled();
    }
  });

  it("names who joins and who leaves a group, counts them past a handful, and says the ticks can't be taken back", () => {
    expect(groupChildrenChange.lines(CHILDREN)).toEqual([
      "Maths Olympiad (Mathematics): 2 children from 9 Nov 2026",
      "Aarav Sharma (9-A) joins it.",
      "Kabir Test (9-B) leaves it.",
      "1 child no longer in its Sections leaves it too.",
      "Its notices and meetings reach the families of the children in it.",
      CHILDREN_STAY_LINE,
    ]);
    const many = Array.from({ length: 9 }, (_, i) => ({ id: uid(100 + i), name: `Child ${i}`, label: i < 5 ? "9-A" : "9-B" }));
    expect(groupChildrenChange.lines({ ...CHILDREN, join: many, leave: [], gone: 0 }).slice(0, 2)).toEqual([
      "Maths Olympiad (Mathematics): 10 children from 9 Nov 2026",
      "9 children of 9-A and 9-B join it.",
    ]);
    expect(groupChildrenChange.fields).toEqual([]);
  });

  it("ticks a group's children through the page's own action, with the whole list, only while it holds the children the card read", async () => {
    const a = actions();
    const done = await setupTeachingRuntimes(a, now(MADE, "2026-11-09", [uid(94), uid(93), uid(92)])).set_group_children!.carryOut(CHILDREN, CTX);
    expect(a.setGroupChildren).toHaveBeenCalledWith("dev-school", uid(51), [uid(92), uid(91)]);
    expect(done).toMatchObject({ ok: true, summary: "Chose the children of Maths Olympiad: 1 joined, 2 left, 2 in it from 9 Nov 2026", after: { groupId: uid(51), joined: 1, left: 2 } });

    // Someone ticked another child in since, or took one out: refused, nothing changed.
    for (const since of [[uid(92), uid(93), uid(94), uid(95)], [uid(92)]]) {
      const b = actions();
      expect(await setupTeachingRuntimes(b, now(MADE, "2026-11-09", since)).set_group_children!.carryOut(CHILDREN, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
      expect(b.setGroupChildren).not.toHaveBeenCalled();
    }
    // The database's refusal, in words.
    const refused = actions({ setGroupChildren: vi.fn(async () => ({ ok: false as const, error: "A child ticked is excused from that subject." })) });
    expect(await setupTeachingRuntimes(refused, now(MADE, "2026-11-09", CHILDREN.before)).set_group_children!.carryOut(CHILDREN, CTX)).toEqual({
      ok: false,
      reason: "refused",
      words: SETUP_WORDS.refused("A child ticked is excused from that subject."),
    });
  });

  it("counts a teacher as teaching a group through their last day", () => {
    const g: GroupNow = { closedOn: null, sectionIds: [], assignments: [{ staffId: "a", validTo: null }, { staffId: "b", validTo: "2026-11-05" }, { staffId: "c", validTo: "2026-11-04" }] };
    expect(teachingNow(g, "2026-11-05")).toEqual(["a", "b"]);
  });

  it("refuses an approved version that is not one the card could show", async () => {
    const run = setupTeachingRuntimes(actions(), now(MADE));
    expect(await run.make_teaching_group!.carryOut({ ...MAKE, sections: [] }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(await run.end_teaching!.carryOut({ ...END, on: "2026-03-01" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});
