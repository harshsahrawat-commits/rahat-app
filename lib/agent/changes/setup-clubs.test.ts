// Tests the admin's cards for houses, clubs and teams: what each says before Approve, that it carries out only what it showed, and what Undo puts back.
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { tableRows } from "@/lib/test-utils/table-rows";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import {
  addStudentGroupChange,
  closeStudentGroupChange,
  editStudentGroupChange,
  giveHousePointsChange,
  HousePoints,
  reopenStudentGroupChange,
  SETUP_CLUB_CHANGES,
  type GroupClose,
  type GroupEdit,
} from "./setup-clubs";
import { REAL_SETUP_CLUB_NOW, setupClubRuntimes, type SetupClubActions, type SetupClubNow } from "./setup-clubs-run";
import { SETUP_WORDS } from "./setup-run";

vi.mock("server-only", () => ({}));

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = uid(1);
const CHESS = uid(10);
const DRAMA = uid(11);
const UDAIGIRI = uid(20);
const NILGIRI = uid(21);
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

const EDIT: GroupEdit = { schoolId: SCHOOL, groupId: CHESS, kind: "club", name: "Chess and Draughts", colour: null, note: "Fridays, last period", before: { name: "Chess Club", colour: null, note: null } };
const CLOSE: GroupClose = { schoolId: SCHOOL, groupId: CHESS, kind: "club", name: "Chess Club", children: 2, inCharge: ["Sunita Teacher"] };
const REOPEN = { schoolId: SCHOOL, groupId: DRAMA, kind: "club" as const, name: "Drama Club", closedOn: "2026-11-30" };
const POINTS: HousePoints = {
  schoolId: SCHOOL,
  houses: [
    { houseId: NILGIRI, house: "Nilgiri", points: null },
    { houseId: UDAIGIRI, house: "Udaigiri", points: 20 },
  ],
  reason: "Inter-house quiz",
  on: "2026-12-21",
};

type Group = Awaited<ReturnType<SetupClubNow["groups"]>>[number];
const inCharge = (name: string) => ({ id: uid(300), staffId: uid(301), name, from: "2026-04-01", to: null });
const chess = (over: Partial<Group> = {}): Group => ({ id: CHESS, kind: "club", name: "Chess Club", colour: null, note: null, closedOn: null, children: 2, inCharge: [inCharge("Sunita Teacher")], ...over });
const drama = (over: Partial<Group> = {}): Group => ({ id: DRAMA, kind: "club", name: "Drama Club", colour: null, note: null, closedOn: "2026-11-30", children: 0, inCharge: [], ...over });
const house = (id: string, name: string, over: Partial<Group> = {}): Group => ({ id, kind: "house", name, colour: null, note: null, closedOn: null, children: 140, inCharge: [], ...over });

function actions(over: Partial<SetupClubActions> = {}): SetupClubActions {
  return {
    addStudentGroup: vi.fn(async () => ({ ok: true as const, id: uid(70) })),
    changeStudentGroup: vi.fn(async () => ({ ok: true as const, id: CHESS })),
    closeStudentGroup: vi.fn(async () => ({ ok: true as const, id: CHESS })),
    reopenStudentGroup: vi.fn(async () => ({ ok: true as const, id: DRAMA })),
    giveHousePoints: vi.fn(async () => ({ ok: true as const })),
    takeBackHousePoints: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}
const now = (groups: Group[] = [chess(), drama(), house(NILGIRI, "Nilgiri"), house(UDAIGIRI, "Udaigiri")], entries: string[] = []): SetupClubNow => ({
  groups: vi.fn(async () => groups),
  counting: vi.fn(async () => entries),
});
const undoOf = (done: unknown) => ({ undoWith: (done as { undoWith: unknown }).undoWith }) as never;
const CHANGED = { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };

describe("the admin's cards for houses, clubs and teams", () => {
  it("are changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_CLUB_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_CLUB_CHANGES).toHaveLength(5);
  });

  it("says before the Robotics Club is added that it starts empty, who reads its note, and that it can only be closed", () => {
    expect(addStudentGroupChange.lines({ schoolId: SCHOOL, kind: "club", name: "Robotics Club", colour: null, note: "Mondays, after school" })).toEqual([
      "Robotics Club joins the school's clubs",
      "Note: Mondays, after school",
      "All staff and the children's families read this.",
      "It starts with no children and nobody in charge.",
      "A club is never deleted, so this can't be undone from here: close it if it was a mistake.",
    ]);
    expect(addStudentGroupChange.lines({ schoolId: SCHOOL, kind: "house", name: "Shivalik", colour: "red", note: null })[0]).toBe("Shivalik joins the school's houses, red");
  });

  it("asks for a colour only for a house, and takes an empty one as none", () => {
    const shivalik = { schoolId: SCHOOL, kind: "house", name: "Shivalik", colour: "red", note: null };
    expect(fieldsOf(addStudentGroupChange, shivalik).map((f) => f.key)).toEqual(["name", "colour", "note"]);
    expect(fieldsOf(editStudentGroupChange, EDIT).map((f) => f.key)).toEqual(["name", "note"]);
    expect(editedVersion(addStudentGroupChange, shivalik, { name: " Shivalik  House ", colour: "", note: "" })).toEqual({ schoolId: SCHOOL, kind: "house", name: "Shivalik House", colour: null, note: null });
    expect(addStudentGroupChange.schema.safeParse({ ...shivalik, kind: "club" }).success).toBe(false);
  });

  it("names on the Close card the Chess Club, how many children leave it today, who is no longer in charge, and that the children don't come back by themselves", () => {
    const lines = (over: Partial<GroupClose>) => closeStudentGroupChange.lines({ ...CLOSE, ...over });
    // Approve closes it with no second box, so the card also says they don't come back by themselves (the coordinator, 26 December 2026).
    expect(lines({})).toEqual(["Close Chess Club", "Its 2 children leave it today, and Sunita Teacher is no longer in charge.", "You can open it again later, but it then starts empty: its children don't come back by themselves."]);
    expect(lines({ children: 1 }).slice(1)).toEqual(["Its 1 child leaves it today, and Sunita Teacher is no longer in charge.", "You can open it again later, but it then starts empty: the child doesn't come back by themselves."]);
    expect(lines({ children: 0, inCharge: [] })).toEqual(["Close Chess Club", "You can open it again later; it then starts empty."]);
    expect(reopenStudentGroupChange.lines(REOPEN)[1]).toBe("It closed on 30 Nov 2026. It starts empty: put its children and the teacher in charge back in.");
  });

  it("shows on a change only what changes", () => {
    expect(editStudentGroupChange.lines(EDIT)).toEqual(["Chess Club is called Chess and Draughts", "Note: Fridays, last period", "All staff and the children's families read this."]);
    const blue = { name: "Udaigiri", colour: "blue" as const, note: "Ground floor" };
    expect(editStudentGroupChange.lines({ schoolId: SCHOOL, groupId: UDAIGIRI, kind: "house", ...blue, colour: "red", note: null, before: blue })).toEqual(["Udaigiri keeps its name", "Colour: Red, in place of Blue", "Its note goes: Ground floor"]);
  });
});

describe("carrying out and undoing a house, club or team's card", () => {
  it("records which Football was closed, renamed or opened again, and still finds it under its own name", async () => {
    const act = actions();
    const football = { kind: "team" as const, name: "Football", called: "Football team" };
    const run = (tool: string, proposal: Record<string, unknown>, g: Group) => setupClubRuntimes(act, now([g]))[tool]!.carryOut(proposal, CTX);
    expect(await run("close_student_group", { ...CLOSE, ...football }, chess({ kind: "team", name: "Football" }))).toMatchObject({ ok: true, summary: "Closed Football team" });
    expect(await run("reopen_student_group", { ...REOPEN, ...football }, drama({ kind: "team", name: "Football" }))).toMatchObject({ ok: true, summary: "Opened Football team again" });
    const before = { name: "Football", colour: null, note: null };
    const edit = { schoolId: SCHOOL, groupId: CHESS, kind: "team", called: "Football team", before };
    expect(await run("edit_student_group", { ...edit, name: "Junior Football", colour: null, note: null }, chess({ kind: "team", name: "Football" }))).toMatchObject({ ok: true, summary: "Renamed Football team to Junior Football" });
    expect(await run("edit_student_group", { ...edit, name: "Football", colour: null, note: "Mondays" }, chess({ kind: "team", name: "Football" }))).toMatchObject({ ok: true, summary: "Changed Football team" });
  });

  it("adds the Robotics Club through School set-up's own action, with no Undo", async () => {
    const act = actions();
    const add = setupClubRuntimes(act, now()).add_student_group!;
    const done = await add.carryOut({ schoolId: SCHOOL, kind: "club", name: "Robotics Club", colour: null, note: null }, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Added Robotics Club to the school's clubs" });
    expect(act.addStudentGroup).toHaveBeenCalledWith("dev-school", { kind: "club", name: "Robotics Club", colour: null, note: null });
    expect(await add.undo(undoOf(done), CTX)).toEqual({ ok: false, words: "This can't be undone from here." });
  });

  it("renames the Chess Club and names it back by Undo, unless someone renamed it since", async () => {
    const act = actions();
    const done = await setupClubRuntimes(act, now()).edit_student_group!.carryOut(EDIT, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Renamed Chess Club to Chess and Draughts" });
    const after = chess({ name: "Chess and Draughts", note: "Fridays, last period" });
    expect(await setupClubRuntimes(act, now([after])).edit_student_group!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(act.changeStudentGroup).toHaveBeenLastCalledWith("dev-school", CHESS, EDIT.before);
    vi.mocked(act.changeStudentGroup).mockClear();
    expect(await setupClubRuntimes(act, now([{ ...after, name: "Board Games" }])).edit_student_group!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupClubRuntimes(act, now([{ ...after, closedOn: "2026-12-22" }])).edit_student_group!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(act.changeStudentGroup).not.toHaveBeenCalled();
  });

  it("refuses to change the Chess Club once someone changed it after the card was made", async () => {
    const act = actions();
    for (const g of [chess({ note: "Mondays" }), chess({ closedOn: "2026-12-22" })]) expect(await setupClubRuntimes(act, now([g])).edit_student_group!.carryOut(EDIT, CTX)).toEqual(CHANGED);
    expect(act.changeStudentGroup).not.toHaveBeenCalled();
  });

  it("closes nothing when a child joined or left the Chess Club after the card was made, and says on the card how many it has now", async () => {
    const act = actions();
    const said = async (children: number) => {
      const done = await setupClubRuntimes(act, now([chess({ children })])).close_student_group!.carryOut(CLOSE, CTX);
      expect(done).toMatchObject({ ok: false, reason: "changed_since" });
      return (done as { words: string }).words;
    };
    expect(await said(3)).toBe("Chess Club has 3 children now, not 2, so Rahat hasn't closed it. Ask Rahat again to close it as it stands now.");
    expect(await said(1)).toBe("Chess Club has 1 child now, not 2, so Rahat hasn't closed it. Ask Rahat again to close it as it stands now.");
    expect(await said(0)).toBe("Chess Club has no children now, not 2, so Rahat hasn't closed it. Ask Rahat again to close it as it stands now.");
    expect(act.closeStudentGroup).not.toHaveBeenCalled();
    // Closed or renamed meanwhile, it is not told as a new number.
    const football = { ...CLOSE, kind: "team" as const, name: "Football", called: "Football team" };
    const team = (over: Partial<Group>) => now([chess({ kind: "team", name: "Football", children: 5, ...over })]);
    expect(await setupClubRuntimes(act, team({})).close_student_group!.carryOut(football, CTX)).toMatchObject({ words: expect.stringMatching(/^Football team has 5 children now, not 2,/) });
    expect(await setupClubRuntimes(act, team({ closedOn: "2026-12-22" })).close_student_group!.carryOut(football, CTX)).toEqual(CHANGED);
    expect(await setupClubRuntimes(act, team({ name: "Hockey" })).close_student_group!.carryOut(football, CTX)).toEqual(CHANGED);
  });

  it("closes the Chess Club only while the same teachers would be out of charge, under the same name and still open", async () => {
    const act = actions();
    for (const g of [chess({ inCharge: [] }), chess({ inCharge: [inCharge("Neha Kapoor")] }), chess({ name: "Chess" }), chess({ closedOn: "2026-12-22" })]) {
      expect(await setupClubRuntimes(act, now([g])).close_student_group!.carryOut(CLOSE, CTX)).toEqual(CHANGED);
    }
    expect(act.closeStudentGroup).not.toHaveBeenCalled();
    // Someone in charge twice, now and again later, is the one person the card named.
    const twice = now([chess({ inCharge: [inCharge("Sunita Teacher"), { ...inCharge("Sunita Teacher"), id: uid(302), from: "2027-01-05" }] })]);
    expect(await setupClubRuntimes(actions(), twice).close_student_group!.carryOut(CLOSE, CTX)).toMatchObject({ ok: true });
    const close = setupClubRuntimes(act, now()).close_student_group!;
    const done = await close.carryOut(CLOSE, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Closed Chess Club" });
    expect(await close.undo(undoOf(done), CTX)).toMatchObject({ ok: false });
  });

  it("opens the Drama Club again only while it is closed as the card found it", async () => {
    const act = actions();
    expect(await setupClubRuntimes(act, now([drama({ closedOn: null })])).reopen_student_group!.carryOut(REOPEN, CTX)).toEqual(CHANGED);
    expect(act.reopenStudentGroup).not.toHaveBeenCalled();
    expect(await setupClubRuntimes(act, now()).reopen_student_group!.carryOut(REOPEN, CTX)).toMatchObject({ ok: true, summary: "Opened Drama Club again" });
  });

  it("says why in the page's words when the page refuses", async () => {
    const act = actions({ addStudentGroup: vi.fn(async () => ({ ok: false as const, error: "Your school already has a club with that name." })) });
    expect(await setupClubRuntimes(act, now()).add_student_group!.carryOut({ schoolId: SCHOOL, kind: "club", name: "Chess Club", colour: null, note: null }, CTX)).toEqual({
      ok: false,
      reason: "refused",
      words: "Rahat couldn't do it: Your school already has a club with that name.",
    });
  });
});

describe("the card that gives the houses points", () => {
  it("reads each house's points, what they were for and the day", () => {
    expect(giveHousePointsChange.lines(POINTS)).toEqual(["Udaigiri +20", "What for: Inter-house quiz", "Day: 21 Dec 2026"]);
    const both = { ...POINTS, houses: [{ ...POINTS.houses[0]!, points: -5 }, POINTS.houses[1]!], reason: null };
    expect(giveHousePointsChange.lines(both)).toEqual(["Nilgiri −5 and Udaigiri +20", "Day: 21 Dec 2026"]);
  });

  it("lets Edit give points to a house Rahat left out, take some off with a minus, and give a house nothing", () => {
    const draft = draftFrom(giveHousePointsChange, POINTS);
    expect(draft).toEqual({ "houses.0.points": "", "houses.1.points": "20", reason: "Inter-house quiz", on: "2026-12-21" });
    const points = (d: Record<string, string>) => (editedVersion(giveHousePointsChange, POINTS, { ...draft, ...d }) as HousePoints | null)?.houses.map((h) => h.points);
    expect(points({ "houses.0.points": "-5" })).toEqual([-5, 20]);
    expect(points({ "houses.0.points": "10", "houses.1.points": "0" })).toEqual([10, null]);
    // No house left with any, a word, a part of a point or more than 1,000: Approve waits.
    for (const typed of ["", "twenty", "2.5", "1001"]) expect(points({ "houses.1.points": typed }), typed).toBeUndefined();
    expect(points({ on: "" })).toBeUndefined();
  });

  it("gives only the houses that earned some, with the card's own key so a second Approve gives nothing more", async () => {
    const act = actions();
    const done = await setupClubRuntimes(act, now()).give_house_points!.carryOut(POINTS, CTX);
    expect(done).toMatchObject({ ok: true, summary: "Gave Udaigiri +20 for 21 Dec 2026" });
    expect(act.giveHousePoints).toHaveBeenCalledWith("dev-school", { points: [{ house: UDAIGIRI, points: 20 }], key: CTX.cardId, reason: "Inter-house quiz", on: "2026-12-21" });
  });

  it("gives none once a house on the card was renamed or closed", async () => {
    const act = actions();
    for (const g of [house(UDAIGIRI, "Aravalli"), house(UDAIGIRI, "Udaigiri", { closedOn: "2026-12-22" })]) {
      expect(await setupClubRuntimes(act, now([house(NILGIRI, "Nilgiri"), g])).give_house_points!.carryOut(POINTS, CTX)).toEqual(CHANGED);
    }
    expect(act.giveHousePoints).not.toHaveBeenCalled();
    // A change to a house that gets none is no reason to refuse.
    expect(await setupClubRuntimes(act, now([house(UDAIGIRI, "Udaigiri")])).give_house_points!.carryOut(POINTS, CTX)).toMatchObject({ ok: true });
  });

  it("takes back by Undo what the card gave and still counts, and says so when the admin took it back already", async () => {
    const act = actions();
    const done = await setupClubRuntimes(act, now()).give_house_points!.carryOut(POINTS, CTX);
    const left = now(undefined, [uid(501), uid(502)]);
    expect(await setupClubRuntimes(act, left).give_house_points!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(left.counting).toHaveBeenCalledWith(CTX.db, SCHOOL, CTX.cardId);
    expect(vi.mocked(act.takeBackHousePoints).mock.calls).toEqual([["dev-school", uid(501)], ["dev-school", uid(502)]]);
    expect(giveHousePointsChange.undone).toBe("Taken back. These points no longer count: they stay under Points given, marked as taken back.");
    expect(await setupClubRuntimes(act, now(undefined, [])).give_house_points!.undo(undoOf(done), CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("reads for Undo only this card's points that still count, never another card's, another school's or one already taken back", async () => {
    const act = actions();
    const entry = (n: number, over: Record<string, unknown> = {}) => ({ id: uid(n), school_id: SCHOOL, request_key: CTX.cardId, taken_back_at: null, ...over });
    // This morning's quiz gave Udaigiri and Nilgiri points, and Shivalik's were taken back on the page since; yesterday's card gave some too.
    const rows = [
      entry(503),
      entry(501),
      entry(502, { taken_back_at: "2026-12-22T09:00:00Z" }),
      entry(504, { request_key: uid(899) }),
      entry(505, { school_id: uid(2) }),
    ];
    const db = createMockSupabase({ responses: { "house_points.select": tableRows(rows) } });
    const ctx = { ...CTX, db: db as never };
    expect(await REAL_SETUP_CLUB_NOW.counting(ctx.db, SCHOOL, CTX.cardId)).toEqual([uid(501), uid(503)]);
    const give = setupClubRuntimes(act, { ...now(), counting: REAL_SETUP_CLUB_NOW.counting }).give_house_points!;
    expect(await give.undo(undoOf(await give.carryOut(POINTS, ctx)), ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(vi.mocked(act.takeBackHousePoints).mock.calls.map(([, id]) => id)).toEqual([uid(501), uid(503)]);
  });
});
