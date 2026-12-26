// Tests who Rahat lets put children in a house, club or team or name its captains, how it finds the children they name, and what it says instead of a card that could only fail.
import { describe, expect, it, vi } from "vitest";
import type { StudentGroupView } from "@/app/[school]/admin/clubs/read";
import type { GroupChild, GroupPage } from "@/app/[school]/clubs/[studentGroupId]/read";
import type { ChildWithPlace } from "@/app/[school]/students/read";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { CARD_WAITING } from "../cards";
import { changeSpec } from "../changes";
import { clubChildrenTools, REAL_CLUB_CHILDREN_READS, type ClubChildrenReads } from "./club-children";
import type { ServerSupabase, StaffToolContext } from "./context";

vi.mock("server-only", () => ({}));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SECTIONS = [
  { id: uid(41), label: "4-A" },
  { id: uid(81), label: "8-A" },
  { id: uid(82), label: "8-B" },
];
const context = (admin = false): StaffToolContext => ({ db: {} as ServerSupabase, userId: "u", schoolId: uid(1), slug: "dev-school", today: "2026-12-22", sections: async () => SECTIONS, who: { admin, codes: [] } });

const group = (over: Partial<StudentGroupView>): StudentGroupView => ({ id: "", kind: "club", name: "", colour: null, note: null, closedOn: null, children: 0, inCharge: [], ...over });
const CHESS = group({ id: uid(10), name: "Chess Club", children: 2 });
const DRAMA = group({ id: uid(11), name: "Drama Club", closedOn: "2026-11-30" });
const ROBOTICS = group({ id: uid(12), name: "Robotics Club" });
const NILGIRI = group({ id: uid(20), kind: "house", name: "Nilgiri", colour: "green", children: 1 });
const UDAIGIRI = group({ id: uid(21), kind: "house", name: "Udaigiri", colour: "blue", children: 1 });
const ALL = [CHESS, DRAMA, ROBOTICS, NILGIRI, UDAIGIRI];

const child = (over: Partial<GroupChild>): GroupChild => ({ memberId: "", studentId: "", name: "", section: null, rollNo: null, post: null, from: null, ...over });
const [AARAV, ROHAN, MEERA, KABIR, KABIR_4A, DIYA, KABIR_8B] = [uid(101), uid(102), uid(103), uid(104), uid(105), uid(106), uid(107)];
const IN: Record<string, GroupChild[]> = {
  [CHESS.id]: [child({ memberId: uid(501), studentId: AARAV, name: "Aarav Test", section: "4-A", post: "captain" }), child({ memberId: uid(502), studentId: KABIR, name: "Kabir Test", section: "8-A" })],
  [NILGIRI.id]: [child({ memberId: uid(511), studentId: ROHAN, name: "Rohan Test", section: "8-A", post: "captain" })],
  [UDAIGIRI.id]: [child({ memberId: uid(521), studentId: AARAV, name: "Aarav Test", section: "4-A" })],
};
/** Sunita is in charge of the Chess Club and of Udaigiri, and of nothing else. */
const HERS = [CHESS.id, UDAIGIRI.id];
const pageOf = (ctx: StaffToolContext, id: string): GroupPage | null => {
  const g = ALL.find((x) => x.id === id);
  if (!g) return null;
  return { id, kind: g.kind, name: g.name, colour: g.colour, note: null, closedOn: g.closedOn, inCharge: [], mayChange: g.closedOn === null && (ctx.who.admin || HERS.includes(id)), points: null, today: (IN[id] ?? []).length, classes: [{ name: "Class", children: IN[id] ?? [] }] };
};

const REGISTER: ChildWithPlace[] = [
  { id: AARAV, name: "Aarav Test", admissionNo: "T-01", place: { kind: "in", label: "4-A" } },
  { id: ROHAN, name: "Rohan Test", admissionNo: "T-02", place: { kind: "in", label: "8-A" } },
  { id: MEERA, name: "Meera Test", admissionNo: "T-03", place: { kind: "never" } },
  { id: KABIR, name: "Kabir Test", admissionNo: "T-04", place: { kind: "in", label: "8-A" } },
  { id: KABIR_4A, name: "Kabir Test", admissionNo: "T-05", place: { kind: "in", label: "4-A" } },
  { id: DIYA, name: "Diya Test", admissionNo: "T-06", place: { kind: "withdrawn", label: "8-B", on: "2026-11-30" } },
];
const ADMISSIONS = [
  { studentId: MEERA, admittedOn: "2026-12-01", leftOn: null },
  { studentId: DIYA, admittedOn: "2026-04-01", leftOn: "2026-11-30" },
];
function reads(over: Partial<ClubChildrenReads> = {}): ClubChildrenReads {
  return {
    groups: vi.fn(async () => ALL),
    one: vi.fn(async (ctx, id) => pageOf(ctx, id)),
    search: vi.fn(async (_ctx, asked) => ({ children: REGISTER.filter((c) => c.name.toLowerCase().includes(asked.toLowerCase()) || c.admissionNo === asked), more: false })),
    section: vi.fn(async (_ctx, id) => REGISTER.filter((c) => c.place.kind === "in" && c.place.label === SECTIONS.find((s) => s.id === id)?.label).map((c) => ({ id: c.id, name: c.name, rollNo: null }))),
    // The admin reads every child's admission, and Sunita none: Meera's is open, though she has no Section yet, and Diya left in November.
    admissions: vi.fn(async (ctx, ids) => (ctx.who.admin ? ADMISSIONS.filter((a) => ids.includes(a.studentId)) : [])),
    houses: vi.fn(async (_ctx, ids) => new Map(ids.includes(ROHAN) ? [[ROHAN, { id: NILGIRI.id, name: "Nilgiri", post: "captain" as const }]] : [])),
    ...over,
  };
}

const run = (name: string, input: Record<string, unknown>, ctx: StaffToolContext, r: ClubChildrenReads) => {
  const tool = clubChildrenTools(ctx, r).find((t) => t.name === name)!;
  return tool.run(tool.input.parse(input), undefined);
};
const children = (input: Record<string, unknown>, ctx = context(), r = reads()) => run("change_house_club_team_children", { group: "Chess Club", add: null, remove: null, ...input }, ctx, r);
const captain = (input: Record<string, unknown>, ctx = context(), r = reads()) => run("change_house_club_team_captain", { group: "Chess Club", ...input }, ctx, r);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const out = (o: { output: unknown }) => o.output as any;
const names = (o: { card?: { proposal: Record<string, unknown> } }, key: "join" | "leave") => (o.card?.proposal[key] as { name: string }[]).map((c) => c.name);

describe("the children of a house, club or team changed from the Rahat bar", () => {
  it("puts on one card that Rohan joins Sunita's Chess Club and Aarav, its captain, leaves it, which can be undone", async () => {
    const o = await children({ add: ["Rohan"], remove: ["Aarav Test"] });
    expect(o.output).toEqual({ waiting: CARD_WAITING, card: "Children of Chess Club" });
    expect(o.card).toEqual({
      tool: "change_student_group_children",
      title: "Children of Chess Club",
      cannotUndo: false,
      proposal: {
        schoolId: uid(1),
        groupId: CHESS.id,
        kind: "club",
        group: "Chess Club",
        join: [{ id: ROHAN, name: "Rohan Test", label: "8-A", from: null }],
        leave: [{ id: AARAV, name: "Aarav Test", label: "4-A", post: "captain" }],
      },
    });
    expect(changeSpec(o.card!.tool)!.schema.safeParse(o.card!.proposal).success).toBe(true);
  });

  it("prepares nothing for a teacher who isn't in charge of the club, in the page's words", async () => {
    const o = await children({ group: "Robotics Club", add: ["Rohan"] });
    expect(o.card).toBeUndefined();
    expect(out(o).notProposed).toBe("Only your school's admin and whoever is in charge choose the children.");
    expect((await children({ group: "Robotics Club", add: ["Rohan"] }, context(true))).card).toBeDefined();
  });

  it("leaves a house's children to the admin, even for Sunita who is in charge of Udaigiri", async () => {
    const o = await children({ group: "Udaigiri", add: ["Rohan"] });
    expect(o.card).toBeUndefined();
    expect(out(o).notProposed).toBe("Only the school's admin chooses which house a child is in.");
  });

  it("tells the admin's card that Rohan, captain of Nilgiri, leaves it for Udaigiri", async () => {
    const o = await children({ group: "Udaigiri", add: ["Rohan", "Meera"] }, context(true));
    expect(o.card!.proposal).toMatchObject({
      kind: "house",
      join: [
        { id: ROHAN, name: "Rohan Test", label: "8-A", from: { id: NILGIRI.id, name: "Nilgiri", post: "captain" } },
        { id: MEERA, name: "Meera Test", label: null, from: null },
      ],
      leave: [],
    });
    // A club is joined beside a house, so no house is read for it.
    const r = reads();
    await children({ add: ["Rohan"] }, context(), r);
    expect(r.houses).not.toHaveBeenCalled();
  });

  it("takes a whole Section, a name with its Section, or an admission number, each child once", async () => {
    // Kabir of 8-A is in the club already.
    expect(names(await children({ add: ["8-A"] }), "join")).toEqual(["Rohan Test"]);
    expect((await children({ add: ["Kabir Test (4-A)"] })).card!.proposal.join).toEqual([{ id: KABIR_4A, name: "Kabir Test", label: "4-A", from: null }]);
    expect(names(await children({ add: ["T-02", "Rohan Test", "8-A"] }), "join")).toEqual(["Rohan Test"]);
    expect(names(await children({ remove: ["8-A"] }), "leave")).toEqual(["Kabir Test"]);
    expect(names(await children({ remove: ["T-04"] }), "leave")).toEqual(["Kabir Test"]);
  });

  it("asks which Kabir when two fit, and says so when a name fits nobody", async () => {
    const two = await children({ add: ["Kabir"] });
    expect(two.card).toBeUndefined();
    expect(out(two).children.map((c: { where: string }) => c.where)).toEqual(["8-A", "4-A"]);
    expect(out(await children({ add: ["Zoya"] })).notFound).toBe('No child on the register fits "Zoya".');
    expect(out(await children({ add: ["Rohan Test (4-A)"] })).notFound).toBe('No child of 4-A fits "Rohan Test".');
  });

  it("takes out only a child who is in the club, whoever shares the name", async () => {
    // The Kabir of 4-A is not in it, so "Kabir" is the one of 8-A.
    expect((await children({ remove: ["Kabir"] })).card!.proposal.leave).toEqual([{ id: KABIR, name: "Kabir Test", label: "8-A", post: null }]);
    expect(out(await children({ remove: ["Rohan"] })).notProposed).toBe("Rohan Test is not in Chess Club: nothing to change.");
    expect(out(await children({ remove: ["Zoya"] })).notFound).toBe('No child on the register fits "Zoya".');
  });

  it("proposes only what changes, and says who was in it already", async () => {
    const o = await children({ add: ["Aarav", "Rohan"], remove: ["Meera"] });
    expect([names(o, "join"), names(o, "leave")]).toEqual([["Rohan Test"], []]);
    expect(out(o)).toMatchObject({ waiting: CARD_WAITING, note: "Aarav Test is in Chess Club already. Meera Test is not in Chess Club." });
    expect(out(await children({ add: ["Aarav"] })).notProposed).toBe("Aarav Test is in Chess Club already: nothing to change.");
  });

  it("asks when no child is named, or one is to join and leave at once", async () => {
    expect(out(await children({})).notProposed).toBe("Ask which children join Chess Club, or leave it.");
    expect(out(await children({ add: ["Kabir Test (8-A)"], remove: ["Kabir"] })).notProposed).toBe("Kabir Test cannot both join Chess Club and leave it. Ask which is meant.");
    expect(out(await children({ add: ["8-A"], remove: ["8-A"] })).notProposed).toBe("8-A cannot both join Chess Club and leave it. Ask which is meant.");
  });

  it("takes 8-A but not Kabir, and all of 8-A out but not Kabir", async () => {
    const o = await children({ add: ["8-A"], remove: ["Kabir"] });
    expect([names(o, "join"), names(o, "leave")]).toEqual([["Rohan Test"], ["Kabir Test"]]);
    // Rohan is not in the club: left out of those who join, and nobody else of 8-A is new.
    expect(out(await children({ add: ["8-A"], remove: ["Rohan"] })).notProposed).toBe("Nobody else joins Chess Club or leaves it: nothing to change.");
    expect(out(await children({ add: ["Kabir Test (8-A)"], remove: ["8-A"] })).notProposed).toBe("Kabir Test is in Chess Club already: nothing to change.");
    expect(out(await children({ group: "Robotics Club", remove: ["8-A"] }, context(true))).notProposed).toBe("Nobody of 8-A is in Robotics Club: nothing to change.");
  });

  // "Put 8-A in the Chess Club, but not Kabir": the one of 8-A is meant as much as the one of 8-B who is in the club.
  it("asks which Kabir stays out of 8-A when another Kabir, of 8-B, is in the club", async () => {
    const in8B = { ...pageOf(context(), CHESS.id)!, classes: [{ name: "Class", children: [child({ memberId: uid(503), studentId: KABIR_8B, name: "Kabir Test", section: "8-B" })] }] };
    const r = () => reads({ one: vi.fn(async () => in8B) });
    const o = await children({ add: ["8-A"], remove: ["Kabir"] }, context(), r());
    expect(o.card).toBeUndefined();
    expect(out(o)).toEqual({ whichChild: 'More than one child fits "Kabir". Ask the person which one.', children: ["Kabir Test (8-B)", "Kabir Test (8-A)"] });
    // Said with the Section, each is the one meant: left out of 8-A, or taken out of the club.
    const stays = await children({ add: ["8-A"], remove: ["Kabir (8-A)"] }, context(), r());
    expect([names(stays, "join"), names(stays, "leave")]).toEqual([["Rohan Test"], []]);
    const leaves = await children({ add: ["8-A"], remove: ["Kabir (8-B)"] }, context(), r());
    expect([names(leaves, "join"), names(leaves, "leave")]).toEqual([["Rohan Test", "Kabir Test"], ["Kabir Test"]]);
    // With no whole Section to join, only the children in the club can leave it.
    expect(names(await children({ remove: ["Kabir"] }, context(), r()), "leave")).toEqual(["Kabir Test"]);
  });

  it("finds Vikram Kumar of 8-A though fifty other children called Kumar come before them in the school", async () => {
    const VIKRAM = { id: uid(301), name: "Vikram Kumar", rollNo: "31" };
    const fifty: ChildWithPlace[] = Array.from({ length: 50 }, (_, i) => ({ id: uid(800 + i), name: `Aarav Kumar ${i}`, admissionNo: `K-${i}`, place: { kind: "in", label: "4-A" } }));
    const school = (in8A: { id: string; name: string; rollNo: string | null }[]) => reads({ search: vi.fn(async () => ({ children: fifty, more: true })), section: vi.fn(async (_ctx, id) => (id === uid(81) ? in8A : [])) });
    expect((await children({ add: ["Kumar (8-A)"] }, context(), school([VIKRAM]))).card!.proposal.join).toEqual([{ id: VIKRAM.id, name: "Vikram Kumar", label: "8-A", from: null }]);
    // Two of them in 8-A: asked about, each with their roll number, never the first of them taken.
    const two = await children({ add: ["Kumar (8-A)"] }, context(), school([VIKRAM, { id: uid(302), name: "Ananya Kumar", rollNo: null }]));
    expect(two.card).toBeUndefined();
    expect(out(two)).toEqual({ whichChild: 'More than one child of 8-A fits "Kumar". Ask the person which one.', children: ["Vikram Kumar, roll number 31", "Ananya Kumar"] });
  });

  it("puts no child who has left the school on a card, and says so to the admin", async () => {
    const o = await children({ add: ["Diya"] }, context(true));
    expect(o.card).toBeUndefined();
    expect(out(o).notProposed).toBe("Diya Test is not at the school any more: nothing to change.");
    // Rohan still joins, and the note says why Diya does not.
    const both = await children({ add: ["Rohan", "Diya"] }, context(true));
    expect(names(both, "join")).toEqual(["Rohan Test"]);
    expect(out(both).note).toBe("Diya Test is not at the school any more.");
    // Nor one whose only admission was entered in error, which leaves the admin nothing to read.
    expect(out(await children({ add: ["Diya"] }, context(true), reads({ admissions: vi.fn(async () => []) }))).notProposed).toBe("Diya Test is not at the school any more: nothing to change.");
    // A house the same way.
    expect((await children({ group: "Udaigiri", add: ["Diya"] }, context(true))).card).toBeUndefined();
  });

  it("leaves a child in no Section to the admin when Sunita may not read whether the child has left", async () => {
    const o = await children({ add: ["Rohan", "Diya", "Meera"] });
    expect(names(o, "join")).toEqual(["Rohan Test"]);
    expect(out(o).note).toBe("Diya Test and Meera Test are in no Section today and may have left the school, so only the school's admin can put them in Chess Club.");
    // The admin reads that Meera is at the school, waiting for a Section.
    expect(names(await children({ add: ["Meera"] }, context(true)), "join")).toEqual(["Meera Test"]);
    // A child placed today is at the school: nothing more is read.
    const r = reads();
    await children({ add: ["Rohan", "8-A"] }, context(), r);
    expect(r.admissions).not.toHaveBeenCalled();
  });

  it("puts Meera, admitted from 5 January, on the card from that day, though asked on 22 December, whether or not a Section waits for Meera", async () => {
    const admissions = vi.fn(async () => [{ studentId: MEERA, admittedOn: "2027-01-05", leftOn: null }]);
    const joining = async (place: ChildWithPlace["place"], ctx: StaffToolContext, r: Partial<ClubChildrenReads>) => {
      const o = await children({ add: ["Meera", "Rohan"] }, ctx, reads({ search: vi.fn(async (_c, asked) => ({ children: [{ ...REGISTER[2]!, place }, REGISTER[1]!].filter((c) => c.name.includes(asked)), more: false })), ...r }));
      expect(changeSpec(o.card!.tool)!.schema.safeParse(o.card!.proposal).success).toBe(true);
      const proposal = o.card!.proposal as { join: { name: string; starts?: unknown }[] };
      expect(proposal.join.map((c) => c.name)).toEqual(["Meera Test", "Rohan Test"]);
      expect(proposal.join[1]).not.toHaveProperty("starts");
      return proposal.join[0]!.starts;
    };
    const later = { kind: "joins", label: "8-B", on: "2027-01-11" } as const;
    expect(await joining({ kind: "never" }, context(true), { admissions })).toEqual({ on: "2027-01-05", latest: false });
    // Meera's Section begins on 11 January: the club counts from the day Meera starts at the school, as the database does.
    expect(await joining(later, context(true), { admissions })).toEqual({ on: "2027-01-05", latest: false });
    // At the school already, only waiting for the Section: in the club from today.
    expect(await joining(later, context(true), {})).toBeUndefined();
    // Sunita may not read Meera's admission: the day the Section begins is the latest it can be.
    expect(await joining(later, context(), {})).toEqual({ on: "2027-01-11", latest: true });
  });

  it("leaves out Meera for the admin when the admission was entered in error, though a Section still waits: the database would refuse, and the admin reads every admission", async () => {
    const register = vi.fn(async () => ({ children: [{ ...REGISTER[2]!, place: { kind: "joins", label: "8-B", on: "2027-01-11" } as const }], more: false }));
    const o = await children({ add: ["Meera"] }, context(true), reads({ search: register, admissions: vi.fn(async () => []) }));
    expect(o.card).toBeUndefined();
    expect(JSON.stringify(o.output)).toContain("Meera Test is not at the school any more");
  });

  it("asks this school for the children's admissions, and leaves out one entered in error", async () => {
    const db = createMockSupabase({ responses: { "student_admissions.select": { data: [{ student_id: DIYA, admitted_on: "2026-04-01", left_on: "2026-11-30" }], error: null } } });
    expect(await REAL_CLUB_CHILDREN_READS.admissions({ ...context(true), db: db as never }, [DIYA])).toEqual([{ studentId: DIYA, admittedOn: "2026-04-01", leftOn: "2026-11-30" }]);
    expect(db.callsFor("student_admissions").slice(1).map((c) => [c.method, ...c.args])).toEqual([["eq", "school_id", uid(1)], ["in", "student_id", [DIYA]], ["is", "entered_in_error_at", null]]);
  });

  it("says the Football team on its cards when a club is called Football too", async () => {
    const [club, team] = [group({ id: uid(30), name: "Football" }), group({ id: uid(31), kind: "team", name: "Football" })];
    const page: GroupPage = { ...pageOf(context(), CHESS.id)!, id: team.id, kind: "team", name: "Football" };
    const r = () => reads({ groups: vi.fn(async () => [club, team]), one: vi.fn(async () => page) });
    const o = await children({ group: "Football team", add: ["Rohan"] }, context(), r());
    expect(o.card).toMatchObject({ title: "Children of Football team", proposal: { kind: "team", group: "Football", called: "Football team" } });
    expect(out(await children({ group: "Football team", add: ["Aarav"] }, context(), r())).notProposed).toBe("Aarav Test is in Football team already: nothing to change.");
    const c = await captain({ group: "Football team", child: "Kabir", post: "captain" }, context(), r());
    expect(c.card).toMatchObject({ title: "Make Kabir Test captain of Football team", proposal: { group: "Football", called: "Football team" } });
    expect(changeSpec(c.card!.tool)!.schema.safeParse(c.card!.proposal).success).toBe(true);
  });

  it("takes a hundred children at most, and none for a closed club", async () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ id: uid(700 + i), name: `Child ${i}`, rollNo: null }));
    expect(out(await children({ add: ["8-A"] }, context(), reads({ section: vi.fn(async () => many) }))).notProposed).toBe("One card takes at most 100 children. Propose a Section at a time.");
    // Those who leave count too: 99 who join and Kabir who leaves make a card, a hundred and Kabir do not.
    const joining = (n: number) => children({ add: ["8-A"], remove: ["Kabir"] }, context(), reads({ section: vi.fn(async () => many.slice(0, n)) }));
    expect(names(await joining(99), "join")).toHaveLength(99);
    expect(out(await joining(100)).notProposed).toBe("One card takes at most 100 children. Propose a Section at a time.");
    expect(out(await children({ group: "Drama Club", add: ["Rohan"] }, context(true))).notProposed).toBe("Drama Club closed on 30 Nov 2026.");
  });
});

describe("a captain named from the Rahat bar", () => {
  it("makes Kabir captain of Sunita's Chess Club, and says on the card that Aarav is captain too", async () => {
    const o = await captain({ child: "Kabir", post: "captain" });
    expect(o.card).toEqual({
      tool: "set_student_group_captain",
      title: "Make Kabir Test captain of Chess Club",
      cannotUndo: false,
      proposal: { schoolId: uid(1), groupId: CHESS.id, kind: "club", group: "Chess Club", childId: KABIR, child: "Kabir Test", label: "8-A", post: "captain", before: null, joins: null, also: ["Aarav Test"] },
    });
    expect(changeSpec(o.card!.tool)!.schema.safeParse(o.card!.proposal).success).toBe(true);
    // The two posts are counted apart.
    expect((await captain({ child: "Kabir", post: "vice_captain" })).card!.proposal.also).toEqual([]);
  });

  it("puts on the card the day a child joins, who is captain only from then", async () => {
    const later = child({ memberId: uid(502), studentId: KABIR, name: "Kabir Test", section: "8-A", from: "2027-01-05" });
    const o = await captain({ child: "Kabir", post: "captain" }, context(), reads({ one: vi.fn(async (ctx, id) => ({ ...pageOf(ctx, id)!, classes: [{ name: "Class", children: [later] }] })) }));
    expect(o.card!.proposal).toMatchObject({ childId: KABIR, post: "captain", joins: "2027-01-05" });
  });

  it("takes the post from Aarav, whatever it is", async () => {
    const o = await captain({ child: "Aarav", post: "none" });
    expect(o.card).toMatchObject({ title: "Remove Aarav Test as captain of Chess Club", cannotUndo: false, proposal: { childId: AARAV, post: null, before: "captain", also: [] } });
    expect(out(await captain({ child: "Kabir", post: "none" })).notProposed).toBe("Kabir Test is neither captain nor vice-captain of Chess Club.");
    expect(out(await captain({ child: "Aarav", post: "captain" })).notProposed).toBe("Aarav Test is captain of Chess Club already.");
  });

  it("lets Sunita name a captain of Udaigiri, which she is in charge of, and nobody of a club she isn't", async () => {
    expect((await captain({ group: "Udaigiri", child: "Aarav", post: "captain" })).card).toBeDefined();
    const o = await captain({ group: "Robotics Club", child: "Rohan", post: "captain" });
    expect(o.card).toBeUndefined();
    expect(out(o).notProposed).toBe("Only your school's admin and whoever is in charge choose the captains.");
  });

  it("names only a child who is in it", async () => {
    expect(out(await captain({ child: "Rohan", post: "captain" })).notProposed).toBe("Rohan Test is not in Chess Club. Put the child in it first.");
  });
});
