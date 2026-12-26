// Tests what the admin can have Rahat prepare for the houses, clubs and teams, and what it says instead of a card that could only fail.
import { describe, expect, it, vi } from "vitest";
import type { PointsPage } from "@/app/[school]/admin/clubs/points/read";
import type { StudentGroupView } from "@/app/[school]/admin/clubs/read";
import { CARD_WAITING } from "../cards";
import { changeSpec } from "../changes";
import type { ServerSupabase, StaffToolContext } from "./context";
import { housePointTools, setupClubTools, type SetupClubReads } from "./setup-clubs";

vi.mock("server-only", () => ({}));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TODAY = "2026-12-22";
const context = (admin = true): StaffToolContext => ({ db: {} as ServerSupabase, userId: "u", schoolId: uid(1), slug: "dev-school", today: TODAY, sections: async () => [], who: { admin, codes: [] } });

const group = (over: Partial<StudentGroupView>): StudentGroupView => ({ id: "", kind: "club", name: "", colour: null, note: null, closedOn: null, children: 0, inCharge: [], ...over });
const CHESS = group({ id: uid(10), name: "Chess Club", note: "Fridays, last period", children: 2, inCharge: [{ id: uid(30), staffId: uid(31), name: "Sunita Teacher", from: "2026-04-01", to: null }] });
const DRAMA = group({ id: uid(11), name: "Drama Club", closedOn: "2026-11-30" });
const FOOTBALL_CLUB = group({ id: uid(12), name: "Football", children: 20 });
const FOOTBALL_TEAM = group({ id: uid(13), kind: "team", name: "Football", children: 15 });
const NILGIRI = group({ id: uid(20), kind: "house", name: "Nilgiri", colour: "green", children: 138 });
const UDAIGIRI = group({ id: uid(21), kind: "house", name: "Udaigiri", colour: "blue", children: 140 });
const ALL = [CHESS, DRAMA, FOOTBALL_CLUB, FOOTBALL_TEAM, NILGIRI, UDAIGIRI];
const POINTS: Pick<PointsPage, "session" | "houses"> = {
  session: { name: "2026-27", from: "2026-04-01", to: TODAY },
  houses: [
    { id: NILGIRI.id, name: "Nilgiri", colour: "green", points: 0 },
    { id: UDAIGIRI.id, name: "Udaigiri", colour: "blue", points: 35 },
  ],
};
const reads = (over: Partial<SetupClubReads> = {}): SetupClubReads => ({ groups: vi.fn(async () => ALL), points: vi.fn(async () => POINTS), ...over });

const run = (name: string, input: Record<string, unknown>, r = reads(), ctx = context()) => {
  const tool = [...setupClubTools(ctx, r), ...housePointTools(ctx, r)].find((t) => t.name === name)!;
  return tool.run(tool.input.parse(input), undefined);
};
const change = (input: Record<string, unknown>, r?: SetupClubReads, ctx?: StaffToolContext) => run("change_house_club_team", { kind: null, group: null, name: null, colour: null, note: null, ...input }, r, ctx);
const points = (input: Record<string, unknown>, r?: SetupClubReads, ctx?: StaffToolContext) => run("give_house_points", { reason: null, on: null, ...input }, r, ctx);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const said = (o: { output: unknown }) => (o.output as any).notProposed as string | undefined;

describe("a house, club or team changed from the Rahat bar", () => {
  it("prepares nothing for anyone but the admin, and reads nothing for them", async () => {
    const r = reads();
    for (const o of [await change({ do: "add", kind: "club", name: "Robotics Club" }, r, context(false)), await points({ houses: [{ house: "Udaigiri", points: 20 }] }, r, context(false))]) {
      expect(o.card).toBeUndefined();
      expect(o.line).toBe("Not this person's work");
    }
    expect(r.groups).not.toHaveBeenCalled();
    expect(r.points).not.toHaveBeenCalled();
  });

  it("puts a new Robotics Club on a card, which can't be undone", async () => {
    const o = await change({ do: "add", kind: "club", name: " Robotics  Club", note: "Mondays, after school" });
    expect(o.output).toEqual({ waiting: CARD_WAITING, card: "Add Robotics Club to the school's clubs" });
    expect(o.card).toEqual({
      tool: "add_student_group",
      title: "Add Robotics Club to the school's clubs",
      proposal: { schoolId: uid(1), kind: "club", name: "Robotics Club", colour: null, note: "Mondays, after school" },
      cannotUndo: true,
    });
  });

  it("asks which kind and what name, and never gives a club a colour", async () => {
    expect(said(await change({ do: "add", name: "Robotics" }))).toBe("Ask the admin whether it is a house, a club or a team.");
    expect(said(await change({ do: "add", kind: "team" }))).toBe("Ask the admin what the team is called.");
    expect(said(await change({ do: "add", kind: "club", name: "Robotics Club", colour: "red" }))).toContain("Only a house has a colour");
    expect((await change({ do: "add", kind: "house", name: "Shivalik", colour: "red" })).card?.proposal).toMatchObject({ kind: "house", colour: "red" });
  });

  it("refuses a second Chess Club while one runs, and says when a closed one had the name", async () => {
    expect(said(await change({ do: "add", kind: "club", name: "chess club" }))).toBe("Your school already has a club with that name.");
    // A team may share a club's name.
    expect((await change({ do: "add", kind: "team", name: "Chess Club" })).card).toBeDefined();
    const again = await change({ do: "add", kind: "club", name: "Drama Club" });
    expect(again.card).toBeDefined();
    expect(again.output).toMatchObject({ note: "A club of that name closed on 30 Nov 2026. If the admin means that one, reopen it instead of approving this card." });
  });

  it("changes only what the admin named, and the card holds how it was", async () => {
    const o = await change({ do: "change", group: "the chess club", name: "Chess and Draughts" });
    expect(o.card).toMatchObject({
      tool: "edit_student_group",
      title: "Rename Chess Club to Chess and Draughts",
      cannotUndo: false,
      proposal: { groupId: CHESS.id, name: "Chess and Draughts", colour: null, note: "Fridays, last period", before: { name: "Chess Club", colour: null, note: "Fridays, last period" } },
    });
    expect((await change({ do: "change", group: "Chess Club", note: "" })).card?.proposal).toMatchObject({ name: "Chess Club", note: null });
    expect((await change({ do: "change", group: "Udaigiri", colour: "none" })).card?.proposal).toMatchObject({ name: "Udaigiri", colour: null });
  });

  it("says why instead of a change that would be refused or change nothing", async () => {
    expect(said(await change({ do: "change", group: "Chess Club", name: "Chess Club" }))).toContain("Nothing would change");
    expect(said(await change({ do: "change", group: "Chess Club", name: "football" }))).toBe("Your school already has a club with that name.");
    expect(said(await change({ do: "change", group: "Chess Club", colour: "red" }))).toBe("Only a house has a colour, and Chess Club is a club.");
    expect(said(await change({ do: "change", group: "Drama Club", note: "Mondays" }))).toBe("Drama Club closed on 30 Nov 2026. It has to be opened again before it can change.");
    expect(said(await change({ do: "close" }))).toBe("Ask the admin which house, club or team.");
  });

  it("asks which Football the admin means, unless they say it is the team", async () => {
    const o = await change({ do: "close", group: "Football" });
    expect(o.card).toBeUndefined();
    expect(o.output).toEqual({ whichOne: 'More than one is called "Football". Ask which they mean.', called: ["Football (club)", "Football (team)"] });
    expect((await change({ do: "close", group: "Football", kind: "team" })).card?.proposal).toMatchObject({ groupId: FOOTBALL_TEAM.id });
  });

  it("says on every card which Football it is, and calls one that shares its name with none by its name alone", async () => {
    const title = async (input: Record<string, unknown>, r?: SetupClubReads) => (await change(input, r)).card?.title;
    const lines = async (input: Record<string, unknown>, r?: SetupClubReads) => {
      const { card } = await change(input, r);
      return changeSpec(card!.tool)!.lines(card!.proposal);
    };
    const team = { group: "Football", kind: "team" };
    expect(await title({ do: "close", ...team })).toBe("Close Football team");
    expect((await lines({ do: "close", ...team }))[0]).toBe("Close Football team");
    expect(await title({ do: "change", ...team, name: "Junior Football" })).toBe("Rename Football team to Junior Football");
    expect(await lines({ do: "change", ...team, name: "Junior Football" })).toEqual(["Football team is called Junior Football"]);
    expect((await lines({ do: "change", ...team, note: "Mondays" }))[0]).toBe("Football team keeps its name");
    const closed = reads({ groups: async () => [FOOTBALL_CLUB, { ...FOOTBALL_TEAM, closedOn: "2026-11-30" }] });
    expect(await title({ do: "reopen", group: "Football team" }, closed)).toBe("Open Football team again");
    expect((await lines({ do: "reopen", group: "Football team" }, closed))[0]).toBe("Open Football team again");
    expect(await title({ do: "close", group: "Chess Club" })).toBe("Close Chess Club");
  });

  it("never closes the Football team when the admin says the Football club, which has closed or never was", async () => {
    const closed = reads({ groups: async () => [{ ...FOOTBALL_CLUB, closedOn: "2026-11-30" }, FOOTBALL_TEAM] });
    expect(said(await change({ do: "close", group: "the Football club" }, closed))).toBe("Football club closed on 30 Nov 2026.");
    const none = await change({ do: "close", group: "the Football club" }, reads({ groups: async () => [FOOTBALL_TEAM] }));
    expect(none.card).toBeUndefined();
    expect(none.output).toMatchObject({ whichOne: 'No club is called "the Football club". Ask whether this is the one they mean.', called: ["Football (team)"] });
    // To open again: the club that runs is open, whatever closed team shares its name.
    const teamClosed = reads({ groups: async () => [FOOTBALL_CLUB, { ...FOOTBALL_TEAM, closedOn: "2026-11-30" }] });
    expect(said(await change({ do: "reopen", group: "the Football club" }, teamClosed))).toBe("Football club is open already.");
  });

  it("closes the Chess Club by a card that names its 2 children and who is in charge", async () => {
    const o = await change({ do: "close", group: "Chess Club" });
    expect(o.card).toMatchObject({ tool: "close_student_group", cannotUndo: true, proposal: { groupId: CHESS.id, children: 2, inCharge: ["Sunita Teacher"] } });
    // In charge until 31 December and again from 5 January, she is named once (#1811's review).
    const twice = [{ ...CHESS.inCharge[0]!, to: "2026-12-31" }, { ...CHESS.inCharge[0]!, id: uid(32), from: "2027-01-05" }];
    expect((await change({ do: "close", group: "Chess Club" }, reads({ groups: async () => [{ ...CHESS, inCharge: twice }] }))).card).toMatchObject({ proposal: { inCharge: ["Sunita Teacher"] } });
    expect(said(await change({ do: "close", group: "Drama Club" }))).toBe("Drama Club closed on 30 Nov 2026.");
  });

  it("opens a closed club again, but not while a running one has its name", async () => {
    expect((await change({ do: "reopen", group: "Drama" })).card).toMatchObject({ tool: "reopen_student_group", title: "Open Drama Club again", cannotUndo: true, proposal: { groupId: DRAMA.id, closedOn: "2026-11-30" } });
    expect(said(await change({ do: "reopen", group: "Chess Club" }))).toBe("Chess Club is open already.");
    const second = group({ id: uid(14), name: "Drama Club" });
    expect(said(await change({ do: "reopen", group: "Drama Club" }, reads({ groups: async () => [...ALL, second] })))).toBe("Your school already has a club with that name. Rename that one first.");
  });
});

describe("house points given from the Rahat bar", () => {
  it("puts Udaigiri's 20 points for the quiz on a card, with the other houses at none for Edit", async () => {
    const o = await points({ houses: [{ house: "udaigiri house", points: 20 }], reason: "Inter-house quiz" });
    expect(o.card).toEqual({
      tool: "give_house_points",
      title: "Give the houses points",
      cannotUndo: false,
      proposal: {
        schoolId: uid(1),
        houses: [
          { houseId: NILGIRI.id, house: "Nilgiri", points: null },
          { houseId: UDAIGIRI.id, house: "Udaigiri", points: 20 },
        ],
        reason: "Inter-house quiz",
        on: TODAY,
      },
    });
    expect(o.line).toBe("Card waiting: give Udaigiri +20");
  });

  it("knows a house by its colour, and takes points off with a number below 0", async () => {
    const o = await points({ houses: [{ house: "the green house", points: -5 }, { house: "blue", points: 10 }], on: "2026-12-18" });
    expect(changeSpec("give_house_points")!.lines(o.card!.proposal)).toEqual(["Nilgiri −5 and Udaigiri +10", "Day: 18 Dec 2026"]);
  });

  it("never gives points to a club, twice to one house, or none at all", async () => {
    const chess = await points({ houses: [{ house: "Chess Club", points: 20 }] });
    expect(chess.card).toBeUndefined();
    expect(chess.output).toMatchObject({ there: ["Nilgiri (house)", "Udaigiri (house)"] });
    expect(said(await points({ houses: [{ house: "Udaigiri", points: 20 }, { house: "blue", points: 5 }] }))).toBe("Udaigiri is named twice. Ask the admin how many points it gets.");
    expect(said(await points({ houses: [{ house: "Udaigiri", points: 0 }] }))).toBe("Ask the admin how many points each house gets.");
  });

  it("gives them only for a day of this session up to today", async () => {
    for (const on of ["2026-12-23", "2026-03-31"]) expect(said(await points({ houses: [{ house: "Udaigiri", points: 20 }], on }))).toBe("Points are for a day from 1 Apr 2026 to 22 Dec 2026.");
    // The first day and the last are both this session's.
    for (const on of ["2026-04-01", TODAY]) expect((await points({ houses: [{ house: "Udaigiri", points: 20 }], on })).card?.proposal).toMatchObject({ on });
    const with_ = (session: PointsPage["session"], houses = POINTS.houses) => reads({ points: async () => ({ session, houses }) });
    const give = { houses: [{ house: "Udaigiri", points: 20 }] };
    expect(said(await points(give, with_({ name: "2027-28", from: "2027-04-01", to: TODAY })))).toBe("2027-28 begins on 1 Apr 2027. You can add points from that day.");
    expect(said(await points(give, with_(null)))).toBe("Your school has no session running yet.");
    expect(said(await points(give, with_(POINTS.session, [])))).toBe("Your school has no houses yet. Add them first.");
  });
});
