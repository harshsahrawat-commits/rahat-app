import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupSession } from "./setup";
import { personNamed, setupTeachingTools, type SetupTeachingReads, type TeachAssignment, type TeachChild, type TeachGroup, type TeachPerson, type TeachSection, type TeachSubject } from "./setup-teaching";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const PRINCIPAL: StaffWho = { admin: false, codes: ["attendance.read"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const NOW: SetupSession = { id: uid(26), name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", current: true, terms: [], hasSections: true, hasSubjects: true };
const SECTIONS: TeachSection[] = [
  { id: uid(41), label: "4-A", classId: uid(14), className: "Class IV" },
  { id: uid(42), label: "4-B", classId: uid(14), className: "Class IV" },
  { id: uid(43), label: "8-A", classId: uid(18), className: "Class VIII" },
];
const SUBJECTS: TeachSubject[] = [
  { id: uid(71), name: "Mathematics", shortName: "Maths", archived: false },
  { id: uid(72), name: "English", shortName: null, archived: false },
  { id: uid(73), name: "Hindi", shortName: null, archived: false },
  { id: uid(74), name: "Drawing", shortName: null, archived: true },
];
const GROUPS: TeachGroup[] = [
  { id: uid(51), kind: "whole_section", name: null, subjectId: uid(71), closedOn: null, sectionIds: [uid(41)] },
  { id: uid(52), kind: "whole_section", name: null, subjectId: uid(72), closedOn: null, sectionIds: [uid(41)] },
  { id: uid(53), kind: "whole_section", name: null, subjectId: uid(71), closedOn: null, sectionIds: [uid(43)] },
  { id: uid(54), kind: "custom", name: "Hindi reading club", subjectId: uid(73), closedOn: null, sectionIds: [uid(41)] },
  { id: uid(55), kind: "custom", name: "Old batch", subjectId: uid(73), closedOn: "2026-08-31", sectionIds: [uid(42)] },
];
const STAFF: TeachPerson[] = [
  { id: uid(61), name: "Tarun Teacher Test", teachable: true },
  { id: uid(62), name: "Sunita Teacher Test", teachable: true },
  { id: uid(63), name: "Sunita Sharma", teachable: true },
  { id: uid(64), name: "Arun Accounts Test", teachable: false },
];
const ASSIGNMENTS: TeachAssignment[] = [
  { id: uid(81), staffId: uid(61), groupId: uid(51), from: "2026-04-01", to: null },
  { id: uid(82), staffId: uid(62), groupId: uid(53), from: "2026-04-01", to: "2026-11-30" },
  { id: uid(83), staffId: uid(63), groupId: uid(54), from: "2026-06-01", to: null },
  { id: uid(84), staffId: uid(61), groupId: uid(55), from: "2026-04-01", to: "2026-08-31" },
];

// Placed in 4-A today, the Hindi reading club's one Section; Diya is in the club, with a child who has since moved out of 4-A.
const PLACED: TeachChild[] = [
  { id: uid(91), name: "Aarav Sharma", sectionId: uid(41) },
  { id: uid(92), name: "Aarav Gupta", sectionId: uid(41) },
  { id: uid(93), name: "Diya Test", sectionId: uid(41) },
];
const IN_CLUB = [uid(93), uid(95)];

function reads(over: Partial<SetupTeachingReads> = {}): SetupTeachingReads {
  return {
    sessions: vi.fn(async () => [NOW]),
    sections: vi.fn(async () => SECTIONS),
    groups: vi.fn(async () => GROUPS),
    assignments: vi.fn(async () => ASSIGNMENTS),
    subjects: vi.fn(async () => SUBJECTS),
    staff: vi.fn(async () => STAFF),
    children: vi.fn(async () => ({ placed: PLACED, members: IN_CLUB })),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupTeachingReads = reads()) => setupTeachingTools(ctxFor(ADMIN), r);

const READ = { session: null, section: null, teacher: null, group: null };
const GROUP = { do: "make", session: null, group: null, subject: null, name: null, sections: null, section: null, add: null, remove: null };
const CHILDREN = { ...GROUP, do: "children", group: "Hindi reading club" };
const TEACHER = { do: "assign", session: null, teacher: null, group: null, subject: null, section: null, on: null };

describe("Rahat's School set-up, who teaches what", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupTeachingTools(ctxFor(PRINCIPAL), reads());
    for (const [name, input] of [
      ["who_teaches_what", READ],
      ["change_teaching_group", { ...GROUP, subject: "Hindi", name: "Club", sections: ["4-A"] }],
      ["change_teacher", { ...TEACHER, teacher: "Sunita Teacher Test", subject: "English", section: "4-A" }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("finds a person by their full name, or by words that fit only them", () => {
    expect(personNamed(STAFF, "tarun teacher test")).toBe(STAFF[0]);
    expect(personNamed(STAFF, "Tarun")).toBe(STAFF[0]);
    expect(personNamed(STAFF, "Mrs Sharma")).toBe(STAFF[2]);
    expect(personNamed(STAFF, "Tarun ma'am")).toBe(STAFF[0]);
    expect(personNamed(STAFF, "Sunita")).toEqual([STAFF[1], STAFF[2]]);
    expect(personNamed(STAFF, "Ravi")).toEqual([]);
  });

  it("reads who teaches what, Section by Section, with the groups the admin made and those with no teacher", async () => {
    const out = (await run(asAdmin(), "who_teaches_what", READ)).output as Record<string, unknown>;
    expect(out.sections).toEqual([
      { section: "4-A", subjects: ["English: no teacher yet", "Mathematics: Tarun Teacher Test (from 1 Apr 2026)"] },
      { section: "4-B", subjects: [] },
      // A teacher holds a group through their last day, still ahead.
      { section: "8-A", subjects: ["Mathematics: Sunita Teacher Test (1 Apr 2026 to 30 Nov 2026)"] },
    ]);
    expect(out.groupsTheAdminMade).toEqual([
      { name: "Hindi reading club", subject: "Hindi", from: ["4-A"], teachers: ["Sunita Sharma (from 1 Jun 2026)"] },
      { name: "Old batch", subject: "Hindi", from: ["4-B"], closed: "31 Aug 2026" },
    ]);
    expect(out.withoutATeacher).toEqual(["English for 4-A"]);
  });

  it("reads one Section, or one teacher's groups now and earlier", async () => {
    const one = (await run(asAdmin(), "who_teaches_what", { ...READ, section: "8a" })).output as Record<string, unknown>;
    expect(one.sections).toEqual([{ section: "8-A", subjects: ["Mathematics: Sunita Teacher Test (1 Apr 2026 to 30 Nov 2026)"] }]);
    expect(one.groupsTheAdminMade).toEqual([]);
    const tarun = (await run(asAdmin(), "who_teaches_what", { ...READ, teacher: "Tarun" })).output;
    expect(tarun).toEqual({ teacher: "Tarun Teacher Test", session: "2026-27", teachesNow: ["Mathematics for 4-A (from 1 Apr 2026)"], earlier: ["Old batch (1 Apr 2026 to 31 Aug 2026)"] });
    expect((await run(asAdmin(), "who_teaches_what", { ...READ, teacher: "Sunita" })).output).toMatchObject({ people: ["Sunita Teacher Test", "Sunita Sharma"] });
    expect((await run(asAdmin(), "who_teaches_what", { ...READ, section: "9-Z" })).output).toMatchObject({ sections: ["4-A", "4-B", "8-A"] });
  });

  it("proposes a teacher for Rahat's group of a subject and a Section, from today unless a day is given", async () => {
    const out = await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Sunita Teacher Test", subject: "English", section: "4-A" });
    expect(out.card).toMatchObject({
      tool: "assign_teacher",
      title: "Sunita Teacher Test teaches English for 4-A",
      cannotUndo: true,
      proposal: { groupId: uid(52), what: "English for 4-A", staffId: uid(62), teacher: "Sunita Teacher Test", from: "2026-11-05", others: [] },
    });
    // "Mathematics for 4-A" names the same kind of group, with who already teaches it.
    const maths = await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Mrs Sharma", group: "Maths for 4-A", on: "2026-11-09" });
    expect(maths.card?.proposal).toMatchObject({ groupId: uid(51), what: "Mathematics for 4-A", teacher: "Sunita Sharma", from: "2026-11-09", others: ["Tarun Teacher Test"] });
    // One of the admin's own groups, by its name.
    const club = await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Tarun", group: "hindi reading club" });
    expect(club.card?.proposal).toMatchObject({ groupId: uid(54), what: "Hindi reading club", others: ["Sunita Sharma"] });
  });

  it("gives no card for a teacher who already teaches it, can't sign in, or a group that isn't there", async () => {
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Tarun", subject: "Mathematics", section: "4-A" })).output).toMatchObject({ notProposed: "Tarun Teacher Test already teaches Mathematics for 4-A." });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Arun", subject: "English", section: "4-A" })).output).toMatchObject({ notProposed: expect.stringContaining("can't sign in") });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Tarun", subject: "Hindi", section: "4-A" })).output).toMatchObject({ notFound: expect.stringContaining("Hindi reading club") });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Sunita", subject: "English", section: "4-A" })).output).toMatchObject({ several: expect.any(String) });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, teacher: "Tarun", group: "Old batch" })).card).toBeUndefined();
  });

  it("proposes ending a teaching on its last day, never before it started or when it already ends", async () => {
    const out = await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Tarun", subject: "Mathematics", section: "4-A" });
    expect(out.card).toMatchObject({ tool: "end_teaching", cannotUndo: true, proposal: { assignmentId: uid(81), what: "Mathematics for 4-A", from: "2026-04-01", on: "2026-11-05" } });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Tarun", subject: "Mathematics", section: "4-A", on: "2026-03-01" })).output).toMatchObject({ notProposed: expect.stringContaining("can't be before") });
    // A last day still ahead moves earlier (#647); never later, and never to the same day.
    const earlier = await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Sunita Teacher Test", subject: "Mathematics", section: "8-A" });
    expect(earlier.card).toMatchObject({ tool: "end_teaching", proposal: { assignmentId: uid(82), on: "2026-11-05", until: "2026-11-30" } });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Sunita Teacher Test", subject: "Mathematics", section: "8-A", on: "2026-11-30" })).output).toMatchObject({ notProposed: expect.stringContaining("already ends on 30 Nov 2026") });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Sunita Teacher Test", subject: "Mathematics", section: "8-A", on: "2026-12-15" })).output).toMatchObject({ notProposed: expect.stringContaining("already ends on 30 Nov 2026") });
    expect((await run(asAdmin(), "change_teacher", { ...TEACHER, do: "end", teacher: "Sunita Teacher Test", subject: "English", section: "4-A" })).output).toMatchObject({ notProposed: expect.stringContaining("does not teach") });
  });

  it("ends a teaching a school's own files gave the session's last day, from today (#647)", async () => {
    // NextGen's import ends every teacher's row on 31 March 2027, the session's last day.
    const imported = reads({ assignments: vi.fn(async () => [{ id: uid(85), staffId: uid(62), groupId: uid(52), from: "2026-04-01", to: "2027-03-31" }]) });
    const out = await run(asAdmin(imported), "change_teacher", { ...TEACHER, do: "end", teacher: "Sunita Teacher Test", subject: "English", section: "4-A" });
    expect(out.card).toMatchObject({ tool: "end_teaching", proposal: { assignmentId: uid(85), what: "English for 4-A", from: "2026-04-01", on: "2026-11-05", until: "2027-03-31" } });
  });

  it("proposes a group of one Class's Sections for an offered subject, with a name not already open", async () => {
    const out = await run(asAdmin(), "change_teaching_group", { ...GROUP, subject: "Hindi", name: "Hindi, batch 2", sections: ["4-A", "4 b"] });
    expect(out.card).toMatchObject({
      tool: "make_teaching_group",
      title: "Make the teaching group Hindi, batch 2",
      cannotUndo: false,
      proposal: { sessionId: uid(26), subjectId: uid(73), subject: "Hindi", name: "Hindi, batch 2", className: "Class IV", sections: [{ id: uid(41), label: "4-A" }, { id: uid(42), label: "4-B" }] },
    });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, subject: "Hindi", name: "Mixed", sections: ["4-A", "8-A"] })).output).toMatchObject({ notProposed: expect.stringContaining("one Class") });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, subject: "Hindi", name: "Hindi reading club", sections: ["4-B"] })).output).toMatchObject({ notProposed: expect.stringContaining("already has") });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, subject: "Drawing", name: "Art", sections: ["4-B"] })).output).toMatchObject({ notFound: expect.stringContaining("Drawing") });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, subject: "Hindi", sections: ["4-B"] })).card).toBeUndefined();
  });

  it("proposes a Section added to the admin's own open group, of the same Class", async () => {
    const out = await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "add_section", group: "Hindi reading club", section: "4-B" });
    expect(out.card).toMatchObject({ tool: "add_group_section", cannotUndo: true, proposal: { groupId: uid(54), sectionId: uid(42), label: "4-B", subject: "Hindi" } });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "add_section", group: "Hindi reading club", section: "4-A" })).output).toMatchObject({ notProposed: "4-A is already part of Hindi reading club." });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "add_section", group: "Hindi reading club", section: "8-A" })).output).toMatchObject({ notProposed: expect.stringContaining("Class IV") });
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "add_section", group: "Old batch", section: "4-A" })).output).toMatchObject({ notProposed: expect.stringContaining("closed on 31 Aug 2026") });
  });

  it("proposes closing the admin's own open group, naming whose teaching of it ends today", async () => {
    const out = await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "close", group: "Hindi reading club" });
    expect(out.card).toMatchObject({
      tool: "close_teaching_group",
      title: "Close Hindi reading club",
      cannotUndo: true,
      proposal: { groupId: uid(54), subject: "Hindi", sections: ["4-A"], teacherIds: [uid(63)], teachers: ["Sunita Sharma"] },
    });
    // Rahat's own groups for whole-Section subjects are not closed here.
    expect((await run(asAdmin(), "change_teaching_group", { ...GROUP, do: "close", group: "Mathematics for 4-A" })).card).toBeUndefined();
  });

  it("reads one group the admin made, with the children in it and how many could be ticked", async () => {
    const r = reads();
    const out = await run(asAdmin(r), "who_teaches_what", { ...READ, group: "hindi reading club" });
    expect(out.output).toEqual({
      group: "Hindi reading club",
      subject: "Hindi",
      from: ["4-A"],
      teachers: ["Sunita Sharma (from 1 Jun 2026)"],
      children: ["Diya Test (4-A)"],
      noLongerInItsSections: 1,
      couldBeTicked: 3,
    });
    expect(r.children).toHaveBeenCalledWith(expect.anything(), uid(26), GROUPS[3], "2026-11-05");
    expect((await run(asAdmin(reads({ children: vi.fn(async () => ({ placed: PLACED, members: [] })) })), "who_teaches_what", { ...READ, group: "Hindi reading club" })).output).toMatchObject({
      children: expect.stringContaining("reach no family"),
    });
    expect((await run(asAdmin(), "who_teaches_what", { ...READ, group: "Old batch" })).output).toMatchObject({ closed: "31 Aug 2026" });
    expect((await run(asAdmin(), "who_teaches_what", { ...READ, group: "Chess" })).output).toMatchObject({ groups: ["Hindi reading club"] });
  });

  it("proposes the children who join and leave the admin's own group, by name or a whole Section, as the whole list", async () => {
    const out = await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["Aarav Sharma"], remove: ["Diya"] });
    expect(out.card).toMatchObject({
      tool: "set_group_children",
      title: "Choose the children of Hindi reading club",
      cannotUndo: true,
      proposal: {
        groupId: uid(54),
        group: "Hindi reading club",
        subject: "Hindi",
        from: "2026-11-05",
        join: [{ id: uid(91), name: "Aarav Sharma", label: "4-A" }],
        leave: [{ id: uid(93), name: "Diya Test", label: "4-A" }],
        stay: [],
        gone: 1,
        before: IN_CLUB,
      },
    });
    // All of 4-A: those not in it yet join, Diya stays.
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["4a"] })).card?.proposal).toMatchObject({
      join: [
        { id: uid(92), name: "Aarav Gupta" },
        { id: uid(91), name: "Aarav Sharma" },
      ],
      leave: [],
      stay: [uid(93)],
    });
    // Two Aaravs: which one, unless the Section or the full name says.
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["Aarav"] })).output).toMatchObject({ children: ["Aarav Gupta (4-A)", "Aarav Sharma (4-A)"] });
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["Aarav Gupta (4-A)"] })).card?.proposal).toMatchObject({ join: [{ id: uid(92) }] });
  });

  it("gives no card for a child not placed in the group's Sections, both joining and leaving, nothing named or nothing to change", async () => {
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["Kabir Test"] })).output).toMatchObject({ notFound: 'No child called "Kabir Test" is placed in 4-A today.' });
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, add: ["Aarav Sharma"], remove: ["Aarav Sharma"] })).output).toMatchObject({ notProposed: expect.stringContaining("cannot both join") });
    expect((await run(asAdmin(), "change_teaching_group", CHILDREN)).output).toMatchObject({ notProposed: expect.stringContaining("which children") });
    const settled = reads({ children: vi.fn(async () => ({ placed: PLACED, members: [uid(93)] })) });
    expect((await run(asAdmin(settled), "change_teaching_group", { ...CHILDREN, add: ["Diya Test"], remove: ["Aarav Gupta"] })).output).toMatchObject({ notProposed: expect.stringContaining("nothing to change") });
    // A closed group, and Rahat's own whole-Section groups, take no ticks.
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, group: "Old batch", add: ["Diya Test"] })).output).toMatchObject({ notProposed: expect.stringContaining("closed on 31 Aug 2026") });
    expect((await run(asAdmin(), "change_teaching_group", { ...CHILDREN, group: "Mathematics for 4-A", add: ["Diya Test"] })).card).toBeUndefined();
  });

  it("ticks children from the session's first day while it is to come, and not at all once it is over", async () => {
    const next = reads({ sessions: vi.fn(async () => [{ ...NOW, startsOn: "2027-04-01", endsOn: "2028-03-31" }]) });
    expect((await run(asAdmin(next), "change_teaching_group", { ...CHILDREN, add: ["Aarav Sharma"] })).card?.proposal).toMatchObject({ from: "2027-04-01" });
    expect(next.children).toHaveBeenCalledWith(expect.anything(), uid(26), GROUPS[3], "2027-04-01");
    const over = reads({ sessions: vi.fn(async () => [{ ...NOW, endsOn: "2026-10-31" }]) });
    expect((await run(asAdmin(over), "change_teaching_group", { ...CHILDREN, add: ["Aarav Sharma"] })).output).toMatchObject({ notProposed: expect.stringContaining("is over") });
    expect(over.children).not.toHaveBeenCalled();
  });
});
