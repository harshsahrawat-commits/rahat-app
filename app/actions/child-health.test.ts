import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A child's health on his page, with the staff check and the database mocked:
 * what the medical room's change writes, what a dated note sends, and every
 * refusal in words. Who may write student_health, who may add a note, and that
 * every change of a standing fact is kept with the nurse's name are proven on
 * a real database in the tenant-isolation suite (20261222130000).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { addHealthNote, recordHealthFact } from "./child-health";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const AARAV = "00000000-0000-4000-8000-000000000007";
const NOT_ALLOWED = "Only the medical room records a child's health here; the family records it from their page.";
const NOTE_NOT_ALLOWED = "You can't add a note to this child's health.";
const TRY_AGAIN = "Couldn't save right now. Try again in a moment.";

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: { "students.select": { data: { id: AARAV } }, ...responses },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Ms Joseph (medical room) changes a standing health fact on Aarav's page", () => {
  it("changes his allergies on his row at the school in the address, and redraws his page", async () => {
    const supabase = asStaff({ "student_health.update": { data: [{ id: "h1" }] } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "allergies", value: "  Peanuts and dust \r\n" })).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    const update = supabase.callsFor("student_health").find((c) => c.method === "update");
    expect(update?.args).toEqual([{ allergies: "Peanuts and dust" }]);
    expect(supabase.callsFor("student_health")).toContainEqual(expect.objectContaining({ method: "eq", args: ["student_id", AARAV] }));
    expect(supabase.callsFor("student_health")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("student_health").some((c) => c.method === "insert")).toBe(false);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${AARAV}`);
  });

  it("starts his health row when he has none yet", async () => {
    const supabase = asStaff({ "student_health.update": { data: [] } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "blood_group", value: "b +" })).toEqual({ ok: true });
    expect(supabase.callsFor("student_health")).toContainEqual(
      expect.objectContaining({ method: "insert", args: [{ school_id: SCHOOL, student_id: AARAV, blood_group: "B+" }] }),
    );
  });

  it("takes a fact away by writing nothing in it", async () => {
    const supabase = asStaff({ "student_health.update": { data: [{ id: "h1" }] } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "medicines", value: "   " })).toEqual({ ok: true });
    expect(supabase.callsFor("student_health").find((c) => c.method === "update")?.args).toEqual([{ medicines: null }]);
  });

  it("refuses Mrs Sharma (Class teacher), whose change reaches no row and who is not the medical room", async () => {
    asStaff({ "student_health.update": { data: [] }, "rpc.schools_i_record_health": { data: [] } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "conditions", value: null })).toEqual({ ok: false, error: NOT_ALLOWED });
    asStaff({ "student_health.update": { data: [] }, "student_health.insert": { error: { code: "42501", message: "row-level security" } } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "conditions", value: "Asthma" })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a blood group not on the list, a fact over 500 letters, and a field that is not a health fact, before asking who is asking", async () => {
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "blood_group", value: "C+" })).toEqual({ ok: false, error: "Pick a blood group from the list." });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "allergies", value: "x".repeat(501) })).toEqual({ ok: false, error: "Write at most 500 letters." });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "aadhaar", value: "1" })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(await recordHealthFact("sunrise", { studentId: "not-a-child", field: "allergies", value: "Dust" })).toEqual({ ok: false, error: NOT_ALLOWED });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("refuses a child of another school, and says try again when the database fails", async () => {
    asStaff({ "students.select": { data: null } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "allergies", value: "Dust" })).toEqual({ ok: false, error: NOT_ALLOWED });
    asStaff({ "student_health.update": { error: { code: "08006", message: "connection failure" } } });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "allergies", value: "Dust" })).toEqual({ ok: false, error: TRY_AGAIN });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await recordHealthFact("sunrise", { studentId: AARAV, field: "allergies", value: "Dust" })).toEqual({ ok: false, error: "Sign in again." });
  });
});

describe("a teacher who reads Aarav's full health adds a dated note", () => {
  it("sends the note to add_health_note for the child, and redraws his page", async () => {
    const supabase = asStaff({ "rpc.add_health_note": { data: "n1" } });
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: " Inhaler used at 10:40 \r\n" })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.add_health_note")).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ p_student: AARAV, p_body: "Inhaler used at 10:40" }] }),
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${AARAV}`);
  });

  it("refuses Mrs Rao (admin) and anyone who does not read his health, as the database does", async () => {
    asStaff({ "rpc.add_health_note": { error: { code: "42501", message: "not allowed" } } });
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: "Seen at 11" })).toEqual({ ok: false, error: NOTE_NOT_ALLOWED });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: "Seen at 11" })).toEqual({ ok: false, error: NOTE_NOT_ALLOWED });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks for a note of 1 to 500 letters, here and when the database says so", async () => {
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: "   " })).toEqual({ ok: false, error: "Write a note, up to 500 letters." });
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: "x".repeat(501) })).toEqual({ ok: false, error: "Write a note, up to 500 letters." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    asStaff({ "rpc.add_health_note": { error: { code: "22023", message: "too long", hint: "body" } } });
    expect(await addHealthNote("sunrise", { studentId: AARAV, body: "Seen" })).toEqual({ ok: false, error: "Write a note, up to 500 letters." });
  });
});
