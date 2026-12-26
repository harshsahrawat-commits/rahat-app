// Tests what Rahat tells a member of staff about the school's houses, clubs and teams, and whose points it never tells.
import { describe, expect, it, vi } from "vitest";
import type { StudentGroupView } from "@/app/[school]/admin/clubs/read";
import type { GoingRound } from "@/app/[school]/admin/clubs/choices/round-read";
import type { GroupChild, GroupPage } from "@/app/[school]/clubs/[studentGroupId]/read";
import { searchChildren, searchChildrenBySound, type ChildWithPlace } from "@/app/[school]/students/read";
import { CLUBS_TOOL, clubTools, REAL_CLUB_READS, type ClubReads } from "./clubs";
import type { StaffToolContext } from "./context";

vi.mock("server-only", () => ({}));
vi.mock("@/app/[school]/students/read", async (real) => ({ ...(await real<typeof import("@/app/[school]/students/read")>()), searchChildren: vi.fn(), searchChildrenBySound: vi.fn() }));

const TODAY = "2026-12-22";
const SECTIONS = [
  { id: "sec-4a", label: "4-A" },
  { id: "sec-8a", label: "8-A" },
];
const context = (who: Partial<StaffToolContext["who"]> = {}): StaffToolContext =>
  ({ db: {}, userId: "u", schoolId: "school", slug: "dev-school", today: TODAY, sections: async () => SECTIONS, who: { admin: false, codes: [], ...who } }) as unknown as StaffToolContext;

const group = (over: Partial<StudentGroupView>): StudentGroupView => ({ id: "", kind: "club", name: "", colour: null, note: null, closedOn: null, children: 0, inCharge: [], ...over });
const lead = (name: string, from = "2026-04-01") => ({ id: `r-${name}`, staffId: `s-${name}`, name, from, to: null });
const UDAIGIRI = group({ id: "g-udaigiri", kind: "house", name: "Udaigiri", colour: "blue", children: 140, inCharge: [lead("Tarun Rao")] });
const NILGIRI = group({ id: "g-nilgiri", kind: "house", name: "Nilgiri", colour: "green", children: 138 });
const CHESS = group({ id: "g-chess", name: "Chess Club", note: "Fridays, last period", children: 2, inCharge: [lead("Sunita Teacher"), lead("Neha Kapoor", "2027-01-05")] });
const FOOTBALL_CLUB = group({ id: "g-football-club", name: "Football", children: 20 });
const FOOTBALL_TEAM = group({ id: "g-football-team", kind: "team", name: "Football", children: 15 });
const DRAMA = group({ id: "g-drama", name: "Drama Club", closedOn: "2026-11-30" });
const ALL = [CHESS, DRAMA, FOOTBALL_CLUB, FOOTBALL_TEAM, NILGIRI, UDAIGIRI];

const child = (over: Partial<GroupChild>): GroupChild => ({ memberId: "", studentId: "", name: "", section: null, rollNo: null, post: null, from: null, ...over });
const AARAV = child({ memberId: "m-aarav", studentId: "c-aarav", name: "Aarav Test", section: "4-A", rollNo: "1", post: "captain" });
const ROHAN = child({ memberId: "m-rohan", studentId: "c-rohan", name: "Rohan Test", section: "8-A", rollNo: "7" });
const page = (g: StudentGroupView, classes: GroupPage["classes"], points: number | null = null): GroupPage => ({
  id: g.id,
  kind: g.kind,
  name: g.name,
  colour: g.colour,
  note: g.note,
  closedOn: g.closedOn,
  inCharge: g.inCharge.filter((p) => p.from <= TODAY).map((p) => p.name),
  mayChange: false,
  points,
  today: g.children,
  classes,
});
const CHESS_PAGE = page(CHESS, [
  { name: "Class 4", children: [AARAV] },
  { name: "Class 8", children: [ROHAN] },
]);
const found = (id: string, name: string, label: string, admissionNo: string | null = null): ChildWithPlace => ({ id, name, admissionNo, place: { kind: "in", label } }) as ChildWithPlace;

const ROUND: GoingRound = {
  id: "round",
  lastDay: "2026-12-31",
  over: false,
  placesBy: "draw",
  takeTurns: false,
  drawnOn: null,
  clubs: [
    { id: "g-chess", name: "Chess Club", places: 20, closed: false },
    { id: "g-robotics", name: "Robotics Club", places: null, closed: false },
  ],
  children: [
    { id: "c-aarav", name: "Aarav Test", admissionNo: null, section: "4-A", onRahat: true, offered: ["g-chess", "g-robotics"], clubs: ["g-robotics", "g-chess"], answered: true, nowIn: [], turn: null },
    { id: "c-rohan", name: "Rohan Test", admissionNo: null, section: "8-A", onRahat: true, offered: ["g-chess", "g-robotics"], clubs: null, answered: false, nowIn: [], turn: null },
    { id: "c-meera", name: "Meera Test", admissionNo: null, section: "8-A", onRahat: false, offered: ["g-chess", "g-robotics"], clubs: null, answered: false, nowIn: [], turn: null },
  ],
};

function reads(over: Partial<ClubReads> = {}): ClubReads {
  return {
    groups: vi.fn(async () => ALL),
    // As house_points_totals() answers Mr Rao: his own house's alone.
    points: vi.fn(async () => new Map([["g-udaigiri", 35]])),
    one: vi.fn(async (_ctx, id) => (id === "g-chess" ? CHESS_PAGE : null)),
    search: vi.fn(async () => ({ children: [found("c-rohan", "Rohan Test", "8-A")], more: false })),
    childGroups: vi.fn(async () => []),
    round: vi.fn(async () => ROUND),
    ...over,
  };
}
const ask = (input: Partial<{ group: string | null; section: string | null; child: string | null }>, r: ClubReads = reads(), ctx = context()) => {
  const tool = clubTools(ctx, r).find((t) => t.name === CLUBS_TOOL)!;
  return tool.run(tool.input.parse({ group: null, section: null, child: null, ...input }), undefined);
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const out = (o: { output: unknown }) => o.output as any;

describe("the school's houses, clubs and teams, asked in the Rahat bar", () => {
  it("lists every one that runs with its children and who is in charge today, and none that has closed", async () => {
    const answer = await ask({});
    expect(out(answer).clubs).toEqual([
      { name: "Chess Club", about: "Fridays, last period", children: 2, inCharge: ["Sunita Teacher"], fromLater: ["Neha Kapoor from 5 January 2027"] },
      { name: "Football", children: 20, inCharge: "Nobody yet" },
    ]);
    expect(out(answer).teams).toEqual([{ name: "Football", children: 15, inCharge: "Nobody yet" }]);
    expect(out(answer).houses.map((h: { name: string }) => h.name)).toEqual(["Nilgiri", "Udaigiri"]);
    expect(JSON.stringify(answer.output)).not.toContain("Drama");
    expect(answer.line).toBe("2 houses, 2 clubs, 1 team");
  });

  it("tells Mr Rao, in charge of Udaigiri, his own house's points and says that Nilgiri's are not his to see", async () => {
    const answer = await ask({});
    expect(out(answer).houses).toEqual([
      { name: "Nilgiri", colour: "Green", children: 138, inCharge: "Nobody yet" },
      { name: "Udaigiri", colour: "Blue", children: 140, inCharge: ["Tarun Rao"], pointsThisYear: 35 },
    ]);
    expect(out(answer).points).toBe("Only the admin and the principal see every house's points. This person sees those of a house they are in charge of.");
  });

  it("tells the principal every house's points, one with none yet as 0", async () => {
    const r = reads({ points: vi.fn(async () => new Map([["g-udaigiri", 35], ["g-nilgiri", 0]])) });
    const answer = await ask({}, r);
    expect(out(answer).houses.map((h: { name: string; pointsThisYear: number }) => [h.name, h.pointsThisYear])).toEqual([["Nilgiri", 0], ["Udaigiri", 35]]);
    expect(out(answer)).not.toHaveProperty("points");
  });

  it("tells the admin how the families' choice of clubs stands, with buttons to the pages", async () => {
    const answer = await ask({}, reads(), context({ admin: true }));
    expect(out(answer).clubChoices).toEqual({
      lastDay: "31 December 2026",
      stands: "Families are choosing.",
      familiesAsked: 3,
      answered: 1,
      notAnswered: 2,
      noParentOnRahat: 1,
      clubs: [
        { name: "Chess Club", places: 20, firstChoiceOf: 0, secondChoiceOf: 1, thirdChoiceOf: 0 },
        { name: "Robotics Club", places: "No limit", firstChoiceOf: 1, secondChoiceOf: 0, thirdChoiceOf: 0 },
      ],
    });
    expect(answer.links).toEqual([
      { href: "/dev-school/admin/clubs", title: "Clubs, houses and teams" },
      { href: "/dev-school/admin/clubs/choices", title: "Club choices" },
    ]);
    // Once no choice is going on there is nothing to say of one, and no button to its page.
    const none = await ask({}, reads({ round: vi.fn(async () => null) }), context({ admin: true }));
    expect(out(none)).not.toHaveProperty("clubChoices");
    expect(none.links).toEqual([{ href: "/dev-school/admin/clubs", title: "Clubs, houses and teams" }]);
  });

  it("once the last day of choosing is over, says whether the draw or the giving of places comes next, and leaves out a club that has closed since", async () => {
    const stands = async (over: Partial<GoingRound>) => out(await ask({}, reads({ round: vi.fn(async () => ({ ...ROUND, over: true, ...over })) }), context({ admin: true }))).clubChoices.stands;
    const draw = "The last day is over. The admin makes the draw next, on the Club choices page.";
    const give = "The last day is over. The admin gives the places next, on the Club choices page.";
    expect(await stands({})).toBe(draw);
    expect(await stands({ drawnOn: "2027-01-01" })).toBe(give);
    expect(await stands({ placesBy: "first_come" })).toBe(give);
    expect(await stands({ over: false, placesBy: "first_come" })).toBe("Families are choosing.");
    const closed = { ...ROUND, clubs: ROUND.clubs.map((c) => ({ ...c, closed: c.id === "g-chess" })) };
    const answer = await ask({}, reads({ round: vi.fn(async () => closed) }), context({ admin: true }));
    expect(out(answer).clubChoices.clubs.map((c: { name: string }) => c.name)).toEqual(["Robotics Club"]);
  });

  it("a teacher put in charge from today is in charge, and one from tomorrow is not yet", async () => {
    const chess = { ...CHESS, inCharge: [lead("Sunita Teacher", TODAY), lead("Neha Kapoor", "2026-12-23")] };
    expect(out(await ask({}, reads({ groups: vi.fn(async () => [chess]) }))).clubs).toEqual([
      { name: "Chess Club", about: "Fridays, last period", children: 2, inCharge: ["Sunita Teacher"], fromLater: ["Neha Kapoor from 23 December 2026"] },
    ]);
  });

  it("reads the families' choices for nobody but the admin", async () => {
    const r = reads();
    const answer = await ask({}, r);
    expect(r.round).not.toHaveBeenCalled();
    expect(out(answer)).not.toHaveProperty("clubChoices");
    expect(answer.links).toBeUndefined();
  });

  it("says a school with none has set up none, and where the admin does", async () => {
    const answer = await ask({}, reads({ groups: vi.fn(async () => [DRAMA]) }));
    expect(out(answer)).toEqual({ none: "The school has no house, club or team running in Rahat. The admin adds them in School set-up, Clubs, houses and teams." });
  });
});

describe("one house, club or team", () => {
  it("names the Chess Club's children with their Section and its captain, with a button to its page", async () => {
    const answer = await ask({ group: "chess" });
    expect(out(answer)).toEqual({
      club: "Chess Club",
      about: "Fridays, last period",
      inCharge: ["Sunita Teacher"],
      children: 2,
      captains: ["Aarav Test (4-A)"],
      names: [
        { name: "Aarav Test", section: "4-A", rollNo: "1", post: "captain" },
        { name: "Rohan Test", section: "8-A", rollNo: "7" },
      ],
    });
    expect(answer.line).toBe("Chess Club: 2 children");
    expect(answer.links).toEqual([{ href: "/dev-school/clubs/g-chess", title: "Chess Club" }]);
  });

  it("names only the children of the Section asked about, and says when there is none", async () => {
    expect(out(await ask({ group: "Chess Club", section: "8a" }))).toMatchObject({ section: "8-A", names: [{ name: "Rohan Test" }] });
    const none = await ask({ group: "Chess Club", section: "4-A" }, reads({ one: vi.fn(async () => page(CHESS, [{ name: "Class 8", children: [ROHAN] }])) }));
    expect(out(none)).toMatchObject({ section: "4-A", names: "No child of 4-A is in it." });
    expect(out(await ask({ group: "Chess Club", section: "9-Z" }))).toMatchObject({ sections: ["4-A", "8-A"] });
  });

  it("counts a house of 140 Class by Class instead of naming them all, and names its captains", async () => {
    const many = Array.from({ length: 70 }, (_, i) => child({ memberId: `m-${i}`, name: `Child ${i}`, section: "4-A" }));
    const house = page(UDAIGIRI, [
      { name: "Class 4", children: [{ ...many[0]!, name: "Meera Test", post: "vice_captain" }, ...many.slice(1)] },
      { name: "Class 8", children: many.slice(1).map((c) => ({ ...c, section: "8-A" })) },
      { name: null, children: [child({ memberId: "m-x", name: "Kabir Test" })] },
    ], 35);
    const answer = await ask({ group: "blue house" }, reads({ one: vi.fn(async () => house) }));
    expect(out(answer)).toEqual({
      house: "Udaigiri",
      colour: "Blue",
      inCharge: ["Tarun Rao"],
      children: 140,
      pointsThisYear: 35,
      viceCaptains: ["Meera Test (4-A)"],
      byClass: [{ class: "Class 4", children: 70 }, { class: "Class 8", children: 69 }, { class: "Not in a Section today", children: 1 }],
      toNameThem: "Ask about one Section of it to name its children.",
    });
    // One Section of it is named, however big the house is: "Who from 8-A is in Udaigiri?"
    const section = await ask({ group: "Udaigiri", section: "8-A" }, reads({ one: vi.fn(async () => house) }));
    expect(out(section).names).toHaveLength(69);
    expect(out(section).names[0]).toEqual({ name: "Child 1", section: "8-A" });
    expect(out(section)).not.toHaveProperty("byClass");
    expect(section.line).toBe("Udaigiri: 69 children of 8-A");
  });

  it("names all 60 children of a club, and counts a club of 61 Class by Class", async () => {
    const of = (n: number) => reads({ one: vi.fn(async () => page({ ...CHESS, children: n }, [{ name: "Class 4", children: Array.from({ length: n }, (_, i) => child({ memberId: `m-${i}`, name: `Child ${i}` })) }])) });
    expect(out(await ask({ group: "Chess" }, of(60))).names).toHaveLength(60);
    const more = out(await ask({ group: "Chess" }, of(61)));
    expect(more).not.toHaveProperty("names");
    expect(more.byClass).toEqual([{ class: "Class 4", children: 61 }]);
  });

  it("counts the children who are in Udaigiri today, and those of Class 8 who join on 5 January apart", async () => {
    const some = (n: number, over: Partial<GroupChild>) => Array.from({ length: n }, (_, i) => child({ memberId: `${over.section}-${over.from ?? ""}-${i}`, name: `Child ${i}`, ...over }));
    const from = "2027-01-05";
    const house = page({ ...UDAIGIRI, children: 130 }, [
      { name: "Class 4", children: some(90, { section: "4-A" }) },
      { name: "Class 8", children: [...some(40, { section: "8-A" }), ...some(10, { section: "8-A", from })] },
      { name: "Class 9", children: some(1, { section: "9-A", from }) },
    ]);
    const r = reads({ one: vi.fn(async () => house) });
    const answer = await ask({ group: "Udaigiri" }, r);
    expect(out(answer)).toMatchObject({ children: 130, byClass: [{ class: "Class 4", children: 90 }, { class: "Class 8", children: 40, joinLater: 10 }, { class: "Class 9", children: 0, joinLater: 1 }] });
    expect(out(answer).byClass[0]).not.toHaveProperty("joinLater");
    expect(answer.line).toBe("Udaigiri: 130 children");
    expect((await ask({ group: "Udaigiri", section: "8-A" }, r)).line).toBe("Udaigiri: 40 children of 8-A");
  });

  it("tells the admin that Nilgiri has 0 points when nobody has given it any", async () => {
    const answer = await ask({ group: "Nilgiri" }, reads({ one: vi.fn(async () => page(NILGIRI, [], 0)) }), context({ admin: true }));
    expect(out(answer)).toMatchObject({ house: "Nilgiri", pointsThisYear: 0 });
    expect(out(answer)).not.toHaveProperty("points");
  });

  it("says that a house's points are not this person's to see, never that it has none", async () => {
    const answer = await ask({ group: "Nilgiri" }, reads({ one: vi.fn(async () => page(NILGIRI, [])) }));
    expect(out(answer)).toMatchObject({ house: "Nilgiri", points: "Not shown to this person: the admin, the principal and whoever is in charge of a house see its points.", names: "No children yet." });
    expect(out(answer)).not.toHaveProperty("pointsThisYear");
  });

  it("tells the admin that a closed house's points are not totalled, never that they are not the admin's to see", async () => {
    const closed = { ...NILGIRI, closedOn: "2026-11-30" };
    const answer = await ask({ group: "Nilgiri" }, reads({ groups: vi.fn(async () => [UDAIGIRI, closed]), one: vi.fn(async () => page(closed, [])) }), context({ admin: true }));
    expect(out(answer)).toEqual({ house: "Nilgiri", colour: "Green", closed: "It closed on 30 November 2026.", points: "Rahat adds up the points of a house only while it runs." });
  });

  it("says from which day a child who joins later is in it", async () => {
    const later = page(CHESS, [{ name: "Class 8", children: [{ ...ROHAN, from: "2027-01-05" }] }]);
    expect(out(await ask({ group: "chess club" }, reads({ one: vi.fn(async () => later) }))).names).toEqual([{ name: "Rohan Test", section: "8-A", rollNo: "7", joins: "5 January 2027" }]);
    const captain = page(CHESS, [{ name: "Class 8", children: [{ ...ROHAN, from: "2027-01-05", post: "captain" }] }]);
    expect(out(await ask({ group: "chess club" }, reads({ one: vi.fn(async () => captain) }))).captains).toEqual(["Rohan Test (8-A), from 5 January 2027"]);
  });

  it("of a club that closed says the day alone, as its page does: never that it has 0 children, or none yet", async () => {
    const r = reads({ one: vi.fn(async () => page(DRAMA, [])) });
    for (const section of [null, "8-A"]) {
      const answer = await ask({ group: "Drama", section }, r);
      expect(out(answer)).toEqual({ club: "Drama Club", closed: "It closed on 30 November 2026." });
      expect(answer.line).toBe("Drama Club: closed");
      expect(answer.links).toEqual([{ href: "/dev-school/clubs/g-drama", title: "Drama Club" }]);
    }
  });

  it("asks which Football is meant, the club or the team, and takes \"the football team\" as said", async () => {
    expect(out(await ask({ group: "Football" }))).toEqual({ whichOne: 'More than one is called "Football". Ask which they mean.', called: ["Football (club)", "Football (team)"] });
    const r = reads({ one: vi.fn(async () => page(FOOTBALL_TEAM, [])) });
    await ask({ group: "the football team" }, r);
    expect(r.one).toHaveBeenCalledWith(expect.anything(), FOOTBALL_TEAM.id);
  });

  it("never takes the Football team for the Football club: with no such club it asks", async () => {
    const r = reads({ groups: vi.fn(async () => [CHESS, FOOTBALL_TEAM]) });
    expect(out(await ask({ group: "the Football club" }, r))).toEqual({ whichOne: 'No club is called "the Football club". Ask whether this is the one they mean.', called: ["Football (team)"] });
    expect(r.one).not.toHaveBeenCalled();
  });

  it("says which Football it read, when a club and a team share the name", async () => {
    const answer = await ask({ group: "Football team" }, reads({ one: vi.fn(async () => page(FOOTBALL_TEAM, [])) }));
    expect(answer.line).toBe("Football team: 15 children");
    expect(answer.links).toEqual([{ href: "/dev-school/clubs/g-football-team", title: "Football team" }]);
  });

  it("gives the names there are when it knows none by the name asked", async () => {
    expect(out(await ask({ group: "Robotics" }))).toEqual({ notFound: 'No house, club or team is called "Robotics".', there: ["Nilgiri (house)", "Udaigiri (house)", "Chess Club (club)", "Football (club)", "Football (team)"] });
  });

  it("asks for the house, club or team when only a Section is named", async () => {
    expect(out(await ask({ section: "4-A" }))).toEqual({ notRead: "Name the house, club or team as well as the Section." });
  });
});

describe("one child's house, clubs and teams", () => {
  it("says Rohan is in Udaigiri and is captain of the Chess Club", async () => {
    const r = reads({
      childGroups: vi.fn(async () => [
        { id: "g-udaigiri", kind: "house" as const, name: "Udaigiri", colour: "blue" as const, post: null },
        { id: "g-chess", kind: "club" as const, name: "Chess Club", colour: null, post: "captain" as const },
      ]),
    });
    const answer = await ask({ child: "Rohan" }, r);
    expect(r.childGroups).toHaveBeenCalledWith(expect.anything(), "c-rohan");
    expect(out(answer)).toEqual({ child: "Rohan Test", where: "8-A", house: "Udaigiri", clubs: ["Chess Club (captain)"], teams: "None" });
    expect(answer.line).toBe("Rohan Test's house, clubs and teams");
  });

  it("says a child in none is in none", async () => {
    expect(out(await ask({ child: "Rohan" }))).toEqual({ child: "Rohan Test", where: "8-A", house: "None", clubs: "None", teams: "None" });
  });

  it("asks which child when two fit, and reads neither", async () => {
    const r = reads({ search: vi.fn(async () => ({ children: [found("c-1", "Aarav Test", "4-A", "DEV-001"), found("c-2", "Aarav Shah", "8-A", "DEV-002")], more: false })) });
    const answer = await ask({ child: "Aarav" }, r);
    expect(out(answer)).toEqual({
      whichChild: 'More than one child fits "Aarav". Ask the person which one.',
      children: [{ name: "Aarav Test", admissionNo: "DEV-001", where: "4-A" }, { name: "Aarav Shah", admissionNo: "DEV-002", where: "8-A" }],
    });
    expect(r.childGroups).not.toHaveBeenCalled();
    // Her whole name is one child's alone.
    expect(out(await ask({ child: "aarav shah" }, r))).toMatchObject({ child: "Aarav Shah" });
  });

  it("asks for more of the name when more children fit than it shows, though it shows one, unless that one's whole name was said", async () => {
    const r = reads({ search: vi.fn(async () => ({ children: [found("c-1", "Aarav Test", "4-A")], more: true })) });
    expect(out(await ask({ child: "Aarav" }, r))).toEqual({
      whichChild: 'More than one child fits "Aarav". Ask the person which one.',
      children: [{ name: "Aarav Test", admissionNo: null, where: "4-A" }],
      more: "More children fit than these. Ask for more of the name.",
    });
    expect(r.childGroups).not.toHaveBeenCalled();
    expect(out(await ask({ child: "Aarav Test" }, r))).toMatchObject({ child: "Aarav Test" });
  });

  it("asked for Kabir, finds the Kabeer of another Section too and asks which, as when a child is looked up; not when the letters alone already found more than it shows", async () => {
    const kabir = found("c-kabir", "Kabir Shah", "4-A");
    const kabeer = found("c-kabeer", "Kabeer Test", "8-A");
    const bySound = vi.mocked(searchChildrenBySound).mockResolvedValue({ children: [kabeer, kabir], more: false });
    const letters = vi.mocked(searchChildren).mockResolvedValue({ children: [kabir], more: false });
    const real = reads({ search: REAL_CLUB_READS.search });
    expect(out(await ask({ child: "Kabir" }, real)).children.map((c: { name: string }) => c.name)).toEqual(["Kabir Shah", "Kabeer Test"]);
    expect(letters).toHaveBeenCalledWith({ supabase: {}, schoolId: "school" }, "Kabir", TODAY);
    expect(bySound).toHaveBeenCalledWith({ supabase: {}, schoolId: "school" }, "Kabir", TODAY);
    // Nobody is written that way: the child it sounds like is the one.
    letters.mockResolvedValue({ children: [], more: false });
    bySound.mockResolvedValue({ children: [kabeer], more: false });
    expect(out(await ask({ child: "Kabir" }, real))).toMatchObject({ child: "Kabeer Test" });
    bySound.mockClear();
    letters.mockResolvedValue({ children: [kabir], more: true });
    expect(await REAL_CLUB_READS.search(context(), "Kabir")).toEqual({ children: [kabir], more: true });
    expect(bySound).not.toHaveBeenCalled();
  });

  it("says when no child is called that", async () => {
    expect(out(await ask({ child: "Zoya" }, reads({ search: vi.fn(async () => ({ children: [], more: false })) })))).toEqual({ notFound: 'No child on the register fits "Zoya".' });
  });
});
