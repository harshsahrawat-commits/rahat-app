// Tests the cards that change who is in a house, club or team and who its captains are: what each says before Approve, that it carries out only what it showed, and what Undo puts back.
import { describe, expect, it, vi } from "vitest";
import { changeRuntime } from "./carry-out";
import {
  CLUB_CHILDREN_CHANGES,
  CLUB_CHILDREN_SUMMARIES,
  CLUB_CHILDREN_TITLES,
  GroupCaptain,
  GroupChildrenChange,
  groupCaptainChange,
  groupChildrenChange,
  type GroupCaptain as Captain,
  type GroupChildrenChange as Children,
} from "./club-children";
import { clubChildrenRuntimes, type ClubChildrenActions, type ClubChildrenNow } from "./club-children-run";
import { changeSpec } from "./index";
import { SETUP_WORDS } from "./setup-run";

vi.mock("server-only", () => ({}));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = uid(1);
const CHESS = uid(10);
const UDAIGIRI = uid(20);
const NILGIRI = uid(21);
const [AARAV, ROHAN, MEERA] = [uid(101), uid(102), uid(103)];
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

/** Rohan joins the Chess Club, and Aarav, its captain, leaves it. */
const CLUB: Children = {
  schoolId: SCHOOL,
  groupId: CHESS,
  kind: "club",
  group: "Chess Club",
  join: [{ id: ROHAN, name: "Rohan Test", label: "8-A", from: null }],
  leave: [{ id: AARAV, name: "Aarav Test", label: "4-A", post: "captain" }],
};
/** Rohan, captain of Nilgiri, moves to Udaigiri, and Meera gets a first house. */
const HOUSE: Children = {
  schoolId: SCHOOL,
  groupId: UDAIGIRI,
  kind: "house",
  group: "Udaigiri",
  join: [
    { id: ROHAN, name: "Rohan Test", label: "8-A", from: { id: NILGIRI, name: "Nilgiri", post: "captain" } },
    { id: MEERA, name: "Meera Test", label: "8-A", from: null },
  ],
  leave: [],
};
const CAPTAIN: Captain = { schoolId: SCHOOL, groupId: UDAIGIRI, kind: "house", group: "Udaigiri", childId: MEERA, child: "Meera Test", label: "8-A", post: "captain", before: "vice_captain", joins: null, also: ["Aarav Test"] };

type Places = Awaited<ReturnType<ClubChildrenNow["places"]>>;
type Group = Awaited<ReturnType<ClubChildrenNow["group"]>>;
const running = (name: string): Group => ({ name, closedOn: null });
const CLUB_BEFORE: Places = { [ROHAN]: null, [AARAV]: { groupId: CHESS, post: "captain" } };
const CLUB_AFTER: Places = { [ROHAN]: { groupId: CHESS, post: null }, [AARAV]: null };
const HOUSE_BEFORE: Places = { [ROHAN]: { groupId: NILGIRI, post: "captain" }, [MEERA]: null };
const HOUSE_AFTER: Places = { [ROHAN]: { groupId: UDAIGIRI, post: null }, [MEERA]: { groupId: UDAIGIRI, post: null } };

function actions(over: Partial<ClubChildrenActions> = {}): ClubChildrenActions {
  return {
    saveGroupChildren: vi.fn(async (_slug, _group, list) => ({ ok: true as const, changed: list.length })),
    saveHouses: vi.fn(async (_slug, list) => ({ ok: true as const, changed: list.length })),
    setStudentGroupPost: vi.fn(async (_slug, memberId) => ({ ok: true as const, id: memberId })),
    ...over,
  };
}
/** The group as it stands, and each read of the children's places in turn, the last one kept. A child put back holds the post they had, unless told otherwise. */
function now(group: Group, ...places: Places[]): ClubChildrenNow {
  let i = 0;
  return { group: vi.fn(async () => group), places: vi.fn(async () => places[Math.min(i++, places.length - 1)]!), place: vi.fn(async () => ({ memberId: uid(777), post: "captain" as const })) };
}
const undoOf = (done: unknown) => ({ undoWith: (done as { undoWith: unknown }).undoWith }) as never;
const CHANGED = { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
const CHILDREN = "change_student_group_children";
const POST = "set_student_group_captain";

describe("the cards for the children and captains of a house, club or team", () => {
  it("are changes Rahat knows, each with its own server half", () => {
    for (const spec of CLUB_CHILDREN_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(CLUB_CHILDREN_CHANGES.map((c) => c.tool)).toEqual([CHILDREN, POST]);
  });

  it("says before Approve that Rohan joins the Chess Club, and that Aarav leaves it and is no longer its captain", () => {
    expect(groupChildrenChange.lines(CLUB)).toEqual([
      "Rohan Test (8-A) joins Chess Club",
      "The family sees it in Rahat, and gets the club's notices.",
      "Aarav Test (4-A) leaves Chess Club",
      "Aarav Test is no longer captain of Chess Club.",
    ]);
    expect(groupChildrenChange.lines({ ...CLUB, join: [], leave: [{ ...CLUB.leave[0]!, post: null }] })).toEqual(["Aarav Test (4-A) leaves Chess Club"]);
  });

  it("says which house Rohan leaves to join Udaigiri, and that a child taken out of a house has none", () => {
    expect(groupChildrenChange.lines(HOUSE)).toEqual([
      "Rohan Test (8-A) and Meera Test (8-A) join Udaigiri",
      "Their families see it in Rahat, and get the house's notices.",
      "Rohan Test (8-A) leaves Nilgiri",
      "Rohan Test is no longer captain of Nilgiri.",
    ]);
    expect(groupChildrenChange.lines({ ...HOUSE, join: [], leave: [{ id: AARAV, name: "Aarav Test", label: "4-A", post: null }] })).toEqual([
      "Aarav Test (4-A) leaves Udaigiri",
      "No house until given another.",
    ]);
  });

  it("calls it the Football team, on the card and in the record of what was done, when a club is called Football too", async () => {
    const team: Children = { ...CLUB, kind: "team", group: "Football", called: "Football team" };
    expect(GroupChildrenChange.safeParse(team).success).toBe(true);
    expect(groupChildrenChange.lines(team)).toEqual([
      "Rohan Test (8-A) joins Football team",
      "The family sees it in Rahat, and gets the team's notices.",
      "Aarav Test (4-A) leaves Football team",
      "Aarav Test is no longer captain of Football team.",
    ]);
    // What it is called on the card is not its name, which is what the card is checked against.
    expect(await clubChildrenRuntimes(actions(), now(running("Football"), CLUB_BEFORE, CLUB_AFTER))[CHILDREN]!.carryOut(team, CTX)).toMatchObject({
      ok: true,
      summary: "Put Rohan Test (8-A) in Football team, and took Aarav Test (4-A) out of it",
    });
    const captain: Captain = { ...CAPTAIN, kind: "team", group: "Football", called: "Football team", also: [], before: null };
    expect(groupCaptainChange.lines(captain)).toEqual(["Meera Test (8-A) becomes captain of Football team"]);
    expect(CLUB_CHILDREN_TITLES.captain(captain)).toBe("Make Meera Test captain of Football team");
    expect(CLUB_CHILDREN_SUMMARIES.captain(captain)).toBe("Made Meera Test (8-A) captain of Football team");
    const off: Captain = { ...captain, post: null, before: "captain" };
    expect(groupCaptainChange.lines(off)).toEqual(["Meera Test is no longer captain of Football team.", "Meera Test stays in Football team."]);
    expect(groupCaptainChange.deletes!(off)).toEqual({ what: "Meera Test as captain of Football team", note: "Meera Test stays in Football team.", verb: "remove" });
    expect(CLUB_CHILDREN_TITLES.captain(off)).toBe("Remove Meera Test as captain of Football team");
    expect(CLUB_CHILDREN_SUMMARIES.captain(off)).toBe("Took the post of captain of Football team from Meera Test (8-A)");
  });

  it("counts a whole Section on the card in place of forty names", () => {
    const section = Array.from({ length: 40 }, (_, i) => ({ id: uid(600 + i), name: `Child ${i}`, label: i < 38 ? "8-A" : null, from: null }));
    expect(groupChildrenChange.lines({ ...CLUB, join: section, leave: [] })[0]).toBe("40 children of 8-A join Chess Club");
    expect(groupChildrenChange.lines({ ...CLUB, join: section.map((c) => ({ ...c, label: null })), leave: [] })[0]).toBe("40 children join Chess Club");
  });

  it("says from which day Meera is in the club when Meera starts at the school on 5 January, on the card and once it is done", async () => {
    const child = { id: MEERA, name: "Meera Test", label: null, from: null };
    const later = { ...child, starts: { on: "2027-01-05", latest: false } };
    const meera: Children = { ...CLUB, join: [later], leave: [] };
    expect(GroupChildrenChange.safeParse(meera).data).toEqual(meera);
    expect(groupChildrenChange.lines(meera)).toEqual(["Meera Test joins Chess Club from 5 January 2027", "The family sees it in Rahat, and gets the club's notices, from that day."]);
    const places: Places = { [MEERA]: { groupId: CHESS, post: null } };
    expect(await clubChildrenRuntimes(actions(), now(running("Chess Club"), { [MEERA]: null }, places))[CHILDREN]!.carryOut(meera, CTX)).toMatchObject({ ok: true, summary: "Put Meera Test in Chess Club from 5 January 2027" });

    // Beside Rohan, who joins today, and Zoya, whose admission this teacher may not read.
    const zoya = { ...child, id: uid(104), name: "Zoya Test", starts: { on: "2027-01-11", latest: true } };
    const three: Children = { ...CLUB, join: [zoya, later, CLUB.join[0]!] };
    expect(groupChildrenChange.lines(three).slice(0, 4)).toEqual([
      "Rohan Test (8-A) joins Chess Club",
      "Meera Test joins Chess Club from 5 January 2027",
      "Zoya Test joins Chess Club from their first day at the school, 11 January 2027 at the latest",
      "Their families see it in Rahat, and get the club's notices, each from the day their child is in it.",
    ]);
    expect(CLUB_CHILDREN_SUMMARIES.children(three)).toBe(
      "Put Rohan Test (8-A) in Chess Club, Meera Test from 5 January 2027, Zoya Test from their first day at the school, 11 January 2027 at the latest, and took Aarav Test (4-A) out of it",
    );
    // Two who start on one day share a line.
    expect(groupChildrenChange.lines({ ...meera, join: [later, { ...later, id: uid(105), name: "Ira Test" }] })[0]).toBe("Meera Test and Ira Test join Chess Club from 5 January 2027");
  });

  it("holds each child once, someone at least and a hundred at most, and a former house only for a house", () => {
    const ok = (p: unknown) => GroupChildrenChange.safeParse(p).success;
    expect([ok(CLUB), ok(HOUSE)]).toEqual([true, true]);
    expect(ok({ ...CLUB, join: [], leave: [] })).toBe(false);
    expect(ok({ ...CLUB, leave: [{ ...CLUB.leave[0]!, id: ROHAN }] })).toBe(false);
    expect(ok({ ...HOUSE, kind: "club" })).toBe(false);
    expect(ok({ ...CLUB, join: Array.from({ length: 101 }, (_, i) => ({ id: uid(600 + i), name: "A Child", label: "8-A", from: null })) })).toBe(false);
  });

  it("says Meera is vice-captain now and will be captain instead, and who else is captain", () => {
    expect(groupCaptainChange.lines(CAPTAIN)).toEqual([
      "Meera Test (8-A) becomes captain of Udaigiri",
      "Meera Test is vice-captain now, and will be captain instead.",
      "Aarav Test stays captain too.",
    ]);
    expect(groupCaptainChange.lines({ ...CAPTAIN, before: null, also: [] })).toEqual(["Meera Test (8-A) becomes captain of Udaigiri"]);
    expect(groupCaptainChange.deletes!(CAPTAIN)).toBeNull();
    expect(GroupCaptain.safeParse({ ...CAPTAIN, before: "captain" }).success).toBe(false);
  });

  it("says from which day Meera is captain when Meera joins the house later", () => {
    const later: Captain = { ...CAPTAIN, joins: "2027-01-05", also: [] };
    expect(groupCaptainChange.lines(later)).toEqual(["Meera Test (8-A) becomes captain of Udaigiri from 5 January 2027", "Meera Test is vice-captain from 5 January 2027, and will be captain instead."]);
    expect(CLUB_CHILDREN_SUMMARIES.captain(later)).toBe("Made Meera Test (8-A) captain of Udaigiri from 5 January 2027");
  });

  it("asks once more before Aarav's post is taken away, in the page's words", () => {
    const off: Captain = { ...CAPTAIN, childId: AARAV, child: "Aarav Test", label: "4-A", post: null, before: "captain", also: [] };
    expect(groupCaptainChange.lines(off)).toEqual(["Aarav Test is no longer captain of Udaigiri.", "Aarav Test stays in Udaigiri."]);
    expect(groupCaptainChange.deletes!(off)).toEqual({ what: "Aarav Test as captain of Udaigiri", note: "Aarav Test stays in Udaigiri.", verb: "remove" });
  });
});

describe("carrying out and undoing who is in a house, club or team", () => {
  it("saves both children at once as the Chess Club's own page does, and Undo puts them back", async () => {
    const act = actions();
    const change = clubChildrenRuntimes(act, now(running("Chess Club"), CLUB_BEFORE, CLUB_AFTER))[CHILDREN]!;
    const done = await change.carryOut(CLUB, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Put Rohan Test (8-A) in Chess Club, and took Aarav Test (4-A) out of it" });
    expect(act.saveGroupChildren).toHaveBeenCalledExactlyOnceWith("dev-school", CHESS, [
      { student: ROHAN, joins: true },
      { student: AARAV, joins: false },
    ]);
    expect(await change.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(act.saveGroupChildren).toHaveBeenLastCalledWith("dev-school", CHESS, [
      { student: ROHAN, joins: false },
      { student: AARAV, joins: true },
    ]);
    expect(act.saveHouses).not.toHaveBeenCalled();
    // The database gave Aarav the captain's post back with the place.
    expect(act.setStudentGroupPost).not.toHaveBeenCalled();
  });

  it("moves Rohan to Udaigiri through Give houses, and Undo gives Nilgiri back and leaves Meera without a house", async () => {
    const act = actions();
    const change = clubChildrenRuntimes(act, now(running("Udaigiri"), HOUSE_BEFORE, HOUSE_AFTER))[CHILDREN]!;
    const done = await change.carryOut(HOUSE, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Put Rohan Test (8-A) and Meera Test (8-A) in Udaigiri" });
    expect(act.saveHouses).toHaveBeenCalledExactlyOnceWith("dev-school", [
      { student: ROHAN, house: UDAIGIRI },
      { student: MEERA, house: UDAIGIRI },
    ]);
    expect(await change.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(act.saveHouses).toHaveBeenLastCalledWith("dev-school", [
      { student: ROHAN, house: NILGIRI },
      { student: MEERA, house: null },
    ]);
    expect(act.saveGroupChildren).not.toHaveBeenCalled();
  });

  it("takes Aarav out of Udaigiri, and Undo puts Aarav back in it", async () => {
    const act = actions();
    const out: Children = { ...HOUSE, join: [], leave: [{ id: AARAV, name: "Aarav Test", label: "4-A", post: null }] };
    const change = clubChildrenRuntimes(act, now(running("Udaigiri"), { [AARAV]: { groupId: UDAIGIRI, post: null } }, { [AARAV]: null }))[CHILDREN]!;
    const done = await change.carryOut(out, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Took Aarav Test (4-A) out of Udaigiri" });
    expect(act.saveHouses).toHaveBeenCalledWith("dev-school", [{ student: AARAV, house: null }]);
    expect(await change.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(act.saveHouses).toHaveBeenLastCalledWith("dev-school", [{ student: AARAV, house: UDAIGIRI }]);
  });

  it("saves nothing once a child joined, left, changed house or became captain, or the club closed or changed its name, after the card was made", async () => {
    const act = actions();
    const club = (group: Group, places: Places) => clubChildrenRuntimes(act, now(group, places))[CHILDREN]!.carryOut(CLUB, CTX);
    expect(await club(running("Chess Club"), { ...CLUB_BEFORE, [ROHAN]: { groupId: CHESS, post: null } })).toEqual(CHANGED);
    expect(await club(running("Chess Club"), { ...CLUB_BEFORE, [AARAV]: null })).toEqual(CHANGED);
    expect(await club(running("Chess Club"), { ...CLUB_BEFORE, [AARAV]: { groupId: CHESS, post: "vice_captain" } })).toEqual(CHANGED);
    expect(await club(running("Chess and Draughts"), CLUB_BEFORE)).toEqual(CHANGED);
    expect(await club({ name: "Chess Club", closedOn: "2026-12-22" }, CLUB_BEFORE)).toEqual(CHANGED);
    expect(await club(null, CLUB_BEFORE)).toEqual(CHANGED);
    expect(await clubChildrenRuntimes(act, now(running("Udaigiri"), { ...HOUSE_BEFORE, [MEERA]: { groupId: NILGIRI, post: null } }))[CHILDREN]!.carryOut(HOUSE, CTX)).toEqual(CHANGED);
    expect(act.saveGroupChildren).not.toHaveBeenCalled();
    expect(act.saveHouses).not.toHaveBeenCalled();
  });

  it("leaves the children as they are at Undo once someone changed them since: Rohan made captain, or Aarav put back", async () => {
    for (const since of [{ ...CLUB_AFTER, [ROHAN]: { groupId: CHESS, post: "captain" as const } }, { ...CLUB_AFTER, [AARAV]: { groupId: CHESS, post: null } }]) {
      const act = actions();
      const change = clubChildrenRuntimes(act, now(running("Chess Club"), CLUB_BEFORE, CLUB_AFTER, since))[CHILDREN]!;
      const done = await change.carryOut(CLUB, CTX);
      expect(await change.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(act.saveGroupChildren).toHaveBeenCalledTimes(1);
    }
  });

  it("can still be undone when the look after the save failed", async () => {
    const act = actions();
    const reads: ClubChildrenNow = { ...now(running("Chess Club")), group: vi.fn(async () => running("Chess Club")), places: vi.fn<ClubChildrenNow["places"]>().mockResolvedValueOnce(CLUB_BEFORE).mockRejectedValueOnce(new Error("out of reach")).mockResolvedValue(CLUB_AFTER) };
    const change = clubChildrenRuntimes(act, reads)[CHILDREN]!;
    const done = await change.carryOut(CLUB, CTX);
    expect(done).toMatchObject({ ok: true });
    expect(await change.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
  });

  // One who joined today leaves no earlier place behind, so the database has no post to give back.
  it("gives Aarav the captain's post back at Undo when Aarav joined only today, and Rohan's in Nilgiri the same way", async () => {
    for (const [card, group, before, after, from] of [
      [CLUB, "Chess Club", CLUB_BEFORE, CLUB_AFTER, CHESS],
      [HOUSE, "Udaigiri", HOUSE_BEFORE, HOUSE_AFTER, NILGIRI],
    ] as const) {
      const act = actions();
      const reads: ClubChildrenNow = { ...now(running(group), before, after), place: vi.fn(async () => ({ memberId: uid(888), post: null })) };
      const change = clubChildrenRuntimes(act, reads)[CHILDREN]!;
      expect(await change.undo(undoOf(await change.carryOut(card, CTX)), CTX)).toEqual({ ok: true, outcome: "undone" });
      expect(reads.place).toHaveBeenCalledExactlyOnceWith(CTX.db, from, card === CLUB ? AARAV : ROHAN);
      expect(act.setStudentGroupPost).toHaveBeenCalledExactlyOnceWith("dev-school", uid(888), "captain");
    }
  });

  it("says why in the page's words when the page refuses", async () => {
    const act = actions({ saveGroupChildren: vi.fn(async () => ({ ok: false as const, error: "Only your school's admin and whoever is in charge choose the children." })) });
    expect(await clubChildrenRuntimes(act, now(running("Chess Club"), CLUB_BEFORE))[CHILDREN]!.carryOut(CLUB, CTX)).toEqual({
      ok: false,
      reason: "refused",
      words: "Rahat couldn't do it: Only your school's admin and whoever is in charge choose the children.",
    });
  });
});

describe("carrying out and undoing a captain", () => {
  type Place = Awaited<ReturnType<ClubChildrenNow["place"]>>;
  const [before, after]: Place[] = [{ memberId: uid(501), post: "vice_captain" }, { memberId: uid(501), post: "captain" }];
  /** Udaigiri as it stands when the card is carried out, and Meera's place in it now. */
  const meera = (act: ClubChildrenActions, place: Place, group: Group = running("Udaigiri")) => clubChildrenRuntimes(act, { ...now(group, {}), place: vi.fn(async () => place) })[POST]!;

  it("makes Meera captain, and Undo makes Meera vice-captain again", async () => {
    const act = actions();
    const done = await meera(act, before).carryOut(CAPTAIN, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Made Meera Test (8-A) captain of Udaigiri" });
    expect(act.setStudentGroupPost).toHaveBeenCalledExactlyOnceWith("dev-school", uid(501), "captain");
    // Taken out and put back since, still captain: another place in the same house.
    expect(await meera(act, { memberId: uid(502), post: "captain" }).undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(act.setStudentGroupPost).toHaveBeenLastCalledWith("dev-school", uid(502), "vice_captain");
  });

  it("takes the post from Meera, and leaves it as it is at Undo once Meera was given another or left the house", async () => {
    const off: Captain = { ...CAPTAIN, post: null, also: [] };
    const act = actions();
    const done = await meera(act, before).carryOut(off, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Took the post of vice-captain of Udaigiri from Meera Test (8-A)" });
    for (const since of [after, null]) expect(await meera(act, since).undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(act.setStudentGroupPost).toHaveBeenCalledExactlyOnceWith("dev-school", uid(501), null);
  });

  it("names nobody once Meera left the house, holds another post, or the house closed or changed its name", async () => {
    const act = actions();
    for (const place of [null, after]) expect(await meera(act, place).carryOut(CAPTAIN, CTX)).toEqual(CHANGED);
    for (const group of [null, running("Aravali"), { name: "Udaigiri", closedOn: "2026-12-22" }]) expect(await meera(act, before, group).carryOut(CAPTAIN, CTX)).toEqual(CHANGED);
    expect(act.setStudentGroupPost).not.toHaveBeenCalled();
  });
});
