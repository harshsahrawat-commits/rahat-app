import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { saveClubDetails } from "./setup-club-choices";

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
