import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The draws' actions (docs/admissions.md, step 19), with the staff check, the
 * database and the email mocked: who may, what is checked first, what is
 * sent, one notice per family address, and the database's refusals in words.
 * The database's own rules are proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockSendDrawNotice } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSendDrawNotice: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/email/draw-notice", () => ({ sendDrawNotice: mockSendDrawNotice }));

import { drawOnScreen, recordDraw, scheduleDraws } from "./entry-draws";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SCHEME = id(2);
const NURSERY = id(3);
const DRAW = id(4);
const [TARA, TARUN, CHEN, DEV] = [id(11), id(12), id(13), id(14)];
const SOON = "2099-01-21";

function as(kind: "office" | "teacher" | "admin", responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  const role = kind === "admin" ? "admin" : kind;
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, codes: defaultKind(kind === "admin" ? "admin" : kind)?.codes ?? [] },
  });
  return supabase;
}
const sent = (supabase: ReturnType<typeof createMockSupabase>, fn: string) => supabase.callsFor(`rpc.${fn}`)[0]?.args[0];

/** A tie at 70 in the general seats: twins Tara and Tarun (one family), Chen, and Dev with no sign-in email. */
const scheduled: MockResponses = {
  "rpc.schedule_entry_draws": { data: [DRAW] },
  "entry_schemes.select": { data: { session_id: id(5), academic_sessions: { name: "2099-00" } } },
  "class_levels.select": { data: { name: "Nursery" } },
  "schools.select": { data: { name: "Sunrise School" } },
  "entry_draws.select": { data: [{ id: DRAW, seat_group: "general", kind: "tie", points: 70, held_at: "2099-01-21T04:30:00.000Z", place: "the school hall" }] },
  "rpc.entry_draw_members": {
    data: [
      { application_id: TARA, unit: "t" },
      { application_id: TARUN, unit: "t" },
      { application_id: CHEN, unit: CHEN },
      { application_id: DEV, unit: DEV },
    ],
  },
  "admission_applications.select": {
    data: [
      { id: TARA, reference: "ADM-1", first_name: "Tara", last_name: "Sharma" },
      { id: TARUN, reference: "ADM-2", first_name: "Tarun", last_name: "Sharma" },
      { id: CHEN, reference: "ADM-3", first_name: "Chen", last_name: null },
      { id: DEV, reference: "ADM-4", first_name: "Dev", last_name: "Rao" },
    ],
  },
  "admission_application_people.select": {
    data: [
      { application_id: TARA, full_name: "Neha Sharma", email: "Neha@Example.test", for_sign_in: true },
      { application_id: TARUN, full_name: "Neha Sharma", email: "neha@example.test", for_sign_in: true },
      { application_id: CHEN, full_name: "Li Chen", email: "li@example.test", for_sign_in: true },
    ],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSendDrawNotice.mockResolvedValue({ ok: true });
});

describe("who schedules and records the draws", () => {
  it("whoever admits children; not the admin, who only sees, and not a teacher", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind);
      expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "the school hall"), kind).toEqual({
        ok: false,
        error: "Only the staff who admit children schedule and record draws.",
      });
      expect(await recordDraw("sunrise", DRAW, [TARA], "2026-01-21", "10:00", "Office cupboard", "", ""), kind).toEqual({
        ok: false,
        error: "Only the staff who admit children schedule and record draws.",
      });
      expect(supabase.calls).toHaveLength(0);
    }
  });
});

describe("scheduling", () => {
  it("checks the time and place before asking anyone", async () => {
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, "2020-01-21", "10:00", "the hall")).toEqual({ ok: false, error: "Choose a date and time to come." });
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "", "the hall")).toEqual({ ok: false, error: "Choose a date and time to come." });
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "   ")).toEqual({ ok: false, error: "Say where the draw is held." });
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "x".repeat(121))).toEqual({ ok: false, error: "Say where the draw is held." });
    expect((await scheduleDraws("sunrise", "not-an-id", NURSERY, SOON, "10:00", "the hall")).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("sends the moment in India and the tidied place, then emails each family once, twins together", async () => {
    const supabase = as("office", scheduled);
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "  the   school hall ")).toEqual({ ok: true, sent: 2, failed: 1 });
    expect(sent(supabase, "schedule_entry_draws")).toEqual({
      p_scheme_id: SCHEME,
      p_class_level_id: NURSERY,
      p_at: "2099-01-21T04:30:00.000Z",
      p_place: "the school hall",
      p_method: "physical",
    });
    expect(mockSendDrawNotice).toHaveBeenCalledTimes(2);
    expect(mockSendDrawNotice).toHaveBeenCalledWith({
      to: "neha@example.test",
      parentName: "Neha Sharma",
      children: [
        { name: "Tara Sharma", reference: "ADM-1" },
        { name: "Tarun Sharma", reference: "ADM-2" },
      ],
      school: "Sunrise School",
      className: "Nursery",
      sessionName: "2099-00",
      seats: "the general seats",
      kind: "tie",
      points: 70,
      at: "2099-01-21T04:30:00.000Z",
      place: "the school hall",
    });
    expect(mockSendDrawNotice).toHaveBeenCalledWith(expect.objectContaining({ to: "li@example.test", children: [{ name: "Chen", reference: "ADM-3" }] }));
    // Dev's family has no sign-in email: counted as not emailed, so the office tells them another way.
    expect(sent(supabase, "note_entry_draw_notice")).toEqual({ p_draw_id: DRAW, p_sent: 2, p_failed: 1 });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("counts an email that didn't go, and keeps the draws scheduled when the notice can't be read", async () => {
    mockSendDrawNotice.mockResolvedValueOnce({ ok: false, error: "provider" });
    const supabase = as("office", scheduled);
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "the school hall")).toEqual({ ok: true, sent: 1, failed: 2 });
    expect(sent(supabase, "note_entry_draw_notice")).toEqual({ p_draw_id: DRAW, p_sent: 1, p_failed: 2 });

    as("office", { ...scheduled, "schools.select": { error: { code: "08006" } } });
    expect(await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "the school hall")).toEqual({ ok: true, sent: 0, failed: 1 });
  });
});

describe("recording", () => {
  it("sends the order, the moment held in India, the video and who was present; a reason only when given", async () => {
    const supabase = as("office");
    expect(await recordDraw("sunrise", DRAW, [CHEN, TARA, DEV], "2026-01-21", "10:30", " Office cupboard,  DVD 1 ", "Mrs Rao, Mr Sen", "")).toEqual({ ok: true });
    expect(sent(supabase, "record_entry_draw")).toEqual({
      p_draw_id: DRAW,
      p_order: [CHEN, TARA, DEV],
      p_held_at: "2026-01-21T05:00:00.000Z",
      p_video: "Office cupboard, DVD 1",
      p_present: "Mrs Rao, Mr Sen",
      p_reason: undefined,
    });
  });

  it("checks the order and the video before asking anyone", async () => {
    expect(await recordDraw("sunrise", DRAW, [], "2026-01-21", "10:30", "DVD", "", "")).toEqual({
      ok: false,
      error: "Draw every slip, each once, before saving. Reload the page if the children in the draw have changed.",
    });
    expect((await recordDraw("sunrise", DRAW, ["not-an-id"], "2026-01-21", "10:30", "DVD", "", "")).ok).toBe(false);
    expect(await recordDraw("sunrise", DRAW, [TARA], "2026-01-21", "10:30", "  ", "", "")).toEqual({ ok: false, error: "Say where the video is kept." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});

describe("the database's refusals, in words", () => {
  it.each([
    ["schedule_entry_draws", "entry_list_published", "This list is published and fixed. Reload the page."],
    ["schedule_entry_draws", "entry_list_unchecked", "Some claims in this Class are still to check. Settle them in Checking claims first."],
    ["schedule_entry_draws", "entry_draw_none", "The list needs no draw now. Reload the page."],
    ["schedule_entry_draws", "entry_draw_when", "Choose a date and time to come."],
    ["record_entry_draw", "entry_draw_early", "A draw is recorded on or after its day, once it has been held."],
    ["record_entry_draw", "entry_draw_order", "Draw every slip, each once, before saving. Reload the page if the children in the draw have changed."],
    ["record_entry_draw", "entry_draw_reason", "Say why the draw is recorded again."],
    ["record_entry_draw", "entry_draw_unknown", "This draw is no longer here. Reload the page."],
  ])("%s: %s", async (fn, hint, words) => {
    as("office", { [`rpc.${fn}`]: { error: { code: "23514", hint } } });
    const result =
      fn === "schedule_entry_draws"
        ? await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "the school hall")
        : await recordDraw("sunrise", DRAW, [TARA], "2026-01-21", "10:30", "DVD", "", "");
    expect(result).toEqual({ ok: false, error: words });
    expect(mockSendDrawNotice).not.toHaveBeenCalled();
  });

  it("an unexpected failure says to try again", async () => {
    as("office", { "rpc.record_entry_draw": { error: { code: "08006" } } });
    expect(await recordDraw("sunrise", DRAW, [TARA], "2026-01-21", "10:30", "DVD", "", "")).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});

describe("on screen (step 20)", () => {
  it("schedules on screen, and the families' email says so", async () => {
    const supabase = as("office", {
      ...scheduled,
      "entry_draws.select": { data: [{ id: DRAW, seat_group: "general", kind: "tie", points: 70, held_at: "2099-01-21T04:30:00.000Z", place: "the school hall", method: "on_screen" }] },
    });
    expect((await scheduleDraws("sunrise", SCHEME, NURSERY, SOON, "10:00", "the school hall", "on_screen")).ok).toBe(true);
    expect(sent(supabase, "schedule_entry_draws")).toMatchObject({ p_method: "on_screen" });
    expect(mockSendDrawNotice).toHaveBeenCalledWith(expect.objectContaining({ method: "on_screen" }));
  });

  it("draws with the parents' number, tidied, and saves where the video is", async () => {
    const supabase = as("office", { "rpc.draw_entry_on_screen": { data: id(77) } });
    expect(await drawOnScreen("sunrise", DRAW, " 470 291 ", " Office cupboard,  DVD 1 ", "Mrs Rao", "")).toEqual({ ok: true, resultId: id(77) });
    expect(sent(supabase, "draw_entry_on_screen")).toEqual({ p_draw_id: DRAW, p_number: "470291", p_video: "Office cupboard, DVD 1", p_present: "Mrs Rao" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("checks the number and the video before asking, and puts refusals in words", async () => {
    as("office", {});
    mockStaffForAction.mockClear();
    expect(await drawOnScreen("sunrise", DRAW, "12345", "DVD", "", "")).toEqual({ ok: false, error: "Type the number the parents made: six to twelve digits." });
    expect(await drawOnScreen("sunrise", DRAW, "470291", " ", "", "")).toEqual({ ok: false, error: "Say where the video is kept." });
    expect((await drawOnScreen("sunrise", "not-an-id", "470291", "DVD", "", "")).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
    as("office", { "rpc.draw_entry_on_screen": { error: { code: "23514", hint: "entry_draw_method" } } });
    expect((await drawOnScreen("sunrise", DRAW, "470291", "DVD", "", "")).ok).toBe(false);
    for (const kind of ["admin", "teacher"] as const) {
      as(kind, {});
      expect((await drawOnScreen("sunrise", DRAW, "470291", "DVD", "", "")).ok, kind).toBe(false);
    }
  });
});

