import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The office's asks to the family (the families plan, P5, reading 4; checks 6
 * and 7), with the staff check and the database mocked: what each ask sends,
 * and every refusal in words. Who may ask, for which children, and that an ask
 * makes the details Unconfirmed again or waits until the detail changes, are
 * proven on a real database in the tenant-isolation suite (20261222185000).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { askFamiliesToConfirm, askFamilyToCheck, askFamilyToConfirm } from "./family-confirm";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KABIR = "00000000-0000-4000-8000-000000000007";
const RIYA = "00000000-0000-4000-8000-000000000008";
const DIYA = "00000000-0000-4000-8000-000000000009";
const NEWCOMER = "00000000-0000-4000-8000-000000000010";
const NOT_ALLOWED = "You can't ask this family to check a detail.";

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: { "students.select": { data: { id: KABIR } }, ...responses },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "office", codes: ["pupils.admit"] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mrs Gupta (office; admits children) asks Kabir's family to check his address (check 7)", () => {
  it("sends the address and her note for Kabir, at the school in the address, and redraws his page", async () => {
    const supabase = asStaff({ "rpc.ask_family_to_check": { data: "k1" } });
    expect(await askFamilyToCheck("sunrise", { studentId: KABIR, field: "address", note: "  The pin code looks wrong \r\n" })).toEqual({ ok: true, asked: 1 });
    expect(supabase.callsFor("rpc.ask_family_to_check").map((c) => c.args[0])).toEqual([{ p_student: KABIR, p_field: "address", p_note: "The pin code looks wrong" }]);
    expect(supabase.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${KABIR}`);
  });

  it("refuses a detail that is not one to check, and a note over 200 letters, before asking the database", async () => {
    const supabase = asStaff();
    expect(await askFamilyToCheck("sunrise", { studentId: KABIR, field: "admission_no" })).toEqual({ ok: false, error: "Pick the detail to check." });
    expect(await askFamilyToCheck("sunrise", { studentId: KABIR, field: "address", note: "x".repeat(201) })).toEqual({ ok: false, error: "A note is at most 200 letters." });
    expect(supabase.callsFor("rpc.ask_family_to_check")).toEqual([]);
  });

  it("tells Mrs Sharma (teacher), whom the database refuses, that she can't ask", async () => {
    asStaff({ "rpc.ask_family_to_check": { error: { code: "42501", message: "not yours" } } });
    expect(await askFamilyToCheck("sunrise", { studentId: KABIR, field: "address" })).toEqual({ ok: false, error: NOT_ALLOWED });
  });

  it("refuses a child of another school without asking", async () => {
    const supabase = asStaff({ "students.select": { data: null } });
    expect(await askFamilyToCheck("sunrise", { studentId: KABIR, field: "address" })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(supabase.callsFor("rpc.ask_family_to_check")).toEqual([]);
  });
});

describe("Mrs Gupta asks every family in 3-A to confirm again before a trip (reading 4)", () => {
  const A3 = "00000000-0000-4000-8000-0000000000a3";
  const B3 = "00000000-0000-4000-8000-0000000000b3";
  const listed = {
    data: [
      { section_id: A3, children: [KABIR, RIYA], not_confirmed: [RIYA] },
      { section_id: B3, children: [DIYA], not_confirmed: [] },
      { section_id: null, children: [NEWCOMER], not_confirmed: [NEWCOMER] },
    ],
  };

  it("asks for every child of the Section, confirmed or not, and no other, with the reason the families will see", async () => {
    const supabase = asStaff({ "rpc.families_not_confirmed": listed, "rpc.ask_families_to_confirm": { data: 2 } });
    expect(await askFamiliesToConfirm("sunrise", { sections: [A3], reason: " Trip to Jaipur on 10 Jan " })).toEqual({ ok: true, asked: 2 });
    expect(supabase.callsFor("rpc.families_not_confirmed").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL }]);
    expect(supabase.callsFor("rpc.ask_families_to_confirm").map((c) => c.args[0])).toEqual([{ p_students: [KABIR, RIYA], p_reason: "Trip to Jaipur on 10 Jan" }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/students");
  });

  it("asks a whole Class, and the children in no Section yet, in one go", async () => {
    const supabase = asStaff({ "rpc.families_not_confirmed": listed, "rpc.ask_families_to_confirm": { data: 4 } });
    expect(await askFamiliesToConfirm("sunrise", { sections: [A3, B3, "none"] })).toEqual({ ok: true, asked: 4 });
    expect(supabase.callsFor("rpc.ask_families_to_confirm").map((c) => c.args[0])).toEqual([{ p_students: [KABIR, RIYA, DIYA, NEWCOMER], p_reason: undefined }]);
  });

  it("asks nobody when the Section named is not one she admits children for", async () => {
    const supabase = asStaff({ "rpc.families_not_confirmed": { data: [] } });
    expect(await askFamiliesToConfirm("sunrise", { sections: [A3] })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await askFamiliesToConfirm("sunrise", { sections: [] })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(supabase.callsFor("rpc.ask_families_to_confirm")).toEqual([]);
  });

  it("refuses a reason over 120 letters", async () => {
    asStaff();
    expect(await askFamiliesToConfirm("sunrise", { sections: [A3], reason: "x".repeat(121) })).toEqual({ ok: false, error: "A reason is at most 120 letters." });
  });
});

describe("Mrs Gupta asks Kabir's family alone to confirm every detail again (reading 4: chosen children)", () => {
  it("asks for Kabir with her reason, and redraws his page", async () => {
    const supabase = asStaff({ "rpc.ask_families_to_confirm": { data: 1 } });
    expect(await askFamilyToConfirm("sunrise", { studentId: KABIR, reason: "Swimming meet on 12 Jan" })).toEqual({ ok: true, asked: 1 });
    expect(supabase.callsFor("rpc.ask_families_to_confirm").map((c) => c.args[0])).toEqual([{ p_students: [KABIR], p_reason: "Swimming meet on 12 Jan" }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${KABIR}`);
  });

  it("refuses a child of another school, and a reason over 120 letters, without asking", async () => {
    const supabase = asStaff({ "students.select": { data: null } });
    expect(await askFamilyToConfirm("sunrise", { studentId: KABIR })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await askFamilyToConfirm("sunrise", { studentId: KABIR, reason: "x".repeat(121) })).toEqual({ ok: false, error: "A reason is at most 120 letters." });
    expect(supabase.callsFor("rpc.ask_families_to_confirm")).toEqual([]);
  });
});
