import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The actions of School set-up › Club choices with Supabase, the admin gate
 * and the events ledger mocked. The database's own rules (only the admin
 * writes, a club that runs, Classes of its own school) are proven in the RLS
 * suite; here: the checks that come first, what is sent, the ledger, and how
 * each refusal is worded.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { askClubChoices, drawClubRound, moveClubRound, placeClubChildren, saveClubDetails, stopClubRound } from "./setup-club-choices";

const E = clubsCopy().errors;
const NOT_ADMIN = "Only your school's admin can change this.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ROBOTICS = id(1);
const [VI, VII] = [id(6), id(7)];
const typed = (more: object = {}) => ({ about: "Build small robots", learns: "Motors and code", places: "30", everyClass: false, classes: [VI, VII], ...more });

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: "school-1", slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}
const sent = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.save_club_details").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("writing what a club is", () => {
  it("the admin writes Robotics: two lines, 30 places, Class VI and Class VII, and the ledger keeps it", async () => {
    const supabase = setup();
    expect(await saveClubDetails("sunrise", ROBOTICS, typed())).toEqual({ ok: true, id: ROBOTICS });
    expect(sent(supabase)).toEqual([{ p_club: ROBOTICS, p_about: "Build small robots", p_learns: "Motors and code", p_places: 30, p_classes: [VI, VII] }]);
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: "school-1",
      actorId: "staff-admin",
      entityType: "student_group",
      entityId: ROBOTICS,
      action: "student_group.described",
      payload: { about: "Build small robots", learns: "Motors and code", places: 30, classes: [VI, VII] },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("every Class and no limit are sent as the database reads them: no Class and no number", async () => {
    const supabase = setup();
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ everyClass: true, places: "" }))).toEqual({ ok: true, id: ROBOTICS });
    expect(sent(supabase)[0]).toMatchObject({ p_places: null, p_classes: [] });
  });

  it("says what is wrong beside its box, before anything is sent", async () => {
    const supabase = setup();
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ about: "x".repeat(301) }))).toEqual({ ok: false, error: E.line, field: "about" });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ learns: "x".repeat(301) }))).toEqual({ ok: false, error: E.line, field: "learns" });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ places: "0" }))).toEqual({ ok: false, error: E.places, field: "places" });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ classes: [] }))).toEqual({ ok: false, error: E.noClass, field: "classes" });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed({ classes: ["6"] }))).toEqual({ ok: false, error: E.detailsBad });
    expect(await saveClubDetails("sunrise", "robotics", typed())).toEqual({ ok: false, error: E.gone });
    expect(sent(supabase)).toEqual([]);
  });

  it("each refusal of the database is said in words, and nothing goes on the ledger", async () => {
    for (const [error, words] of [
      [{ code: "23514", hint: "club_details_bad" }, E.detailsBad],
      [{ code: "23514", hint: "student_group_gone" }, E.closed],
      [{ code: "23514", hint: "club_about_missing" }, E.linesKept],
      [{ code: "42501", hint: "student_group_not_yours" }, NOT_ADMIN],
      [{ code: "08006" }, "Couldn't save. Try again in a moment."],
    ] as const) {
      setup({ "rpc.save_club_details": { error } });
      expect(await saveClubDetails("sunrise", ROBOTICS, typed()), words).toEqual({ ok: false, error: words });
    }
    // A school that says Grade reads its own word.
    setup({ "rpc.save_club_details": { error: { code: "23514", hint: "club_details_bad" } }, "school_settings.select": { data: [{ key: "term_for_class", value: "Grade" }] } });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed())).toEqual({ ok: false, error: "One of these Grades is no longer there. Reload the page." });
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await saveClubDetails("sunrise", ROBOTICS, typed())).toEqual({ ok: false, error: NOT_ADMIN });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("asking the families to choose", () => {
  const MUSIC = id(2);
  const ROUND = id(50);
  const asked = (supabase: ReturnType<typeof setup>, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T06:00:00Z"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the admin asks about Robotics and Music until 5 January 2027, once each, and the ledger keeps it", async () => {
    const supabase = setup({ "rpc.ask_club_choices": { data: ROUND } });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS, MUSIC, ROBOTICS], lastDay: "2027-01-05" })).toEqual({ ok: true, id: ROUND });
    // Nothing picked for the places is the fair draw, without taking turns.
    expect(asked(supabase, "ask_club_choices")).toEqual([{ p_school: "school-1", p_clubs: [ROBOTICS, MUSIC], p_last_day: "2027-01-05", p_places_by: "draw", p_take_turns: false }]);
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: "school-1",
      actorId: "staff-admin",
      entityType: "club_choice_round",
      entityId: ROUND,
      action: "club_choices.asked",
      payload: { clubs: [ROBOTICS, MUSIC], lastDay: "2027-01-05", placesBy: "draw", takeTurns: false },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("the way of giving places the admin picks goes with it, and only a draw takes turns", async () => {
    const supabase = setup({ "rpc.ask_club_choices": { data: ROUND } });
    for (const placesBy of ["draw", "first_come", "school"]) await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2027-01-05", placesBy, takeTurns: true });
    expect(asked(supabase, "ask_club_choices").map((a) => [(a as { p_places_by: string }).p_places_by, (a as { p_take_turns: boolean }).p_take_turns])).toEqual([["draw", true], ["first_come", false], ["school", false]]);
    expect(mockRecordEvent.mock.calls.map((c) => [c[1].payload.placesBy, c[1].payload.takeTurns])).toEqual([["draw", true], ["first_come", false], ["school", false]]);
  });

  it("says what is wrong beside its box, before anything is sent: no club ticked, no day, a day that is past, or a way of giving places Rahat doesn't have", async () => {
    const supabase = setup();
    expect(await askClubChoices("sunrise", { clubs: [], lastDay: "2027-01-05" })).toEqual({ ok: false, error: E.noClub, field: "clubs" });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "" })).toEqual({ ok: false, error: E.lastDay, field: "lastDay" });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2026-12-21" })).toEqual({ ok: false, error: E.lastDay, field: "lastDay" });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2027-01-05", placesBy: "marks" })).toEqual({ ok: false, error: E.placesBy, field: "placesBy" });
    expect(await moveClubRound("sunrise", ROUND, "2026-12-21")).toEqual({ ok: false, error: E.lastDay, field: "lastDay" });
    expect(supabase.calls).toEqual([]);
  });

  it("today can be the last day, for asking and for moving it", async () => {
    setup({ "rpc.ask_club_choices": { data: ROUND } });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2026-12-22" })).toEqual({ ok: true, id: ROUND });
    expect(await moveClubRound("sunrise", ROUND, "2026-12-22")).toEqual({ ok: true, id: ROUND });
  });

  it("another last day is sent for the same round, and stopping sends the round alone; the ledger keeps both", async () => {
    const supabase = setup();
    expect(await moveClubRound("sunrise", ROUND, "2027-01-09")).toEqual({ ok: true, id: ROUND });
    expect(asked(supabase, "move_club_round")).toEqual([{ p_round: ROUND, p_last_day: "2027-01-09" }]);
    expect(await stopClubRound("sunrise", ROUND)).toEqual({ ok: true, id: ROUND });
    expect(asked(supabase, "stop_club_round")).toEqual([{ p_round: ROUND }]);
    expect(mockRecordEvent.mock.calls.map((c) => [c[1].action, c[1].entityId, c[1].payload])).toEqual([
      ["club_choices.moved", ROUND, { lastDay: "2027-01-09" }],
      ["club_choices.stopped", ROUND, {}],
    ]);
  });

  it("words each refusal of the database, and keeps nothing in the ledger", async () => {
    const refused = async (hint: string, code = "23514") => {
      const error = { code, hint, message: "refused" };
      setup({ "rpc.ask_club_choices": { error }, "rpc.move_club_round": { error }, "rpc.stop_club_round": { error } });
      const said = await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2027-01-05" });
      const moved = await moveClubRound("sunrise", ROUND, "2027-01-05");
      const stopped = await stopClubRound("sunrise", ROUND);
      return [said, moved, stopped].map((r) => (r.ok ? null : r.error));
    };
    expect((await refused("club_round_running"))[0]).toBe(E.roundRunning);
    expect((await refused("club_round_clubs"))[0]).toBe(E.roundClubs);
    expect((await refused("club_about_missing"))[0]).toBe(E.linesMissing);
    expect(await refused("club_round_day")).toEqual([E.lastDay, E.lastDay, "Couldn't save. Try again in a moment."]);
    expect((await refused("club_round_over")).slice(1)).toEqual([E.roundOver, E.roundOver]);
    expect((await refused("club_round_drawn"))[1]).toBe(E.roundDrawn);
    expect(await refused("student_group_not_yours", "42501")).toEqual([NOT_ADMIN, NOT_ADMIN, NOT_ADMIN]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("someone who is not the admin sends nothing", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await askClubChoices("sunrise", { clubs: [ROBOTICS], lastDay: "2027-01-05" })).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await moveClubRound("sunrise", ROUND, "2027-01-05")).toEqual({ ok: false, error: NOT_ADMIN });
    expect(await stopClubRound("sunrise", ROUND)).toEqual({ ok: false, error: NOT_ADMIN });
  });

  it("an address that names no round or no club is refused before the database is asked", async () => {
    const supabase = setup();
    expect(await moveClubRound("sunrise", "nope", "2027-01-05")).toEqual({ ok: false, error: E.gone });
    expect(await stopClubRound("sunrise", "nope")).toEqual({ ok: false, error: E.gone });
    expect(await askClubChoices("sunrise", { clubs: ["nope"], lastDay: "2027-01-05" })).toEqual({ ok: false, error: E.roundClubs });
    expect(supabase.calls).toEqual([]);
  });
});

describe("making the draw", () => {
  const ROUND = id(9);

  it("the admin makes it for this round, and the ledger keeps it once, also when the button is pressed twice", async () => {
    const supabase = setup({ "rpc.draw_club_round": { data: true } });
    expect(await drawClubRound("sunrise", ROUND)).toEqual({ ok: true, id: ROUND });
    expect(supabase.callsFor("rpc.draw_club_round").map((c) => c.args[0])).toEqual([{ p_round: ROUND }]);
    setup({ "rpc.draw_club_round": { data: false } });
    expect(await drawClubRound("sunrise", ROUND)).toEqual({ ok: true, id: ROUND });
    expect(mockRecordEvent.mock.calls.map((c) => [c[1].action, c[1].entityId, c[1].payload])).toEqual([["club_choices.drawn", ROUND, {}]]);
    expect(mockRevalidatePath.mock.calls).toEqual([["/[school]", "layout"], ["/[school]", "layout"]]);
  });

  it("words each refusal of the database, and keeps nothing in the ledger", async () => {
    for (const [hint, words, code] of [
      ["club_round_early", E.roundEarly, "23514"],
      ["club_round_over", E.roundOver, "23514"],
      ["student_group_not_yours", NOT_ADMIN, "42501"],
    ] as const) {
      setup({ "rpc.draw_club_round": { error: { code, hint, message: "refused" } } });
      expect(await drawClubRound("sunrise", ROUND), hint).toEqual({ ok: false, error: words });
    }
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("an address that names no round, or someone who is not the admin, draws nothing", async () => {
    const supabase = setup();
    expect(await drawClubRound("sunrise", "nope")).toEqual({ ok: false, error: E.gone });
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await drawClubRound("sunrise", ROUND)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toEqual([]);
  });
});

describe("giving the places", () => {
  const ROUND = id(9);
  const LAST_DAY = "2027-01-05";
  const [AARAV, MEERA] = [id(21), id(22)];
  const PLACES = [{ student: AARAV, club: ROBOTICS }, { student: MEERA, club: null }];

  const ASKED = { "club_choice_rounds.select": { data: { last_day: LAST_DAY } } };

  it("Aarav gets Robotics and Meera none, in one save, and the ledger keeps how many", async () => {
    const supabase = setup(ASKED);
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES)).toEqual({ ok: true, id: ROUND });
    expect(supabase.callsFor("rpc.place_club_children").map((c) => c.args[0])).toEqual([{ p_round: ROUND, p_places: PLACES }]);
    expect(mockRecordEvent.mock.calls[0]![1]).toEqual({
      schoolId: "school-1",
      actorId: "staff-admin",
      entityType: "club_choice_round",
      entityId: ROUND,
      action: "club_choices.placed",
      payload: { children: 2, placed: 1 },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("a list left open while families were given two more days is refused, since Pooja may have changed Aarav's choices on them", async () => {
    const supabase = setup({ "club_choice_rounds.select": { data: { last_day: "2027-01-07" } } });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES)).toEqual({ ok: false, error: E.placesOld });
    expect(supabase.callsFor("club_choice_rounds").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", "school-1"], ["id", ROUND]]);
    expect(supabase.callsFor("rpc.place_club_children")).toEqual([]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("when Rahat can't read the last day, or the choice is not there, nothing is given", async () => {
    setup({ "club_choice_rounds.select": { error: { message: "down" } } });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES)).toMatchObject({ ok: false });
    const supabase = setup({ "club_choice_rounds.select": { data: null } });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES)).toEqual({ ok: false, error: E.roundOver });
    expect(supabase.callsFor("rpc.place_club_children")).toEqual([]);
  });

  it("words each refusal of the database, and keeps nothing in the ledger", async () => {
    for (const [hint, words, code] of [
      ["club_round_early", E.roundEarly, "23514"],
      ["club_round_over", E.roundOver, "23514"],
      ["club_round_undrawn", E.roundUndrawn, "23514"],
      ["club_places_bad", E.placesBad, "23514"],
      ["student_group_closed", E.roundClubs, "23514"],
      ["student_group_child_gone", E.childLeft, "23514"],
      ["student_group_not_yours", NOT_ADMIN, "42501"],
    ] as const) {
      setup({ ...ASKED, "rpc.place_club_children": { error: { code, hint, message: "refused" } } });
      expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES), hint).toEqual({ ok: false, error: words });
    }
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("a list that names no child or no club is refused before the database is asked, and so is someone who is not the admin", async () => {
    const supabase = setup();
    expect(await placeClubChildren("sunrise", "nope", LAST_DAY, PLACES)).toEqual({ ok: false, error: E.gone });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, [{ student: "nope", club: null }])).toEqual({ ok: false, error: E.roundClubs });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, [{ student: AARAV, club: "nope" }])).toEqual({ ok: false, error: E.roundClubs });
    mockGateAdmin.mockResolvedValue({ ok: false, error: NOT_ADMIN });
    expect(await placeClubChildren("sunrise", ROUND, LAST_DAY, PLACES)).toEqual({ ok: false, error: NOT_ADMIN });
    expect(supabase.calls).toEqual([]);
  });
});
