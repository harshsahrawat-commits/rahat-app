import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CONFIRM_WORDS, GIVE_NOTICE_WORDS } from "@/lib/leaving/notice-words";

/**
 * "Give notice" and "Take back" on My details (docs/leaving-plan.md, Part 1),
 * as server actions with Supabase and "who is asking" mocked: the last day
 * and the note checked before anything is sent, one key a press, the
 * database's refusals in words, and My details refreshed. What
 * give_leaving_notice() keeps, and who may take a notice back, is the
 * database's (migration 20261130120000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath, mockUpdateStaffMember } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockUpdateStaffMember: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("./setup-staff", () => ({ updateStaffMember: mockUpdateStaffMember }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-11-02" }));

import { confirmLeavingNotice, giveLeavingNotice, takeBackLeavingNotice } from "./leaving-notice";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const KEY = id(9);
const w = GIVE_NOTICE_WORDS.errors;

function setup(responses: MockResponses = {}, role = "teacher") {
  const supabase = createMockSupabase({ user: { id: id(3) }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "greenfield", staffId: id(7), role, fullName: "Mrs Gupta", codes: [] },
  });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("check 1: Mrs Gupta gives notice on Monday 2 November for a last day of Thursday 31 December", () => {
  it("sends her last day, her tidied note and the press's key as her, and refreshes My details", async () => {
    const db = setup({ "rpc.give_leaving_notice": { data: id(5), error: null } });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "  Moving to   Jaipur. ", key: KEY })).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.give_leaving_notice", { p_school: SCHOOL, p_last_day: "2026-12-31", p_note: "Moving to Jaipur.", p_key: KEY }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/greenfield/me");
  });
});

describe("giving notice", () => {
  it("sends no note when the box is empty", async () => {
    const db = setup({ "rpc.give_leaving_notice": { data: id(5), error: null } });
    await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "   ", key: KEY });
    expect(rpcs(db)[0][1]).toMatchObject({ p_note: null });
  });

  it("asks for a real day from today on, a note of at most 500 characters and a key, before anything is sent", async () => {
    const db = setup();
    expect(await giveLeavingNotice("greenfield", { lastDay: "31/12/2026", note: "", key: KEY })).toEqual({ ok: false, error: w.day });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-11-01", note: "", key: KEY })).toEqual({ ok: false, error: w.day });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "x".repeat(501), key: KEY })).toEqual({ ok: false, error: w.note });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "", key: "not-a-key" })).toEqual({ ok: false, error: w.tryAgain });
    expect(rpcs(db)).toEqual([]);
  });

  it("keeps a last day today, and one far ahead: a notice is never turned away for its day", async () => {
    const db = setup({ "rpc.give_leaving_notice": { data: id(5), error: null } });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-11-02", note: "", key: KEY })).toEqual({ ok: true });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2027-11-02", note: "", key: id(10) })).toEqual({ ok: true });
    expect(rpcs(db)).toHaveLength(2);
  });

  it("puts the database's refusals into words", async () => {
    const cases: [string, string][] = [
      ["leaving_notice_day", w.day],
      ["leaving_notice_note", w.note],
      ["leaving_notice_day_saved", w.daySaved],
      ["leaving_notice_open", w.open],
      ["leaving_notice_not_staff", w.notStaff],
    ];
    for (const [hint, error] of cases) {
      setup({ "rpc.give_leaving_notice": { data: null, error: { code: "23514", hint } } });
      expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "", key: KEY })).toEqual({ ok: false, error });
    }
    setup({ "rpc.give_leaving_notice": { data: null, error: { code: "XX000", message: "boom" } } });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "", key: KEY })).toEqual({ ok: false, error: w.tryAgain });
  });

  it("asks someone signed out to sign in", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await giveLeavingNotice("greenfield", { lastDay: "2026-12-31", note: "", key: KEY })).toEqual({ ok: false, error: w.signIn });
  });
});

describe("taking a notice back", () => {
  it("takes back her own notice as her and refreshes My details", async () => {
    const db = setup({ "rpc.take_back_leaving_notice": { data: null, error: null } });
    expect(await takeBackLeavingNotice("greenfield", id(5))).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.take_back_leaving_notice", { p_notice: id(5) }]]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/greenfield/me");
  });

  it("says so once the admin has saved the day", async () => {
    setup({ "rpc.take_back_leaving_notice": { data: null, error: { code: "23514", hint: "leaving_notice_settled" } } });
    expect(await takeBackLeavingNotice("greenfield", id(5))).toEqual({ ok: false, error: w.settled });
  });

  it("refuses an address that is not a notice", async () => {
    const db = setup();
    expect(await takeBackLeavingNotice("greenfield", "nope")).toEqual({ ok: false, error: w.tryAgain });
    expect(rpcs(db)).toEqual([]);
  });
});

describe("check 1, and the admin confirms it: Confirm saves the last day of Mrs Gupta's notice as it stands now", () => {
  const GUPTA = id(7);
  const NOTICE = id(5);
  const rest = { name: "Mrs Gupta", kindId: id(11), designationId: null, joinedOn: "2020-06-01" };

  it("reads her open notice again and saves its last day, Thursday 31 December, through the admin's own Save", async () => {
    const db = setup({ "staff_leaving_notices.select": { data: [{ id: NOTICE, last_day: "2026-12-31" }], error: null } }, "admin");
    mockUpdateStaffMember.mockResolvedValue({ ok: true, id: GUPTA, backWords: null });
    expect(await confirmLeavingNotice("greenfield", GUPTA, NOTICE, rest)).toEqual({ ok: true, id: GUPTA, backWords: null, lastDay: "2026-12-31" });
    expect(mockUpdateStaffMember).toHaveBeenCalledWith("greenfield", GUPTA, { ...rest, leftOn: "2026-12-31" });
    const read = db.callsFor("staff_leaving_notices");
    expect(read).toContainEqual(expect.objectContaining({ method: "is", args: ["taken_back_at", null] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "is", args: ["settled_at", null] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["staff_id", GUPTA] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", NOTICE] }));
    expect(read).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("saves nothing once Mrs Gupta has taken the notice back, and says the page was out of date", async () => {
    setup({ "staff_leaving_notices.select": { data: [], error: null } }, "admin");
    expect(await confirmLeavingNotice("greenfield", GUPTA, NOTICE, rest)).toEqual({ ok: false, error: CONFIRM_WORDS.gone });
    expect(mockUpdateStaffMember).not.toHaveBeenCalled();
  });

  it("only the admin confirms a notice", async () => {
    setup({ "staff_leaving_notices.select": { data: [{ id: NOTICE, last_day: "2026-12-31" }], error: null } }, "principal");
    expect(await confirmLeavingNotice("greenfield", GUPTA, NOTICE, rest)).toEqual({ ok: false, error: CONFIRM_WORDS.notAdmin });
    expect(mockUpdateStaffMember).not.toHaveBeenCalled();
  });

  it("a failed read saves nothing and asks to try again", async () => {
    setup({ "staff_leaving_notices.select": { data: null, error: { code: "42501", message: "denied" } } }, "admin");
    expect(await confirmLeavingNotice("greenfield", GUPTA, NOTICE, rest)).toEqual({ ok: false, error: w.tryAgain });
    expect(mockUpdateStaffMember).not.toHaveBeenCalled();
  });
});
