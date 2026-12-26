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

import { addStudentGroup, changeStudentGroup, closeStudentGroup, reopenStudentGroup } from "./setup-clubs";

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
