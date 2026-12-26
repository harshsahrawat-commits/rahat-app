import { beforeEach, describe, expect, it, vi } from "vitest";
import { clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The actions of School set-up › Clubs, houses and teams with Supabase, the
 * admin gate and the events ledger mocked. The database's own rules (only the
 * admin writes, one running name of a kind, closing ends every place and
 * takes today) are proven in the RLS suite; here: the checks that come first,
 * what is written and where, the ledger, and how each refusal is worded.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { addStudentGroup, changeStudentGroup, closeStudentGroup, giveHousePoints, reopenStudentGroup, saveHouses, takeBackHousePoints } from "./setup-clubs";

const E = clubsCopy().errors;
const SCHOOL = "school-1";
const NOT_ADMIN = "Only your school's admin can change this.";
const TRY_AGAIN = "Couldn't save. Try again in a moment.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const UDAIGIRI = id(1);
const CHESS = id(2);
const FOOTBALL = id(3);

const rows: Record<string, { id: string; kind: string; name: string; closed_on: string | null }> = {
  [UDAIGIRI]: { id: UDAIGIRI, kind: "house", name: "Udaigiri", closed_on: null },
  [CHESS]: { id: CHESS, kind: "club", name: "Chess Club", closed_on: null },
  [FOOTBALL]: { id: FOOTBALL, kind: "team", name: "Football", closed_on: "2026-12-01" },
};

/** The one a read asks for by id, in this school only. */
function groupRead(chain: CallRecord[]) {
  const asked = (column: string) => chain.find((c) => c.method === "eq" && c.args[0] === column)?.args[1] as string | undefined;
  return { data: asked("school_id") === SCHOOL ? (rows[asked("id") ?? ""] ?? null) : null };
}

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "admin-user" },
    responses: { "student_groups.select": groupRead, "student_groups.update": { data: { id: "written" } }, ...responses },
  });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}

const callsOf = (supabase: ReturnType<typeof setup>, method: string) => supabase.callsFor("student_groups").filter((c) => c.method === method);

/** Every row an update may touch: the last two `eq` calls are the update's own. */
const updated = (supabase: ReturnType<typeof setup>) => ({
  set: callsOf(supabase, "update")[0]!.args[0],
  where: callsOf(supabase, "eq").slice(-2).map((c) => c.args),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date("2026-12-22T06:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("adding a house, a club or a team", () => {
  it("the admin adds the house Udaigiri, green, and the ledger keeps it", async () => {
    const supabase = setup({ "student_groups.insert": { data: { id: UDAIGIRI } } });
    expect(await addStudentGroup("sunrise", { kind: "house", name: " Udaigiri ", colour: "green", note: "" })).toEqual({ ok: true, id: UDAIGIRI });
    expect(callsOf(supabase, "insert")[0]!.args[0]).toEqual({ school_id: SCHOOL, kind: "house", name: "Udaigiri", colour: "green", note: null });
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: SCHOOL,
      actorId: "staff-admin",
      entityType: "student_group",
      entityId: UDAIGIRI,
      action: "student_group.added",
      payload: { kind: "house", name: "Udaigiri", colour: "green", note: null },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says what is wrong with the form before asking who is asking", async () => {
    setup();
    const club = { kind: "club", name: "Chess Club", colour: null, note: null };
    expect(await addStudentGroup("sunrise", { ...club, name: " " })).toEqual({ ok: false, error: E.nameMissing, field: "name" });
    expect(await addStudentGroup("sunrise", { ...club, name: "x".repeat(41) })).toEqual({ ok: false, error: E.nameTooLong, field: "name" });
    expect(await addStudentGroup("sunrise", { ...club, note: "x".repeat(201) })).toEqual({ ok: false, error: E.noteTooLong, field: "description" });
    expect(await addStudentGroup("sunrise", { ...club, colour: "blue" })).toEqual({ ok: false, error: E.colour, field: "value" });
    expect(await addStudentGroup("sunrise", { ...club, kind: "bus" })).toEqual({ ok: false, error: E.gone });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("a second running house called udaigiri is refused in words, beside the name", async () => {
    setup({ "student_groups.insert": { error: { code: "23505" } } });
    expect(await addStudentGroup("sunrise", { kind: "house", name: "udaigiri", colour: null, note: null })).toEqual({
      ok: false,
      error: "Your school already has a house with that name.",
      field: "name",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("anyone but the admin is refused, by the gate and again by the database", async () => {
    const supabase = setup({ "student_groups.insert": { error: { code: "42501" } } });
    expect(await addStudentGroup("sunrise", { kind: "club", name: "Chess Club", colour: null, note: null })).toEqual({ ok: false, error: NOT_ADMIN });
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    const before = supabase.calls.length;
    expect(await addStudentGroup("sunrise", { kind: "club", name: "Chess Club", colour: null, note: null })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess", colour: null, note: null })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await closeStudentGroup("sunrise", CHESS)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await reopenStudentGroup("sunrise", FOOTBALL)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toHaveLength(before);
  });
});

describe("changing one", () => {
  it("the admin renames the Chess Club and gives its day, in this school only", async () => {
    const supabase = setup();
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess and Go", colour: null, note: "Fridays, last period" })).toEqual({ ok: true, id: CHESS });
    expect(updated(supabase)).toEqual({
      set: { name: "Chess and Go", colour: null, note: "Fridays, last period" },
      where: [["school_id", SCHOOL], ["id", CHESS]],
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      entityId: CHESS,
      action: "student_group.changed",
      payload: { from: { name: "Chess Club" }, to: { name: "Chess and Go", colour: null, note: "Fridays, last period" } },
    });
  });

  it("a club never gets a house's colour, a taken name is refused, and a closed one is left alone", async () => {
    const supabase = setup();
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess", colour: "red", note: null })).toEqual({ ok: false, error: E.colour, field: "value" });
    expect(await changeStudentGroup("sunrise", FOOTBALL, { name: "Football", colour: null, note: null })).toEqual({ ok: false, error: E.closed });
    expect(callsOf(supabase, "update")).toHaveLength(0);
    setup({ "student_groups.update": { error: { code: "23505" } } });
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Drama", colour: null, note: null })).toEqual({
      ok: false,
      error: "Your school already has a club with that name.",
      field: "name",
    });
  });

  it("one that is not this school's is no longer there, and a read that failed says couldn't reach", async () => {
    setup();
    expect(await changeStudentGroup("sunrise", id(99), { name: "Chess", colour: null, note: null })).toEqual({ ok: false, error: E.gone });
    expect(await closeStudentGroup("sunrise", "nope")).toEqual({ ok: false, error: E.gone });
    setup({ "student_groups.select": { error: { message: "down" } } });
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess", colour: null, note: null })).toEqual({ ok: false, error: COULDNT_REACH });
    expect(await closeStudentGroup("sunrise", CHESS)).toEqual({ ok: false, error: COULDNT_REACH });
    setup({ "student_groups.update": { error: { code: "08006" } } });
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess", colour: null, note: null })).toEqual({ ok: false, error: TRY_AGAIN });
    setup({ "student_groups.update": { data: null } });
    expect(await changeStudentGroup("sunrise", CHESS, { name: "Chess", colour: null, note: null })).toEqual({ ok: false, error: E.gone });
    expect(await closeStudentGroup("sunrise", CHESS)).toEqual({ ok: false, error: E.gone });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("closing one and opening it again", () => {
  it("the admin closes the Chess Club today, in India's day, and opens Football again", async () => {
    // 1:00 AM on 23 December in India is still 22 December in UTC.
    vi.setSystemTime(new Date("2026-12-22T19:30:00Z"));
    const closing = setup();
    expect(await closeStudentGroup("sunrise", CHESS)).toEqual({ ok: true, id: CHESS });
    expect(updated(closing)).toEqual({ set: { closed_on: "2026-12-23" }, where: [["school_id", SCHOOL], ["id", CHESS]] });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ entityId: CHESS, action: "student_group.closed", payload: { name: "Chess Club" } });

    const opening = setup();
    expect(await reopenStudentGroup("sunrise", FOOTBALL)).toEqual({ ok: true, id: FOOTBALL });
    expect(updated(opening)).toEqual({ set: { closed_on: null }, where: [["school_id", SCHOOL], ["id", FOOTBALL]] });
    expect(mockRecordEvent.mock.calls[1]![1]).toMatchObject({ entityId: FOOTBALL, action: "student_group.opened", payload: { name: "Football" } });
  });

  it("Close pressed twice closes once, and so does Reopen", async () => {
    const supabase = setup();
    expect(await closeStudentGroup("sunrise", FOOTBALL)).toEqual({ ok: true, id: FOOTBALL });
    expect(await reopenStudentGroup("sunrise", CHESS)).toEqual({ ok: true, id: CHESS });
    expect(callsOf(supabase, "update")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("Football cannot open again while another team has its name", async () => {
    setup({ "student_groups.update": { error: { code: "23505" } } });
    expect(await reopenStudentGroup("sunrise", FOOTBALL)).toEqual({
      ok: false,
      error: "Your school already has a team with that name.",
      field: "name",
    });
  });
});

describe("giving a Section its houses", () => {
  const AARAV = id(11);
  const MEERA = id(12);
  const KABIR = id(13);
  const NILGIRI = id(4);
  const rpcOf = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.change_student_group_children").map((c) => c.args[0]);
  const save = { "rpc.change_student_group_children": { data: { joined: 2, left: 1 } } };

  it("saves Meera in Udaigiri, Kabir in Nilgiri and Aarav in none, all in one save, for this school", async () => {
    const supabase = setup({ ...save, "student_group_members.select": { data: [{ student_id: AARAV, group_id: UDAIGIRI }] } });
    const chosen = [
      { student: MEERA, house: UDAIGIRI },
      { student: KABIR, house: NILGIRI },
      { student: AARAV, house: null },
    ];
    expect(await saveHouses("sunrise", chosen)).toEqual({ ok: true, changed: 3 });
    expect(rpcOf(supabase)).toEqual([
      {
        p_school: SCHOOL,
        p_changes: [
          { group: UDAIGIRI, student: MEERA, joins: true },
          { group: NILGIRI, student: KABIR, joins: true },
          { group: UDAIGIRI, student: AARAV, joins: false },
        ],
      },
    ]);
    // Only the children who leave are looked up, and only their houses that have not ended: a club is never touched.
    const read = supabase.callsFor("student_group_members");
    expect(read.filter((c) => c.method === "in").map((c) => c.args)).toEqual([["student_id", [AARAV]]]);
    expect(read.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", SCHOOL], ["student_groups.kind", "house"]]);
    expect(read.filter((c) => c.method === "or").map((c) => c.args)).toEqual([["valid_to.is.null,valid_to.gte.2026-12-22"]]);
    // The page loads itself afresh; a redraw first would show the next Section for a moment.
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    // The database writes the ledger's line for each house itself.
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("asks nothing about places when nobody leaves, and saves nothing when a child who leaves has no house any more", async () => {
    const joins = setup(save);
    await saveHouses("sunrise", [{ student: MEERA, house: UDAIGIRI }]);
    expect(joins.callsFor("student_group_members")).toEqual([]);

    const gone = setup({ ...save, "student_group_members.select": { data: [] } });
    expect(await saveHouses("sunrise", [{ student: AARAV, house: null }])).toEqual({ ok: true, changed: 0 });
    expect(rpcOf(gone)).toEqual([]);
  });

  it("Aarav, set to none, who leaves Udaigiri on the 27th, is already in it again from the 31st and joins Nilgiri in April: one change for each house, and one child said to be changed", async () => {
    const places = [{ student_id: AARAV, group_id: UDAIGIRI }, { student_id: AARAV, group_id: UDAIGIRI }, { student_id: AARAV, group_id: NILGIRI }];
    const supabase = setup({ ...save, "student_group_members.select": { data: places } });
    expect(await saveHouses("sunrise", [{ student: AARAV, house: null }])).toEqual({ ok: true, changed: 1 });
    expect(rpcOf(supabase)).toEqual([
      {
        p_school: SCHOOL,
        p_changes: [
          { group: UDAIGIRI, student: AARAV, joins: false },
          { group: NILGIRI, student: AARAV, joins: false },
        ],
      },
    ]);
  });

  it("turns away an empty save, the same child twice, a made-up child or house, and more than 200 children", async () => {
    const supabase = setup(save);
    for (const bad of [
      [],
      null,
      [{ student: MEERA, house: UDAIGIRI }, { student: MEERA, house: NILGIRI }],
      [{ student: "meera", house: UDAIGIRI }],
      [{ student: MEERA, house: "udaigiri" }],
      [{ student: MEERA }],
      Array.from({ length: 201 }, (_, i) => ({ student: id(1000 + i), house: UDAIGIRI })),
    ]) {
      expect(await saveHouses("sunrise", bad as never)).toEqual({ ok: false, error: E.gone });
    }
    expect(rpcOf(supabase)).toEqual([]);
  });

  it("is the admin's alone", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveHouses("sunrise", [{ student: MEERA, house: UDAIGIRI }])).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("says why the database refused: a house closed meanwhile, a child who has left, someone no longer the admin", async () => {
    const one = [{ student: MEERA, house: UDAIGIRI }];
    const refused = async (error: Record<string, string>) => {
      setup({ "rpc.change_student_group_children": { error } });
      return saveHouses("sunrise", one);
    };
    expect(await refused({ code: "23514", hint: "student_group_closed" })).toEqual({ ok: false, error: "One of these houses is closed now. Reload the page." });
    expect(await refused({ code: "23514", hint: "student_group_gone" })).toEqual({ ok: false, error: E.gone });
    expect(await refused({ code: "23514", hint: "student_group_child_gone" })).toEqual({ ok: false, error: "One of these children has left the school. Reload the page." });
    expect(await refused({ code: "42501", hint: "student_group_not_yours" })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await refused({ code: "08006" })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("a failed read of the places saves nothing", async () => {
    const supabase = setup({ ...save, "student_group_members.select": { error: { message: "down" } } });
    expect(await saveHouses("sunrise", [{ student: AARAV, house: null }])).toEqual({ ok: false, error: COULDNT_REACH });
    expect(rpcOf(supabase)).toEqual([]);
  });
});

describe("the houses' points", () => {
  const NILGIRI = id(7);
  const quiz = { points: [{ house: UDAIGIRI, points: 20 }, { house: NILGIRI, points: -5 }], key: id(8), reason: "Inter-house quiz", on: "2026-12-21" };
  const answer = (error: object | null) => setup({ "rpc.give_house_points": { data: 2, error }, "rpc.take_back_house_points": { data: null, error } });

  it("saves the quiz in one go: 20 for Udaigiri and 5 off Nilgiri, on the day it was held, and every page of the school is read afresh", async () => {
    const supabase = answer(null);
    expect(await giveHousePoints("sunrise", quiz)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.give_house_points").map((c) => c.args)).toEqual([
      [{ p_school: SCHOOL, p_points: quiz.points, p_key: id(8), p_reason: "Inter-house quiz", p_on: "2026-12-21" }],
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("asks for at least one house, a whole number, a house and a day before it asks the database", async () => {
    const supabase = answer(null);
    const P = clubsCopy().points;
    expect(await giveHousePoints("sunrise", { ...quiz, points: [] })).toEqual({ ok: false, error: P.nothing });
    expect(await giveHousePoints("sunrise", null as never)).toEqual({ ok: false, error: P.nothing });
    expect(await giveHousePoints("sunrise", { ...quiz, points: [{ house: "udaigiri", points: 5 }] })).toEqual({ ok: false, error: E.gone });
    for (const points of [5.5, NaN, "5"]) expect(await giveHousePoints("sunrise", { ...quiz, points: [{ house: UDAIGIRI, points: points as number }] })).toEqual({ ok: false, error: P.wrong });
    expect(await giveHousePoints("sunrise", { ...quiz, on: "" })).toEqual({ ok: false, error: E.pointsDay, field: "from" });
    expect(await giveHousePoints("sunrise", { ...quiz, key: "" })).toEqual({ ok: false, error: TRY_AGAIN });
    expect(await takeBackHousePoints("sunrise", "not-an-entry")).toEqual({ ok: false, error: E.pointsGone });
    expect(supabase.callsFor("rpc.give_house_points")).toHaveLength(0);
    expect(supabase.callsFor("rpc.take_back_house_points")).toHaveLength(0);
  });

  it("takes back one entry", async () => {
    const supabase = answer(null);
    expect(await takeBackHousePoints("sunrise", id(9))).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.take_back_house_points").map((c) => c.args)).toEqual([[{ p_entry: id(9) }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("is the admin's alone, and asks the database nothing for anyone else", async () => {
    const supabase = answer(null);
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await giveHousePoints("sunrise", quiz)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await takeBackHousePoints("sunrise", id(9))).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.callsFor("rpc.give_house_points")).toHaveLength(0);
  });

  describe("points changed after a save whose answer was lost", () => {
    const changed = (kept: object) =>
      setup({ "rpc.give_house_points": { data: null, error: { code: "23514", message: "no", hint: "house_points_saved" } }, "house_points.select": kept });

    it("says the first save was kept and this one was not, names the house whose points are kept, so its box is emptied, and shows them in the list", async () => {
      const supabase = changed({ data: [{ group_id: UDAIGIRI }] });
      expect(await giveHousePoints("sunrise", quiz)).toEqual({ ok: false, error: E.pointsSaved, kept: [UDAIGIRI] });
      expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
      // This school's, of this very save, and those that still count.
      const asked = supabase.callsFor("house_points");
      expect(asked.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", SCHOOL], ["request_key", id(8)]]);
      expect(asked.filter((c) => c.method === "is").map((c) => c.args)).toEqual([["taken_back_at", null]]);
    });

    it("with everything the first save gave taken back since, says so and names no house, so the boxes stay as they are", async () => {
      changed({ data: [] });
      expect(await giveHousePoints("sunrise", quiz)).toEqual({ ok: false, error: E.pointsTakenBack, kept: [] });
    });

    it("when Rahat can't read what was kept, it says that it couldn't reach the school's records, and names nothing", async () => {
      changed({ error: { message: "down" } });
      expect(await giveHousePoints("sunrise", quiz)).toEqual({ ok: false, error: COULDNT_REACH });
    });
  });

  it("says why the database refused: a closed house, a day out of reach, a line too long, points taken back already, and anything else as something to try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = (hint: string) => ({ code: "23514", message: "no", hint });
    const said = async (error: object) => {
      answer(error);
      return giveHousePoints("sunrise", quiz);
    };
    expect(await said(refused("house_points_amount"))).toEqual({ ok: false, error: clubsCopy().points.wrong });
    expect(await said(refused("house_points_day"))).toEqual({ ok: false, error: E.pointsDay, field: "from" });
    expect(await said(refused("house_points_reason"))).toEqual({ ok: false, error: E.pointsReason, field: "description" });
    expect(await said(refused("student_group_closed"))).toEqual({ ok: false, error: E.houseClosed });
    expect(await said(refused("student_group_gone"))).toEqual({ ok: false, error: E.gone });
    expect(await said({ code: "42501", message: "no", hint: "student_group_not_yours" })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await said({ code: "XX000", message: "down" })).toEqual({ ok: false, error: TRY_AGAIN });
    answer(refused("house_points_gone"));
    expect(await takeBackHousePoints("sunrise", id(9))).toEqual({ ok: false, error: E.pointsGone });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
